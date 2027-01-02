// Medeo боты: вебхук, /start (жаңа және қайта келген), /packs, /help, /support (клиент ↔ иесі), /business, /lang; баптау скрипті (Telegram жасанды)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { Hono } from "hono";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { featuresOn } from "../on.js";
import { loadConfig } from "../../src/core/config.js";
import { botRoutes } from "../../src/bot/handler.js";
import { runSetup, setupOnce } from "../../src/bot/setup.js";
import { webhookSecret, type TgCall } from "../../src/bot/api.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;
type Sent = { method: string; body: Record<string, unknown> };

d("Medeo боты", () => {
  const base = { DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", PUBLIC_URL: "https://api.example.com" };
  const cfg = loadConfig(base);
  let dbh: ReturnType<typeof createDb>;
  const sent: Sent[] = [];
  const call: TgCall = async (method, body) => { sent.push({ method, body: (body ?? {}) as Record<string, unknown> }); return { ok: true, result: true }; };
  const appOf = (c = cfg) => { const a = new Hono(); a.route("/bot", botRoutes(c, dbh.db, call)); return a; };
  const upd = (a: Hono, u: object, secret = webhookSecret(cfg)) => a.request("/bot/webhook", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secret }, body: JSON.stringify(u) });
  let n = 1;
  const msg = (text: string, from: object = { id: 7001, first_name: "Әли", language_code: "kk" }) => ({ update_id: n++, message: { message_id: n, chat: { id: (from as { id: number }).id, type: "private" }, from, text } });
  const last = () => sent.filter((x) => x.method === "sendMessage").at(-1)!.body;
  const buttons = (b: Record<string, unknown>) => ((b.reply_markup as { inline_keyboard: { text: string; url?: string; callback_data?: string; style?: string }[][] }).inline_keyboard).flat();

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL }); await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await admin.end();
    await runMigrations(URL!, "disable"); dbh = createDb(cfg); await seedCatalog(dbh.db); await featuresOn(dbh.db);
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("құпиясыз не қате құпия — 401, ештеңе жіберілмейді", async () => {
    const a = appOf();
    expect((await upd(a, msg("/start"), "wrong")).status).toBe(401);
    expect(sent.length).toBe(0);
  });

  it("/start жаңа адам: сәлемдесу (аты экрандалған), «Medeo қосымшасын ашу» көк батырма, «Қалай жұмыс істейді?», «Мен мекеме иесімін»; орысша Telegram — орысша", async () => {
    const a = appOf();
    expect((await upd(a, msg("/start", { id: 7002, first_name: "<Әли>", language_code: "kk" }))).status).toBe(200);
    const b = last();
    expect(b.parse_mode).toBe("HTML"); expect(b.text).toContain("Сәлем, &lt;Әли&gt;!");
    const bt = buttons(b);
    expect(bt[0]).toMatchObject({ text: "Medeo қосымшасын ашу", url: "https://api.example.com/app/home", style: "primary" });
    expect(bt.map((x) => x.callback_data)).toEqual(expect.arrayContaining(["help", "business"]));
    await upd(a, msg("/start", { id: 7003, first_name: "Анна", language_code: "ru" }));
    expect(last().text).toContain("Здравствуйте, Анна!");
  });

  it("/start қайта келген (пакеті бар): пакет саны, бонус, ең жақын мерзім tg-time; /packs — тізім және «Пакеттерімді ашу»", async () => {
    const u = (await dbh.pool.query("insert into app.users (telegram_id, first_name, lang) values (7010, 'Дана', 'kk') returning id")).rows[0].id;
    const offer = (await dbh.pool.query("select id from app.offers where slug = 'doner'")).rows[0].id;
    await dbh.pool.query("insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status, source) values ($1, $2, 4, 3, 6000, now() + interval '10 days', 'active', 'purchase')", [u, offer]);
    await dbh.pool.query("insert into app.bonuses (user_id, kind, amount, \"left\", units, expires_at) values ($1, 'manual', 1500, 1500, 0, now() + interval '1 month')", [u]);
    const a = appOf();
    await upd(a, msg("/start", { id: 7010, first_name: "Дана" }));
    const b = last();
    expect(b.text).toContain("Қайта қош келдіңіз, Дана!"); expect(b.text).toContain("<b>1</b>"); expect(b.text).toContain("1 500 ₸");
    expect(b.text).toMatch(/<tg-time unix="\d+" format="D">\d+ \S+<\/tg-time>/);
    expect(buttons(b)[0]).toMatchObject({ url: "https://api.example.com/app/p_packs" });
    await upd(a, msg("/packs", { id: 7010, first_name: "Дана" }));
    expect(last().text).toContain("Белсенді пакеттеріңіз"); expect(last().text).toContain("<b>3/4</b>");
  });

  it("/help — қадамдар мен жиналатын сұрақтар; /business — панельдегі өтінім; /lang — тілді боттың өзінде ауыстыру", async () => {
    const a = appOf();
    await upd(a, msg("/help")); expect(last().text).toContain("<blockquote expandable>");
    expect(buttons(last()).map((x) => x.url)).toContain("https://api.example.com/app/p_help");
    await upd(a, msg("/business")); expect(buttons(last())[0].url).toBe("https://medeo-panel.vercel.app/apply");
    await upd(a, msg("/lang")); expect(buttons(last()).map((x) => x.callback_data)).toEqual(["lg:kk", "lg:ru", "lg:en"]);
    await dbh.pool.query("insert into app.users (telegram_id, first_name, lang) values (7020, 'Ерлан', 'kk')");
    const tap = (id: number, data: string) => upd(a, { update_id: n++, callback_query: { id: "q" + n, from: { id, language_code: "kk" }, message: { chat: { id } }, data } });
    await tap(7020, "lg:ru");
    expect((await dbh.pool.query("select lang from app.users where telegram_id = 7020")).rows[0].lang).toBe("ru");
    expect(last().text).toContain("на русском");
    await tap(7021, "lg:ru"); expect(last().text).toContain("Сначала войдите в приложение"); // аккаунты жоқ — алдамаймыз
  });

  it("ботта мини аппқа апаратын бірде-бір батырма қалмады", () => {
    const all = JSON.stringify(sent.map((x) => x.body));
    expect(all).not.toContain("startapp"); expect(all).not.toContain("web_app"); expect(all).not.toContain("miniapp");
  });

  it("/support: қолдау аккаунты бапталса — жеке чатқа сілтеме", async () => {
    await upd(appOf(loadConfig({ ...base, SUPPORT_USERNAME: "medeo_help" })), msg("/support")); expect(buttons(last())[0].url).toBe("https://t.me/medeo_help");
  });

  it("қолдау: клиент жазады → иесіне жетеді → иесі Reply жасайды → жауап клиентке кетеді", async () => {
    const a = appOf(loadConfig({ ...base, ADMIN_IDS: "501, 502" }));
    const aigerim = { id: 7030, first_name: "Айгерім <b>", username: "aigerim_k", language_code: "kk" };
    await upd(a, msg("/start support", aigerim)); expect(last().text).toContain("осы чатқа бір хабарламамен жазыңыз");
    let k = sent.length;
    await upd(a, msg("Төлем өтпеді <script> #u501", aigerim));
    const got = sent.slice(k);
    expect(got.map((x) => x.body.chat_id)).toEqual([501, 502, 7030]);
    const card = String(got[0].body.text);
    expect(card).toContain("Айгерім &lt;b&gt; · @aigerim_k"); expect(card).toContain("Төлем өтпеді &lt;script&gt;"); expect(card.endsWith("#u7030")).toBe(true);
    expect(got[2].body.text).toContain("Medeo командасына жетті");
    // Скриншот: сурет көшіріледі, астында кім екені
    k = sent.length;
    await upd(a, { update_id: n++, message: { message_id: 77, chat: { id: 7030, type: "private" }, from: aigerim, photo: [{ file_id: "x" }], caption: "Мынау" } });
    expect(sent[k]).toMatchObject({ method: "copyMessage", body: { chat_id: 501, from_chat_id: 7030, message_id: 77 } }); expect(String(sent[k].body.caption)).toContain("Мынау");
    // Иесінің жауабы — тек ботқа Reply жасағанда, дәл сол клиентке
    const plain = card.replace(/<[^>]+>/g, "");
    k = sent.length;
    await upd(a, { update_id: n++, message: { message_id: 90, chat: { id: 501, type: "private" }, from: { id: 501, first_name: "Иесі" }, text: "Қазір тексереміз", reply_to_message: { text: plain, from: { is_bot: true } } } });
    expect(sent[k]).toEqual({ method: "copyMessage", body: { chat_id: 7030, from_chat_id: 501, message_id: 90 } }); expect(last().text).toContain("жетті");
    // Бөтен адам сол белгіні қойып Reply жасаса — ешкімге кетпейді, өз хабары ретінде иелерге барады
    k = sent.length;
    await upd(a, { update_id: n++, message: { message_id: 91, chat: { id: 7031, type: "private" }, from: { id: 7031, first_name: "Бөтен" }, text: "алдау", reply_to_message: { text: plain, from: { is_bot: true } } } });
    expect(sent.slice(k).some((x) => x.method === "copyMessage")).toBe(false); expect(sent.slice(k).some((x) => x.body.chat_id === 7030)).toBe(false);
  });

  it("қолдау: хабар жетпесе «жетті» демейді; 10 минутта 10 хабардан артық емес; қабылдайтын адам жоқ болса — уәде бермейді", async () => {
    const c = loadConfig({ ...base, ADMIN_IDS: "501" });
    const broken = new Hono(); const out: Sent[] = [];
    broken.route("/bot", botRoutes(c, dbh.db, async (method, body) => { const x = body as Record<string, unknown>; out.push({ method, body: x }); return { ok: x.chat_id !== 501 }; }));
    await upd(broken, msg("көмек керек", { id: 7040, first_name: "Ерлан", language_code: "kk" }));
    expect(out.at(-1)!.body.text).toContain("Хабар жетпеді");
    const a = appOf(c); const k = sent.length;
    for (let i = 0; i < 12; i++) await upd(a, msg("хабар " + i, { id: 7041, first_name: "Көп", language_code: "kk" }));
    expect(sent.slice(k).filter((x) => x.body.chat_id === 501)).toHaveLength(10); expect(last().text).toContain("10 минуттан кейін");
    await upd(appOf(), msg("сәлем", { id: 7042, first_name: "Кім", language_code: "kk" })); expect(last().text).not.toContain("жетті");
  });

  it("батырма «Қалай жұмыс істейді?» — answerCallbackQuery және көмек мәтіні; топтағы хабарға жауап жоқ", async () => {
    const a = appOf(); const before = sent.length;
    await upd(a, { update_id: n++, callback_query: { id: "q1", from: { id: 7001, language_code: "kk" }, message: { chat: { id: 7001 } }, data: "help" } });
    expect(sent.slice(before).map((x) => x.method)).toEqual(expect.arrayContaining(["answerCallbackQuery", "sendMessage"]));
    const k = sent.length;
    await upd(a, { update_id: n++, message: { message_id: 1, chat: { id: -100, type: "group" }, from: { id: 7001 }, text: "/start" } });
    expect(sent.length).toBe(k);
  });

  it("баптау: басқа бот болса — ештеңе өзгертілмейді; дұрыс бот — мини апп батырмасы командалар мәзіріне ауысады, үш тілде (kk, ru, en) командалар мен сипаттамалар, вебхук құпиясымен", async () => {
    const calls: Sent[] = []; const logs: string[] = [];
    const mk = (username: string): TgCall => async (method, body) => {
      calls.push({ method, body: (body ?? {}) as Record<string, unknown> });
      if (method === "getMe") return { ok: true, result: { username } };
      if (method === "getWebhookInfo") return { ok: true, result: { url: "https://api.example.com/bot/webhook", pending_update_count: 0 } };
      return { ok: true, result: true };
    };
    expect(await runSetup(cfg, mk("other_bot"), (s) => logs.push(s))).toBe(false);
    expect(calls.map((c) => c.method)).toEqual(["getMe"]);
    calls.length = 0;
    expect(await runSetup(cfg, mk("Mmedeo_bot"), (s) => logs.push(s))).toBe(true);
    const by = (m: string) => calls.filter((c) => c.method === m).map((c) => c.body);
    expect(by("setChatMenuButton")[0]).toMatchObject({ menu_button: { type: "commands" } });
    expect(by("setMyCommands").map((b) => b.language_code)).toEqual([undefined, "ru", "en"]);
    expect(by("setMyDescription").every((b) => String(b.description).length <= 512)).toBe(true);
    expect(by("setMyShortDescription").every((b) => String(b.short_description).length <= 120)).toBe(true);
    expect(by("setWebhook")[0]).toMatchObject({ url: "https://api.example.com/bot/webhook", secret_token: webhookSecret(cfg), allowed_updates: ["message", "callback_query"] });
    expect(logs.join("\n")).not.toContain(TOKEN);
  });

  it("баптауды сервер өзі бір рет орнатады: екінші тексерісте қайталанбайды, сәтсіз болса — келесіде қайта көреді", async () => {
    const calls: string[] = []; let up = false;
    const call2: TgCall = async (method) => { calls.push(method); return method === "getMe" ? { ok: up, result: { username: "Mmedeo_bot" } } : { ok: true, result: {} }; };
    expect(await setupOnce(dbh.db, cfg, call2, () => {})).toBe("failed"); // Telegram жауап бермеді
    up = true;
    expect(await setupOnce(dbh.db, cfg, call2, () => {})).toBe("done"); expect(calls).toContain("setChatMenuButton"); expect(calls).not.toContain("setWebhook"); // кезектегі хабарлар жоғалмайды
    calls.length = 0;
    expect(await setupOnce(dbh.db, cfg, call2, () => {})).toBe("already"); expect(calls).toEqual([]);
  });
});
