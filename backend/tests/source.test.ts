// Клиент қай жарнамадан келді (Патша, 2026-12-26): код тек аккаунт алғаш ашылғанда жазылады, есепте арна болып шығады. TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Hono } from "hono";
import pg from "pg";
import { createApp } from "../src/app.js";
import { testSms } from "../src/auth/native.js";
import { signInitData } from "../src/auth/telegram.js";
import { webhookSecret, type TgCall } from "../src/bot/api.js";
import { botRoutes } from "../src/bot/handler.js";
import { loadConfig } from "../src/config.js";
import { createDb } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedCatalog } from "../src/db/seed.js";
import { readFileSync } from "node:fs";
import { MARK_SVG } from "../src/brand.js";
import { parseSource, sourceKey } from "../src/source.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const PLAY = "https://play.google.com/store/apps/details?id=kz.medeo.app";
const d = URL ? describe : describe.skip;
const json = (body: unknown, headers: Record<string, string> = {}) => ({ method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

describe("көздің пішіні", () => {
  it("тек ad_<код> мен b_<код>; қалғаны — сілтемесіз", () => {
    expect(parseSource("ad_TG-chat1")).toEqual({ source: "ad", sourceRef: "tg-chat1" });
    expect(parseSource(" b_a1b2c3 ")).toEqual({ source: "b", sourceRef: "A1B2C3" });
    for (const x of [null, undefined, "", "ad_", "ad_-x", "ad_a b", "ad_<script>", "ad_" + "x".repeat(61), "b_12", "b_a1-b2", "app", "direct", "gift_ab12cd34", "pk_1", "AD_x"]) expect(parseSource(x)).toEqual({ source: "app", sourceRef: null });
    expect([sourceKey("ad_TG1"), sourceKey("b_a1b2"), sourceKey("home"), sourceKey("offer_latte")]).toEqual(["ad_tg1", "b_A1B2", null, null]);
  });
});

it("сервер беттеріндегі белгі — қазіргі түймедақ (panel/public/mark.svg-пен бірдей)", () => {
  const file = readFileSync(new globalThis.URL("../../panel/public/mark.svg", import.meta.url), "utf8").replace(/<!--[\s\S]*?-->\n?/g, "").replace(/\n/g, "");
  expect(MARK_SVG).toBe(file);
});

d("жарнама көзі", () => {
  const ADMIN = 7790;
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", SMS_PROVIDER: "test", PUBLIC_URL: "https://api.medeo.test", ADMIN_IDS: `${ADMIN}`, ALLOWED_ORIGINS: "http://localhost:8090" });
  let dbh: ReturnType<typeof createDb>; let app: ReturnType<typeof createApp>;
  const q = (s: string, p: unknown[] = []) => dbh.pool.query(s, p).then((r) => r.rows);
  const client = { platform: "android", device: "test", appVersion: "1.0.0" };
  const login = async (phone: string, from?: string) => {
    const s = await (await app.request("/v1/auth/phone/start", json({ phone }))).json();
    const r = await app.request("/v1/auth/phone/verify", json({ phone, code: s.devCode, client }, from === undefined ? {} : { "X-Medeo-Source": from }));
    expect(r.status).toBe(200);
    return r.json();
  };
  const src = async (phone: string) => (await q("select source, source_ref from app.users where phone = $1", [phone]))[0];

  beforeAll(async () => {
    const c = new pg.Client({ connectionString: URL }); await c.connect();
    await c.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await c.end();
    await runMigrations(URL!, "disable"); dbh = createDb(cfg); await seedCatalog(dbh.db);
    app = createApp(cfg, dbh.db, { auth: { sms: testSms().send } });
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("жаңа клиент: коды жазылады; кодсыз (ескі қосымша) не жалған код — «app»", async () => {
    await login("+77010000001", "ad_TG1"); await login("+77010000002"); await login("+77010000003", "admin'; drop table"); await login("+77010000004", "direct");
    expect(await src("+77010000001")).toEqual({ source: "ad", source_ref: "tg1" });
    for (const p of ["2", "3", "4"]) expect(await src("+7701000000" + p)).toEqual({ source: "app", source_ref: null });
  });

  it("бар клиент басқа жарнамамен қайта кірсе — алғашқы көзі сақталады", async () => {
    await q("update app.otp_codes set created_at = now() - interval '10 minutes'");
    expect((await login("+77010000001", "ad_insta2")).isNew).toBe(false);
    expect(await src("+77010000001")).toEqual({ source: "ad", source_ref: "tg1" });
    expect((await login("+77010000002", "ad_insta2")).isNew).toBe(false);
    expect(await src("+77010000002")).toEqual({ source: "app", source_ref: null });
  });

  it("Telegram арқылы кіру: код сол жолмен де жазылады", async () => {
    const { token } = await (await app.request("/v1/auth/telegram/link", json({}))).json();
    const [row] = await q("select id from app.tg_logins order by created_at desc limit 1");
    await q("update app.tg_logins set tg_user = $2, confirmed_at = now() where id = $1", [row.id, JSON.stringify({ id: 779911, first_name: "Айгерім" })]);
    const r = await app.request("/v1/auth/telegram/link/poll", json({ token, client }, { "X-Medeo-Source": "ad_blog7" }));
    expect(r.status).toBe(200);
    expect((await q("select source, source_ref from app.users where telegram_id = 779911"))[0]).toEqual({ source: "ad", source_ref: "blog7" });
  });

  it("веб: тақырыпшаға рұқсат бар (CORS)", async () => {
    const r = await app.request("/v1/auth/phone/verify", { method: "OPTIONS", headers: { Origin: "http://localhost:8090", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "x-medeo-source" } });
    expect(r.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("x-medeo-source");
  });

  it("есеп: жарнама мен жапсырма бөлек арна, жапсырмада мекеменің аты", async () => {
    const [br] = await q("select br.sticker_code as code, v.name from app.branches br join app.venues v on v.id = br.venue_id limit 1");
    await login("+77010000005", `b_${String(br.code).toLowerCase()}`);
    const h = { "Content-Type": "application/json", Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: ADMIN, first_name: "Патша" }) }, TOKEN) };
    const tok = (await (await app.request("/v1/admin/pin", { method: "POST", headers: h, body: JSON.stringify({ pin: "582193", setup: true }) })).json()).token;
    const p = (await (await app.request("/v1/admin/pilot?days=30", { headers: { ...h, "X-Admin-Token": tok } })).json()).pilot;
    const by = Object.fromEntries((p.channels as { channel: string; name: string | null; users: number }[]).map((x) => [x.channel, [x.users, x.name]]));
    expect(by["ad_tg1"]).toEqual([1, null]);
    expect(by["ad_blog7"]).toEqual([1, null]);
    expect(by[`b_${br.code}`]).toEqual([1, br.name]);
    expect(by["app"]).toEqual([3, null]);
  });

  it("жарнама беті: таныстыру, код батырмада да, Google Play сілтемесінде де; дүкен жоқ болса — артық нұсқау жоқ", async () => {
    const shop = createApp({ ...cfg, PLAY_STORE_URL: PLAY }, dbh.db);
    const h = await (await shop.request("/app/ad_TG1")).text();
    expect(h).toContain("Пакетпен 30%-ға дейін үнемдеңіз"); expect(h).toContain("Экономьте до 30% с пакетом");
    expect(h).toContain("open?start=ad_TG1"); expect(h).toContain("&amp;referrer=ad_tg1"); expect(h).toContain("осы бетке оралып");
    expect(await (await shop.request("/app/home")).text()).not.toContain("referrer=");
    const bare = await (await app.request("/app/ad_TG1")).text();
    expect(bare).toContain("жақында шығады"); expect(bare).not.toContain("осы бетке оралып");
  });

  it("бот: t.me/…?start=ad_<код> — код жоғалмайтын батырма", async () => {
    const sent: Record<string, unknown>[] = [];
    const call: TgCall = async (method, body) => { if (method === "sendMessage") sent.push(body as Record<string, unknown>); return { ok: true, result: true }; };
    const a = new Hono(); a.route("/bot", botRoutes(cfg, dbh.db, call));
    await a.request("/bot/webhook", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": webhookSecret(cfg) }, body: JSON.stringify({ update_id: 1, message: { message_id: 1, chat: { id: 7001, type: "private" }, from: { id: 7001, first_name: "Әли", language_code: "kk" }, text: "/start ad_tg1" } }) });
    expect(JSON.stringify(sent.at(-1))).toContain("https://api.medeo.test/app/ad_tg1");
  });
});
