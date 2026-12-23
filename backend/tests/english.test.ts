// Ағылшын тілі (42-құжат, 2026-12-23): тіл мәні, хабарлама жәшігі, хабар мәтіні, каталог, бот. TEST_DATABASE_URL.
// Ескі қосымша (kk/ru) бұрынғыдай жұмыс істейді; ағылшыншасы жоқ ескі жазба қате бермейді (орысшасы көрсетіледі).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { Hono } from "hono";
import { createApp } from "../src/app.js";
import { createDb } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";
import { signInitData } from "../src/auth/telegram.js";
import { loadConfig } from "../src/config.js";
import { seedCatalog } from "../src/db/seed.js";
import { makeNotifier, when } from "../src/notify.js";
import { langOf, loc, moneyIn, unitEn } from "../src/i18n.js";
import { botRoutes } from "../src/bot/handler.js";
import { webhookSecret, type TgCall } from "../src/bot/api.js";
import { cardState, packCardText } from "../src/bot/packCard.js";

describe("i18n көмекшісі", () => {
  it("тіл мәні: kk / ru / en, белгісізі — kk", () => {
    expect([langOf("kk"), langOf("ru"), langOf("en"), langOf("de"), langOf(null)]).toEqual(["kk", "ru", "en", "kk", "kk"]);
  });
  it("мазмұн: en → en ?? ru ?? kk, бос жол «жоқ»", () => {
    expect(loc("en", "Тойымды", "Сытный", "Hearty")).toBe("Hearty");
    expect(loc("en", "Тойымды", "Сытный", "  ")).toBe("Сытный");
    expect(loc("en", "Тойымды", null, null)).toBe("Тойымды");
    expect(loc("ru", "Тойымды", "Сытный", "Hearty")).toBe("Сытный");
    expect(loc("kk", "Тойымды", "Сытный", "Hearty")).toBe("Тойымды");
  });
  it("ақша мен бірлік: 6,000 ₸; 1 doner, 3 doners; белгісіз сөз — use/uses", () => {
    expect(moneyIn("en", 6000)).toBe("6,000 ₸");
    expect(moneyIn("kk", 6000)).toBe("6 000 ₸");
    expect([unitEn("донер", 1), unitEn("донер", 3), unitEn("шашлық", 2), unitEn("дана", 0)]).toEqual(["doner", "doners", "uses", "items"]);
  });
  it("уақыт: today / tomorrow / Dec 21 (24 сағаттық)", () => {
    const now = new Date("2026-12-20T07:00:00Z"); // Алматы 12:00
    expect(when(new Date("2026-12-20T09:30:00Z"), now, "en")).toBe("today 14:30");
    expect(when(new Date("2026-12-21T09:30:00Z"), now, "en")).toBe("tomorrow 14:30");
    expect(when(new Date("2026-12-25T05:00:00Z"), now, "en")).toBe("Dec 25 10:00");
    expect(when(new Date("2026-12-25T05:00:00Z"), now, "kk")).toBe("25 желтоқсан 10:00");
  });
  it("бот картасы: ағылшынша мәтін, атауы title_en-нен", () => {
    const p = { id: "p1", tg: "1", lang: "en", title: "Тойымды · 4 дана", title_ru: "Сытный", title_en: "Hearty", venue: "Dämdi Doner", units_left: 3, units_total: 4,
      valid_until: new Date(Date.now() + 5 * 86400_000), status: "active", widget_msg_id: null, widget_state: null };
    const st = JSON.parse(cardState(p)) as { t: string; d: string };
    expect(st.t).toBe("Hearty");
    expect(st.d).toMatch(/^until [A-Z][a-z]{2} \d+$/);
    expect(packCardText(cardState(p), "en")).toContain("<b>3</b> / 4 left");
    expect(packCardText(cardState({ ...p, lang: "kk" }), "kk")).toContain("<b>3</b> / 4 қалды");
  });
});

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;
const now = () => Math.floor(Date.now() / 1000);
const patch = (body: unknown, headers: Record<string, string>) => ({ method: "PATCH", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

d("Ағылшын тілі: сервер", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", PUBLIC_URL: "https://api.example.com" });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  const q = (s: string, p: unknown[] = []) => dbh.pool.query(s, p);
  const tma = (id: number, name = "Клиент") => ({ Authorization: "tma " + signInitData({ auth_date: String(now()), user: JSON.stringify({ id, first_name: name }) }, TOKEN) });

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    app = createApp(cfg, dbh.db);
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("PATCH /v1/me: en қабылданады, kk/ru бұрынғыдай, белгісіз тіл — 400", async () => {
    await app.request("/v1/me", { headers: tma(8201, "John") });
    expect((await (await app.request("/v1/me", patch({ lang: "en" }, tma(8201)))).json()).user.lang).toBe("en");
    expect((await (await app.request("/v1/me", patch({ lang: "ru" }, tma(8201)))).json()).user.lang).toBe("ru");
    expect((await app.request("/v1/me", patch({ lang: "de" }, tma(8201)))).status).toBe(400);
    expect((await (await app.request("/v1/me", patch({ lang: "en" }, tma(8201)))).json()).user.lang).toBe("en");
  });

  it("хабар ағылшын тілді клиентке ағылшынша барады, жәшікке үш тілде түседі; ескі жазба (text_en жоқ) орысша көрінеді", async () => {
    const uid = (await q("select id from app.users where telegram_id = 8201")).rows[0].id as string;
    const sent: { chatId: number; text: string; button?: { text: string } }[] = [];
    const n = makeNotifier(dbh.db, async (m) => { sent.push(m); });
    await n.autoRenew(uid, "Тойымды · 4 дана", "Сытный", { ok: true, amount: 6000, packId: "00000000-0000-0000-0000-000000000001" }, "Hearty");
    expect(sent[0].text).toBe("🔁 Your “Hearty” pack renewed automatically: 6,000 ₸ was charged to your card. What was left moved to the new pack. You can turn off auto-renewal on the pack page.");
    expect(sent[0].button?.text).toBe("Open pack");
    const row = (await q("select text_kk, text_ru, text_en from app.user_inbox where user_id = $1", [uid])).rows[0];
    expect(row.text_kk).toContain("«Тойымды» пакеті");
    expect(row.text_ru).toContain("«Сытный»");
    expect(row.text_en).toContain("“Hearty”");
    // Ағылшыншасы жоқ хабар (мекеме иесіне жазылатын тегін мәтін) және ескі жазба
    await q("insert into app.user_inbox (user_id, text_kk, text_ru) values ($1, 'Ескі хабар', 'Старое сообщение')", [uid]);
    const r = await (await app.request("/v1/me/inbox", { headers: tma(8201) })).json();
    expect(r.items.map((x: { text: string }) => x.text)).toEqual(["Старое сообщение", row.text_en]);
    // Ағылшыншасы жоқ бұрынғы хабар түрі (мысалы, мекеме қызметкеріне) — орысша
    sent.length = 0;
    await n.autoRenew(uid, "Тойымды · 4 дана", null, { ok: false, why: "card" });
    expect(sent[0].text).toBe("⏸ Auto-renewal for your “Тойымды” pack has stopped: your saved card was removed. You weren't charged. You can buy the pack again yourself anytime.");
  });

  it("қазақша/орысша клиентке хабар бұрынғыдай", async () => {
    await app.request("/v1/me", { headers: tma(8202, "Айгерім") });
    const uid = (await q("select id from app.users where telegram_id = 8202")).rows[0].id as string;
    const sent: { text: string }[] = [];
    const n = makeNotifier(dbh.db, async (m) => { sent.push(m); });
    await n.autoRenew(uid, "Тойымды · 4 дана", "Сытный", { ok: true, amount: 6000, packId: "00000000-0000-0000-0000-000000000001" }, "Hearty");
    expect(sent[0].text).toBe("🔁 «Тойымды» пакеті автоматты жаңарды: картаңыздан 6 000 ₸ алынды. Қалған бірліктер жаңа пакетке көшті. Автожаңартуды пакет бетінде өшіруге болады.");
  });

  it("каталог: titleEn бос бола алады (ескі ұсыныстарда null)", async () => {
    await q("update app.offers set title_en = null"); // ескі ұсыныстар: ағылшынша атауы жоқ
    const r = await (await app.request("/v1/catalog")).json();
    expect(r.offers.length).toBeGreaterThan(0);
    expect(r.offers.every((o: { titleEn: unknown }) => o.titleEn === null)).toBe(true);
    const slug = r.offers[0].slug as string;
    await q("update app.offers set title_en = 'Hearty' where slug = $1", [slug]);
    const r2 = await (await app.request("/v1/catalog")).json();
    expect(r2.offers.find((o: { slug: string }) => o.slug === slug).titleEn).toBe("Hearty");
  });

  it("бот: тілі en клиентке /start ағылшынша; тіркелмеген ағылшын Telegram — ағылшынша", async () => {
    const out: { method: string; body: Record<string, unknown> }[] = [];
    const call: TgCall = async (method, body) => { out.push({ method, body: (body ?? {}) as Record<string, unknown> }); return { ok: true, result: true }; };
    const a = new Hono(); a.route("/bot", botRoutes(cfg, dbh.db, call));
    let u = 1;
    const send = (from: object) => a.request("/bot/webhook", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": webhookSecret(cfg) },
      body: JSON.stringify({ update_id: u++, message: { message_id: u, chat: { id: (from as { id: number }).id, type: "private" }, from, text: "/start" } }) });
    await send({ id: 8201, first_name: "John", language_code: "kk" }); // тіркелген, users.lang = en
    expect(String(out[0].body.text)).toMatch(/^(Welcome back|Hello), /);
    await send({ id: 8299, first_name: "Kate", language_code: "en" }); // тіркелмеген
    expect(String(out[1].body.text)).toMatch(/^Hello, Kate!/);
    await send({ id: 8202, first_name: "Айгерім", language_code: "en" }); // тіркелген, users.lang = kk — Telegram тілі әсер етпейді
    expect(String(out[2].body.text)).toMatch(/^(Қайта қош келдің|Сәлем)/);
  });
  it("бастапқы каталогта ағылшынша атау бар", async () => {
    const { readFileSync } = await import("node:fs");
    const seed = JSON.parse(readFileSync(new globalThis.URL("../seed/catalog.json", import.meta.url), "utf8")) as { offers: { slug: string; titleEn?: string }[] };
    expect(seed.offers.every((o) => typeof o.titleEn === "string" && /^[\x20-\x7e]+$/.test(o.titleEn))).toBe(true);
  });
  it("бар ұсыныстардың ағылшынша атауы: каталогта бар; fill-title-en.sql тек бос өрісті толтырады", async () => {
    await seedCatalog(dbh.db); // бастапқы каталог қайта жазылады — ағылшынша атауымен
    const cat = await (await app.request("/v1/catalog")).json() as { offers: { slug: string; titleEn: string | null }[] };
    expect(cat.offers.find((o) => o.slug === "doner")?.titleEn).toBe("Chicken doner");
    await q("update app.offers set title_en = null");
    await q("update app.offers set title_en = 'Our latte' where slug = 'latte'"); // мекеме өзі жазған — өзгермеуі керек
    const { readFileSync } = await import("node:fs");
    await q(readFileSync(new globalThis.URL("../scripts/fill-title-en.sql", import.meta.url), "utf8"));
    const rows = (await q("select slug, title_en from app.offers where slug in ('doner', 'latte', 'mens-cut') order by slug")).rows;
    expect(rows).toEqual([{ slug: "doner", title_en: "Chicken doner" }, { slug: "latte", title_en: "Our latte" }, { slug: "mens-cut", title_en: "Men's haircut" }]);
  });
});
