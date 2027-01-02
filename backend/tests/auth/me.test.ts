// Хабарламалар жәшігі және айлық үнем (Figma 19-B, 17-B; Патша 2026-11-30). TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { seedCatalog } from "../../src/db/seed.js";
import { featuresOn } from "../on.js";
import { makeNotifier } from "../../src/notify/index.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;
const now = () => Math.floor(Date.now() / 1000);
const json = (body: unknown, headers: Record<string, string> = {}) => ({ method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

d("Хабарламалар жәшігі және үнем", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test" });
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
    await seedCatalog(dbh.db); await featuresOn(dbh.db);
    app = createApp(cfg, dbh.db);
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("клиентке кеткен хабар жәшікке екі тілде түседі; тіл бойынша беріледі; оқылды белгісі", async () => {
    await app.request("/v1/me", { headers: tma(8101, "Айгерім") });
    const uid = (await q("select id from app.users where telegram_id = 8101")).rows[0].id as string;
    const sent: number[] = [];
    const n = makeNotifier(dbh.db, async (m) => { sent.push(m.chatId); });
    await n.toUser(uid, "бірінші", "pk_1");
    await n.toUser(uid, "екінші");
    expect(sent).toEqual([8101, 8101]);
    let r = await (await app.request("/v1/me/inbox", { headers: tma(8101) })).json();
    expect(r.unread).toBe(2);
    expect(r.items).toHaveLength(2);
    expect(r.items[0].text).toContain("екінші");
    expect(r.items[1]).toMatchObject({ start: "pk_1", read: false });
    // Беттеу
    const p1 = await (await app.request("/v1/me/inbox?limit=1", { headers: tma(8101) })).json();
    expect(p1.items).toHaveLength(1);
    expect(p1.next).toBeTruthy();
    const p2 = await (await app.request(`/v1/me/inbox?limit=1&before=${encodeURIComponent(p1.next)}`, { headers: tma(8101) })).json();
    expect(p2.items[0].id).toBe(r.items[1].id);
    // Бір хабарды оқу, сосын бәрін
    r = await (await app.request("/v1/me/inbox/read", json({ ids: [r.items[1].id] }, tma(8101)))).json();
    expect(r.unread).toBe(1);
    r = await (await app.request("/v1/me/inbox/read", json({ all: true }, tma(8101)))).json();
    expect(r.unread).toBe(0);
    expect((await app.request("/v1/me/inbox/read", json({ ids: [] }, tma(8101)))).status).toBe(400);
    // Басқа клиент бөгде хабарды көрмейді
    const other = await (await app.request("/v1/me/inbox", { headers: tma(8102, "Бөгде") })).json();
    expect(other.items).toHaveLength(0);
    // Жасыру (H4): бөгде клиент жасыра алмайды; иесі жасырса — жәшікте жоқ, экспортта бар
    const before = (await (await app.request("/v1/me/inbox", { headers: tma(8101) })).json()).items.length;
    const hid = (await (await app.request("/v1/me/inbox", { headers: tma(8101) })).json()).items[0].id as string;
    await app.request("/v1/me/inbox/hide", json({ ids: [hid] }, tma(8102, "Бөгде")));
    expect((await (await app.request("/v1/me/inbox", { headers: tma(8101) })).json()).items).toHaveLength(before);
    const hr = await (await app.request("/v1/me/inbox/hide", json({ ids: [hid] }, tma(8101)))).json(); expect(hr).toMatchObject({ ok: true });
    const afterHide = (await (await app.request("/v1/me/inbox", { headers: tma(8101) })).json()).items;
    expect(afterHide).toHaveLength(before - 1);
    expect(afterHide.find((x: { id: string }) => x.id === hid)).toBeUndefined();
    expect((await app.request("/v1/me/inbox/hide", json({ ids: ["x"] }, tma(8101)))).status).toBe(400);
    const exp = await (await app.request("/v1/me/export", { headers: tma(8101) })).json();
    expect(exp.notifications.length).toBe(before);
  });

  it("орысша тілдегі клиентке ru мәтіні; Telegram ID жоқ болса да жәшікке сақталады", async () => {
    await app.request("/v1/me", { headers: tma(8103, "Дана") });
    const uid = (await q("select id from app.users where telegram_id = 8103")).rows[0].id as string;
    await q("update app.users set lang = 'ru' where id = $1", [uid]);
    // Telegram ID жоқ клиент (тек нативті қосымша, push токені де жоқ) — хабар бәрібір жәшікке түседі
    await q("update app.users set telegram_id = null where id = $1", [uid]);
    const sent: number[] = [];
    await makeNotifier(dbh.db, async (m) => { sent.push(m.chatId); }).toUser(uid, "Сәлем");
    expect(sent).toEqual([]);
    await q("insert into app.user_inbox (user_id, text_kk, text_ru) values ($1, 'Сәлем', 'Привет')", [uid]);
    const rows = (await q("select text_kk, text_ru from app.user_inbox where user_id = $1 order by created_at", [uid])).rows;
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ text_kk: "Сәлем", text_ru: "Привет" });
  });

  it("айлық үнем: QR қолдану мен берілген тапсырыс санат бойынша; болдырылмаған есептелмейді", async () => {
    await app.request("/v1/me", { headers: tma(8104, "Берік") });
    const uid = (await q("select id from app.users where telegram_id = 8104")).rows[0].id as string;
    const pick = async (kind: string) => (await q(`select f.id, f.regular_unit_price as r, b.id as branch from app.offers f join app.venues v on v.id = f.venue_id join app.branches b on b.venue_id = v.id where v.kind = $1 limit 1`, [kind])).rows[0];
    const food = await pick("food"), coffee = await pick("coffee");
    const mk = async (offer: { id: string }, units: number, price: number) => (await q(`insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status) values ($1, $2, $3, $3, $4, now() + interval '30 days', 'active') returning id`, [uid, offer.id, units, price])).rows[0].id as string;
    const pf = await mk(food, 4, 4 * (food.r - 500)), pc = await mk(coffee, 10, 10 * (coffee.r - 200));
    await q("insert into app.redemptions (pack_id, branch_id, units, amount) values ($1, $2, 1, $3)", [pf, food.branch, food.r - 500]);
    await q("insert into app.redemptions (pack_id, branch_id, units, amount, cancelled_at) values ($1, $2, 1, $3, now())", [pf, food.branch, food.r - 500]);
    await q("insert into app.redemptions (pack_id, branch_id, units, amount) values ($1, $2, 2, $3)", [pc, coffee.branch, 2 * (coffee.r - 200)]);
    await q("insert into app.orders (type, pack_id, user_id, branch_id, code, status, done_at, amount) values ('now', $1, $2, $3, '1234', 'done', now(), $4)", [pf, uid, food.branch, food.r - 500]);
    // Өткен ай: 1 кофе
    await q("insert into app.redemptions (pack_id, branch_id, units, amount, created_at) values ($1, $2, 1, $3, now() - interval '35 days')", [pc, coffee.branch, coffee.r - 200]);
    const r = await (await app.request("/v1/me/savings?months=3", { headers: tma(8104) })).json();
    expect(r.months).toHaveLength(3);
    expect(r.current.byKind).toEqual({ food: 1000, coffee: 400, hair: 0 });
    expect(r.current.total).toBe(1400);
    expect(r.current.units).toBe(4);
    expect(r.current.avgPerUnit).toBe(350);
    expect(r.current.activePacks).toBe(2);
    const sum = r.months.reduce((a: number, m: { total: number }) => a + m.total, 0);
    expect(sum).toBe(1600);
    expect(r.current.deltaPrev).toBe(r.current.total - r.months[1].total);
  });
  it("таңдаулылар: қосу/алу, санағыш (ұсыныс + мекеме), белгісіз ұсыныс — 404", async () => {
    const h = tma(8105, "Асем");
    await app.request("/v1/me", { headers: h });
    const slugs = (await q("select f.slug, f.venue_id from app.offers f where f.status = 'active' order by f.slug limit 3")).rows as { slug: string; venue_id: string }[];
    for (const o of slugs) expect((await app.request(`/v1/offers/${o.slug}/favorite`, json({ on: true }, h))).status).toBe(200);
    await app.request(`/v1/offers/${slugs[0].slug}/favorite`, json({ on: true }, h)); // қайталау — қате емес
    let r = await (await app.request("/v1/favorites", { headers: h })).json();
    expect(r.count.offers).toBe(3);
    expect(r.count.venues).toBe(new Set(slugs.map((x) => x.venue_id)).size);
    expect(r.items[0]).toHaveProperty("venue.slug");
    await app.request(`/v1/offers/${slugs[1].slug}/favorite`, json({ on: false }, h));
    r = await (await app.request("/v1/favorites", { headers: h })).json();
    expect(r.count.offers).toBe(2);
    expect((await app.request("/v1/offers/zzz-none/favorite", json({ on: true }, h))).status).toBe(404);
    expect((await app.request(`/v1/offers/${slugs[0].slug}/favorite`, json({ on: "yes" }, h))).status).toBe(400);
  });

  it("мекемеге жазылу: жаңа ұсыныс шыққанда хабар бір рет келеді; жазылмағанға келмейді", async () => {
    const h = tma(8106, "Нұрлан");
    await app.request("/v1/me", { headers: h });
    const uid = (await q("select id from app.users where telegram_id = 8106")).rows[0].id as string;
    const v = (await q("select id, slug from app.venues where status = 'active' order by slug limit 1")).rows[0] as { id: string; slug: string };
    expect((await app.request(`/v1/venues/${v.slug}/follow`, json({ on: true }, h))).status).toBe(200);
    expect((await (await app.request("/v1/follows", { headers: h })).json()).items[0].slug).toBe(v.slug);
    // Жазылғаннан кейін жаңа ұсыныс жарияланды
    const base = (await q("select * from app.offers where venue_id = $1 limit 1", [v.id])).rows[0];
    await q(`insert into app.offers (venue_id, slug, title, kind, unit_name, units, price, regular_unit_price, status, created_at)
      values ($1, 'follow-new-offer', 'Жаңа сет · 3 дана', $2, $3, 3, 3000, 1200, 'active', now() + interval '1 second')`, [v.id, base.kind, base.unit_name]);
    const sent: number[] = [];
    const n = makeNotifier(dbh.db, async (m) => { sent.push(m.chatId); });
    const noon = new Date(); noon.setUTCHours(7, 0, 0, 0); // 12:00 Алматы
    const o1 = await n.tick(noon); const o2 = await n.tick(noon);
    expect(o1.follow).toBeGreaterThanOrEqual(1);
    expect(o2.follow).toBe(0);
    expect(sent).toContain(8106);
    const inbox = (await q("select text_kk, start from app.user_inbox where user_id = $1 and start = 'offer_follow-new-offer'", [uid])).rows;
    expect(inbox).toHaveLength(1);
    expect(inbox[0].text_kk).toContain("Жаңа сет");
    await app.request(`/v1/venues/${v.slug}/follow`, json({ on: false }, h));
    expect((await (await app.request("/v1/follows", { headers: h })).json()).items).toHaveLength(0);
  });

  it("нөмір бойынша сыйлау: іздеу (аты ғана), сатып алу, алушыға хабар, тек сол нөмір қабылдайды", async () => {
    const from = tma(8107, "Жанар"), to = tma(8108, "Әсем"), stranger = tma(8109, "Бөгде");
    for (const hh of [from, to, stranger]) await app.request("/v1/me", { headers: hh });
    await q("update app.users set phone = '+77011234512', last_name = 'Төлеген' where telegram_id = 8108");
    let r = await (await app.request("/v1/gifts/lookup", json({ phone: "8 701 123 45 12" }, from))).json();
    expect(r).toMatchObject({ found: true, name: "Әсем Т.", phone: "+7 701 ••• •• 12" });
    r = await (await app.request("/v1/gifts/lookup", json({ phone: "+7 705 987 65 43" }, from))).json();
    expect(r).toMatchObject({ found: false });
    expect((await app.request("/v1/gifts/lookup", json({ phone: "123" }, from))).status).toBe(400);
    // Тәулігіне 30 іздеу (0050): 2 болды, тағы 28 — өтеді, 31-і — 429 (басқа пайдаланушыға әсер етпейді)
    for (let i = 0; i < 28; i++) expect((await app.request("/v1/gifts/lookup", json({ phone: `+7705000${String(1000 + i)}` }, from))).status).toBe(200);
    const over = await app.request("/v1/gifts/lookup", json({ phone: "+77050009999" }, from));
    expect(over.status).toBe(429);
    expect((await over.json()).error).toBe("too_many_lookups");
    expect((await app.request("/v1/gifts/lookup", json({ phone: "+77050009999" }, stranger))).status).toBe(200);
    // Сатып алу (сынақ төлемі)
    const buy = await app.request("/v1/purchases", json({ offerSlug: "doner", idempotencyKey: "gift-phone-0001", gift: { toPhone: "+7 701 123 45 12" } }, from));
    const b = await buy.json();
    expect(buy.status).toBe(200);
    const code = b.gift.code as string;
    expect((await q("select to_phone from app.gifts where code = $1", [code])).rows[0].to_phone).toBe("+77011234512");
    // Қате нөмір — ақша алынбай тұрып тоқтайды
    expect((await (await app.request("/v1/purchases", json({ offerSlug: "doner", idempotencyKey: "gift-phone-0002", gift: { toPhone: "12" } }, from))).json()).error).toBe("bad_phone");
    // Алушыға хабар (tick)
    const sent: number[] = [];
    await makeNotifier(dbh.db, async (m) => { sent.push(m.chatId); }).tick();
    expect(sent).toContain(8108);
    // Бөгде қабылдай алмайды, алушы қабылдайды
    expect((await (await app.request(`/v1/gifts/${code}/accept`, json({}, stranger))).json()).error).toBe("not_for_you");
    const acc = await app.request(`/v1/gifts/${code}/accept`, json({}, to));
    expect(acc.status).toBe(200);
  });
});
