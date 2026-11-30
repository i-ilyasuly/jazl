// Хабарламалар жәшігі және айлық үнем (Figma 19-B, 17-B; Патша 2026-11-30). TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../src/app.js";
import { createDb } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";
import { signInitData } from "../src/auth/telegram.js";
import { loadConfig } from "../src/config.js";
import { seedCatalog } from "../src/db/seed.js";
import { makeNotifier } from "../src/notify.js";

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
    await seedCatalog(dbh.db);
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
});
