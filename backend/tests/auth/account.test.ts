// Push-хабарлама (Expo), бос аккаунтты біріктіру, аккаунтты жою (Патша, 2026-11-29). TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { signInitData } from "../../src/auth/telegram.js";
import { tgAttach } from "../tg.js";
import { createSign, generateKeyPairSync } from "node:crypto";
import { loadConfig } from "../../src/core/config.js";
import { seedCatalog } from "../../src/db/seed.js";
import type { Jwk } from "../../src/auth/oidc.js";
import { makePush, memoryPush } from "../../src/notify/push.js";
import { makeNotifier } from "../../src/notify/index.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...(publicKey.export({ format: "jwk" }) as Jwk), kid: "acc1", alg: "RS256", use: "sig" };
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const googleJwt = (sub: string) => {
  const head = b64u({ alg: "RS256", kid: "acc1", typ: "JWT" });
  const body = b64u({ iss: "https://accounts.google.com", aud: "g-web.apps", sub, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600, email: `${sub}@gmail.com`, email_verified: true });
  return `${head}.${body}.${createSign("RSA-SHA256").update(`${head}.${body}`).sign(privateKey).toString("base64url")}`;
};

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;
const now = () => Math.floor(Date.now() / 1000);
const client = { platform: "android" } as const;
const json = (body: unknown, headers: Record<string, string> = {}, method = "POST") => ({ method, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

d("Аккаунт: push, біріктіру, жою", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", GOOGLE_CLIENT_IDS: "g-web.apps" });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  const q = (s: string, p: unknown[] = []) => dbh.pool.query(s, p);
  const tma = (id: number, name = "Клиент") => ({ Authorization: "tma " + signInitData({ auth_date: String(now()), user: JSON.stringify({ id, first_name: name }) }, TOKEN) });
  const bearer = (t: string) => ({ Authorization: "Bearer " + t });

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    app = createApp(cfg, dbh.db, { auth: { jwks: async () => ({ keys: [jwk] }) } });
  });
  afterAll(async () => { await dbh?.pool.end(); });

  async function googleLogin(sub: string) {
    const v = await app.request("/v1/auth/google", json({ idToken: googleJwt(sub), client }));
    expect(v.status).toBe(200);
    return v.json();
  }
  const buy = (headers: Record<string, string>, key: string) => app.request("/v1/purchases", json({ offerSlug: "doner", idempotencyKey: key }, headers));

  it("push: қосымшасы бар клиентке push барады (Telegram-ға қайталанбайды), жоқ болса — Telegram", async () => {
    await app.request("/v1/me", { headers: tma(7001, "Ерлан") });
    const uid = (await q("select id from app.users where telegram_id = 7001")).rows[0].id as string;
    const tg: number[] = [];
    const mem = memoryPush(dbh.db);
    const n = makeNotifier(dbh.db, async (m) => { tg.push(m.chatId); }, { push: mem.push });
    await n.toUser(uid, "сынақ", "pk_1");
    expect(tg).toEqual([7001]);
    expect(mem.sent).toHaveLength(0);
    await q("insert into app.push_tokens (token, user_id, platform) values ('ExponentPushToken[aaaaaaaaaa]', $1, 'ios')", [uid]);
    await n.toUser(uid, "сынақ", "pk_1");
    expect(tg).toEqual([7001]);
    expect(mem.sent).toHaveLength(1);
    expect(mem.sent[0].m).toMatchObject({ body: "✉️ Medeo: сынақ", data: { start: "pk_1" } });
  });

  it("push: Expo «DeviceNotRegistered» қайтарса — токен өшіріледі", async () => {
    const uid = (await q("select id from app.users where telegram_id = 7001")).rows[0].id as string;
    const bodies: unknown[] = [];
    const push = makePush(dbh.db, async (b) => { bodies.push(b); return { data: [{ status: "error", message: "gone", details: { error: "DeviceNotRegistered" } }] }; });
    expect(await push.send(uid, { body: "x" })).toBe(0);
    expect((bodies[0] as { to: string; title: string }[])[0]).toMatchObject({ to: "ExponentPushToken[aaaaaaaaaa]", title: "Medeo" });
    expect((await q("select count(*)::int n from app.push_tokens where user_id = $1", [uid])).rows[0].n).toBe(0);
  });

  it("біріктіру: жаңа бос аккаунт бұрынғы мини апп аккаунтына қосылады (билетпен)", async () => {
    // Бұрынғы клиент: мини аппта пакет сатып алған
    const old = await (await app.request("/v1/me", { headers: tma(7002, "Дана") })).json();
    expect((await buy({ ...tma(7002, "Дана") }, "merge-key-0001")).status).toBe(200);
    // Нативті қосымшада Google-мен жаңа (бос) аккаунт ашты
    const fresh = await googleLogin("g-merge-1");
    expect(fresh.isNew).toBe(true);
    const h = bearer(fresh.session.accessToken);
    const r = await tgAttach(app, dbh.pool, { id: 7002, first_name: "Дана" }, h);
    expect(r.status).toBe(409);
    const j = await r.json();
    expect(j).toMatchObject({ error: "identity_in_use", mergeable: true });
    // Қолдан өзгертілген билет өтпейді
    const forged = j.ticket.slice(0, -2) + (j.ticket.endsWith("AA") ? "BB" : "AA");
    expect((await app.request("/v1/me/merge", json({ ticket: forged, client }, h))).status).toBe(400);
    const m = await (await app.request("/v1/me/merge", json({ ticket: j.ticket, client }, h))).json();
    expect(m.ok).toBe(true);
    expect(m.user.id).toBe(old.user.id);
    // Бос аккаунт жойылды, оның сессиясы жабылды; Google енді бұрынғы аккаунтта
    expect((await q("select count(*)::int n from app.users where id = $1", [fresh.user.id])).rows[0].n).toBe(0);
    expect((await app.request("/v1/me", { headers: h })).status).toBe(401);
    const again = await googleLogin("g-merge-1");
    expect(again.user.id).toBe(old.user.id);
    const packs = await (await app.request("/v1/packs", { headers: bearer(m.session.accessToken) })).json();
    expect(JSON.stringify(packs)).toContain("doner");
    // Билет бір рет қана (бос аккаунт енді жоқ)
    expect((await app.request("/v1/me/merge", json({ ticket: j.ticket, client }, bearer(again.session.accessToken)))).status).toBe(400);
  });

  it("біріктіру: екеуінде де дерек болса — mergeable: false", async () => {
    await app.request("/v1/me", { headers: tma(7003, "Әсем") });
    const a = await googleLogin("g-merge-busy");
    expect((await buy(bearer(a.session.accessToken), "merge-key-0002")).status).toBe(200);
    const j = await (await tgAttach(app, dbh.pool, { id: 7003, first_name: "Әсем" }, bearer(a.session.accessToken))).json();
    expect(j).toMatchObject({ error: "identity_in_use", mergeable: false });
    expect(j.ticket).toBeUndefined();
  });

  it("жою: пакет пен бонус өшеді (қайтарылмайды), жеке деректер өшеді, чек аты-жөнсіз қалады", async () => {
    const a = await googleLogin("g-del-1");
    const h = bearer(a.session.accessToken);
    await app.request("/v1/me", json({ firstName: "Айгерім", lastName: "Нұрланова" }, h, "PATCH"));
    const bought = await (await buy(h, "delete-key-0001")).json();
    await q("insert into app.bonuses (user_id, kind, amount, \"left\", expires_at) values ($1, 'manual', 500, 500, now() + interval '30 days')", [a.user.id]);
    await q("insert into app.push_tokens (token, user_id, platform) values ('ExponentPushToken[bbbbbbbbbb]', $1, 'android')", [a.user.id]);
    expect((await app.request("/v1/me", json({}, h, "DELETE"))).status).toBe(400); // растаусыз болмайды
    const del = await (await app.request("/v1/me", json({ confirm: "DELETE" }, h, "DELETE"))).json();
    expect(del).toMatchObject({ ok: true, forfeited: { packs: 1, units: 4, bonus: 500 } });
    const p = (await q("select status, units_left from app.packs where id = $1", [bought.pack.id])).rows[0];
    expect(p).toMatchObject({ status: "expired", units_left: 0 });
    expect((await q("select count(*)::int n from app.pack_events where pack_id = $1 and type = 'account_deleted'", [bought.pack.id])).rows[0].n).toBe(1);
    const u = (await q("select first_name, last_name, phone, telegram_id, deleted_at from app.users where id = $1", [a.user.id])).rows[0];
    expect(u).toMatchObject({ first_name: "Жойылған клиент", last_name: null, phone: null, telegram_id: null });
    expect(u.deleted_at).not.toBeNull();
    for (const t of ["user_identities", "auth_sessions", "push_tokens"]) expect((await q(`select count(*)::int n from app.${t} where user_id = $1`, [a.user.id])).rows[0].n).toBe(0);
    const rc = (await q("select internal, total from app.receipts where user_id = $1", [a.user.id])).rows[0];
    expect(rc.total).toBe(6000); // төлем жазбасы сақталады
    expect(rc.internal.customer).toMatchObject({ fullName: "Жойылған клиент", phone: null });
    expect(JSON.stringify(rc.internal)).not.toContain("Нұрланова");
    // Сессия жарамсыз; сол Google аккаунтымен қайта кірсе — жаңа, бос аккаунт
    expect((await app.request("/v1/me", { headers: h })).status).toBe(401);
    const back = await googleLogin("g-del-1");
    expect(back.isNew).toBe(true);
    expect(back.user.id).not.toBe(a.user.id);
  });

  it("жою: мини апп клиенті (Telegram) — қайта ашса жаңа аккаунт; мекеме иесі алдымен рөлін береді", async () => {
    const before = await (await app.request("/v1/me", { headers: tma(7004) })).json();
    expect((await app.request("/v1/me", json({ confirm: "DELETE" }, tma(7004), "DELETE"))).status).toBe(200);
    const after = await (await app.request("/v1/me", { headers: tma(7004) })).json();
    expect(after.user.id).not.toBe(before.user.id);
    // Мекеме иесі
    const owner = await (await app.request("/v1/me", { headers: tma(7005) })).json();
    const v = (await q("select id from app.venues limit 1")).rows[0].id;
    await q("insert into app.venue_staff (venue_id, user_id, role) values ($1, $2, 'owner')", [v, owner.user.id]);
    const r = await app.request("/v1/me", json({ confirm: "DELETE" }, tma(7005), "DELETE"));
    expect(r.status).toBe(409);
    expect((await r.json()).error).toBe("venue_staff");
  });
});
