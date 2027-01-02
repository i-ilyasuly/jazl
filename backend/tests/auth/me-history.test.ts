// Қолдану тарихы, күнтізбеге тапсырыстар, Expo push түбіртектері (2026-11-30). TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { seedCatalog } from "../../src/db/seed.js";
import { makePush } from "../../src/notify/push.js";
import { setFeature } from "../../src/core/settings.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;
const now = () => Math.floor(Date.now() / 1000);

d("Тарих, тапсырыстар сүзгісі, push түбіртектері", () => {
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

  async function setup(tg: number) {
    await app.request("/v1/me", { headers: tma(tg) });
    const uid = (await q("select id from app.users where telegram_id = $1", [tg])).rows[0].id as string;
    const o = (await q(`select f.id, f.regular_unit_price as r, b.id as branch, v.kind from app.offers f join app.venues v on v.id = f.venue_id join app.branches b on b.venue_id = v.id where v.kind = 'food' limit 1`)).rows[0];
    const pack = (await q(`insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status) values ($1, $2, 4, 4, $3, now() + interval '30 days', 'active') returning id`, [uid, o.id, 4 * (o.r - 500)])).rows[0].id as string;
    return { uid, o, pack };
  }

  it("тарих: QR (болдырылмаған белгісімен) және тапсырыс, үнем, беттеу; бөгде көрмейді", async () => {
    const { uid, o, pack } = await setup(8201);
    await q("insert into app.redemptions (pack_id, branch_id, units, amount, created_at) values ($1, $2, 1, $3, now() - interval '3 hours')", [pack, o.branch, o.r - 500]);
    await q("insert into app.redemptions (pack_id, branch_id, units, amount, cancelled_at, created_at) values ($1, $2, 1, $3, now(), now() - interval '2 hours')", [pack, o.branch, o.r - 500]);
    await q("insert into app.orders (type, pack_id, user_id, branch_id, code, status, done_at, amount) values ('now', $1, $2, $3, '1234', 'done', now() - interval '1 hour', $4)", [pack, uid, o.branch, o.r - 500]);
    const r = await (await app.request("/v1/me/history", { headers: tma(8201) })).json();
    expect(r.items.map((x: { type: string }) => x.type)).toEqual(["order", "qr", "qr"]);
    expect(r.items[0]).toMatchObject({ units: 1, kind: "food", saved: 500, cancelled: false });
    expect(r.items[1]).toMatchObject({ cancelled: true, saved: 0 });
    const p1 = await (await app.request("/v1/me/history?limit=2", { headers: tma(8201) })).json();
    expect(p1.items).toHaveLength(2);
    const p2 = await (await app.request(`/v1/me/history?limit=2&before=${encodeURIComponent(p1.next)}`, { headers: tma(8201) })).json();
    expect(p2.items).toHaveLength(1);
    expect(p2.next).toBeNull();
    expect((await (await app.request("/v1/me/history", { headers: tma(8202, "Бөгде") })).json()).items).toHaveLength(0);
  });

  it("сатып алу тарихы: төленген/қайтарылған, бонус, карта белгісі; ұсыныс бойынша үнем; /v1/me телефоны мен баптаулары", async () => {
    const { uid, o, pack } = await setup(8205);
    await q("update app.users set phone = '+77011234512' where id = $1", [uid]);
    const card = (await q("insert into app.payment_cards (user_id, provider, token, brand, last4, exp_month, exp_year) values ($1, 'test', 'tok8205', 'Visa', '4417', 8, 2028) returning id", [uid])).rows[0].id;
    await q(`insert into app.payments (user_id, pack_id, provider, amount, status, method, paid_at, meta, card_id) values ($1, $2, 'test', 5600, 'paid', 'card', now() - interval '1 day', '{"bonus":{"used":400},"count":1}', $3)`, [uid, pack, card]);
    await q(`insert into app.payments (user_id, pack_id, provider, amount, status, method, paid_at, refunded) values ($1, $2, 'test', 4000, 'refunded', 'kaspi', now() - interval '2 days', 4000)`, [uid, pack]);
    await q(`insert into app.payments (user_id, provider, amount, status, method) values ($1, 'test', 999, 'failed', 'card')`, [uid]);
    // #37 A: bonus өшірулі кезде bonus: 0, total толық сақталады; қосулыда bonus: 400
    const rOff = await (await app.request("/v1/me/purchases", { headers: tma(8205) })).json();
    expect(rOff.items[0]).toMatchObject({ amount: 5600, bonus: 0, total: 6000, label: "Visa •• 4417", status: "paid", kind: "food" });
    await setFeature(dbh.db, "bonus", true);
    const r = await (await app.request("/v1/me/purchases", { headers: tma(8205) })).json();
    expect(r.items).toHaveLength(2);
    expect(r.items[0]).toMatchObject({ amount: 5600, bonus: 400, total: 6000, label: "Visa •• 4417", status: "paid", kind: "food" });
    expect(r.items[1]).toMatchObject({ status: "refunded", label: "Kaspi Pay" });
    await setFeature(dbh.db, "bonus", false);
    expect((await (await app.request("/v1/me/purchases", { headers: tma(8206, "Бөгде") })).json()).items).toHaveLength(0);
    await q("insert into app.redemptions (pack_id, branch_id, units, amount) values ($1, $2, 2, $3)", [pack, o.branch, 2 * (o.r - 500)]);
    const sv = await (await app.request("/v1/me/savings", { headers: tma(8205) })).json();
    expect(sv.byOffer[0]).toMatchObject({ saving: 1000, units: 2, kind: "food" });
    const me = await (await app.request("/v1/me", { headers: tma(8205) })).json();
    expect(me.user).toMatchObject({ phone: "+7 701 ••• 45 12", telegram: true, notify: { expiry: true, promo: false } });
  });

  it("тапсырыстар: from/to сүзгісі мен санат (күнтізбе нүктелері)", async () => {
    const { uid, o, pack } = await setup(8203);
    for (const days of [2, 10, 40]) await q(`insert into app.orders (type, pack_id, user_id, branch_id, code, scheduled_at) values ('plan', $1, $2, $3, '1111', now() + make_interval(days => $4))`, [pack, uid, o.branch, days]);
    const from = new Date().toISOString(), to = new Date(Date.now() + 31 * 86400_000).toISOString();
    const r = await (await app.request(`/v1/orders?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { headers: tma(8203) })).json();
    expect(r.orders).toHaveLength(2);
    expect(r.orders[0]).toMatchObject({ kind: "food" });
    expect(r.orders[0].offerSlug).toBeTruthy();
    expect((await (await app.request("/v1/orders", { headers: tma(8203) })).json()).orders).toHaveLength(3);
  });

  it("push түбіртегі: DeviceNotRegistered — токен өшеді, дайын емес түбіртек күтеді", async () => {
    const { uid } = await setup(8204);
    await q("insert into app.push_tokens (token, user_id, platform) values ('ExponentPushToken[dead]', $1, 'ios'), ('ExponentPushToken[live]', $1, 'ios')", [uid]);
    let n = 0;
    const push = makePush(dbh.db, async (msgs) => ({ data: (msgs as unknown[]).map(() => ({ status: "ok" as const, id: `t${++n}` })) }),
      async (ids) => ({ data: Object.fromEntries(ids.filter((id) => id !== "t2").map((id) => [id, { status: "error" as const, details: { error: "DeviceNotRegistered" } }])) }));
    expect(await push.send(uid, { body: "сынақ" })).toBe(2);
    expect((await q("select count(*)::int n from app.push_receipts")).rows[0].n).toBe(2);
    // 15 минут өтпей — тексерілмейді
    expect(await push.checkReceipts!()).toBe(0);
    const later = new Date(Date.now() + 16 * 60_000);
    expect(await push.checkReceipts!(later)).toBe(1);
    const left = (await q("select token from app.push_tokens where user_id = $1", [uid])).rows.map((x) => x.token);
    expect(left).toHaveLength(1);
    // t2 әлі дайын емес — кестеде қалды
    expect((await q("select ticket_id from app.push_receipts")).rows.map((x) => x.ticket_id)).toEqual(["t2"]);
  });
});
