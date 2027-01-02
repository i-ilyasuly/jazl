// E-кезең (47-құжат): №26, №27 (тірі), №30–№34 регрессиялық тестілері
import fs from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { createApp } from "../../src/app.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { setSetting } from "../../src/core/settings.js";

const DB_URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const ADMIN_TG = 990501;
const OWNER_TG = 990502;
const CASHIER_TG = 990503;
const CLIENT_TG = 990504;
const d = DB_URL ? describe : describe.skip;

describe("E-кезең · notify.ts static тексерісі (№32)", () => {
  it("priorAsked telegram_id is not null және deleted_at is null сүзеді, venue_follows active тексереді", () => {
    const src = fs.readFileSync(new URL("../../src/notify.ts", import.meta.url), "utf8");
    expect(src).toContain("and u.telegram_id is not null and u.deleted_at is null");
    expect(src).toContain("where v.status = 'active'");
  });
});

d("E-кезең (47-құжат) интеграциялық регрессиялық тестілері", () => {
  const cfg = loadConfig({
    DATABASE_URL: DB_URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", PAYMENTS_MODE: "test",
    ADMIN_IDS: String(ADMIN_TG), HALYK_INSTALLMENT: "off",
  });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let adminToken = "";
  const PIN = "642815";
  const h = (id: number, extra: Record<string, string> = {}) => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "PE" }) }, TOKEN),
    "Content-Type": "application/json",
    ...extra,
  });
  const admH = () => ({ ...h(ADMIN_TG), "X-Admin-Token": adminToken });
  const q = (text: string, p: unknown[] = []) => dbh.pool.query(text, p).then((r) => r.rows);
  const post = (path: string, body: unknown, headers = h(CLIENT_TG)) => app.request(path, { method: "POST", headers, body: JSON.stringify(body) });
  const get = (path: string, headers = h(CLIENT_TG)) => app.request(path, { headers });

  let venueId = "";
  let offerId = "";
  let branchId = "";
  let ownerId = "";
  let cashierId = "";
  let clientId = "";

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: DB_URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(DB_URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    app = createApp(cfg, dbh.db);

    await get("/v1/me", h(ADMIN_TG));
    const pinRes = await post("/v1/admin/pin", { pin: PIN, setup: true }, h(ADMIN_TG));
    adminToken = (await pinRes.json()).token;
    await get("/v1/me", h(OWNER_TG));
    await get("/v1/me", h(CASHIER_TG));
    await get("/v1/me", h(CLIENT_TG));

    const [{ id: oid, venue_id: vid }] = await q("select id, venue_id from app.offers where slug='doner'");
    offerId = oid;
    venueId = vid;
    const [{ id: bid }] = await q("select id from app.branches where venue_id=$1 and active=true limit 1", [venueId]);
    branchId = bid;
    ownerId = (await q("select id from app.users where telegram_id=$1", [OWNER_TG]))[0].id;
    cashierId = (await q("select id from app.users where telegram_id=$1", [CASHIER_TG]))[0].id;
    clientId = (await q("select id from app.users where telegram_id=$1", [CLIENT_TG]))[0].id;
    await q("insert into app.venue_staff (venue_id, user_id, role, status) values ($1,$2,'owner','active') on conflict do nothing", [venueId, ownerId]);
    await q("insert into app.venue_staff (venue_id, user_id, role, status) values ($1,$2,'cashier','active') on conflict do nothing", [venueId, cashierId]);
  });

  afterAll(async () => { await dbh?.pool.end(); });

  it("№26: POST /v1/cards/:id/remove автожаңартуды өшіріп, auto_renew_off жазады", async () => {
    const cardId = randomUUID();
    const packId = randomUUID();
    await q("insert into app.payment_cards (id, user_id, provider, token, brand, last4, exp_month, exp_year) values ($1,$2,'halyk',$3,'Visa','4242',12,2028)", [cardId, clientId, "tok_" + cardId]);
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source, auto_renew, auto_renew_card) values ($1,$2,$3,4,4,6000,6000,now()+interval '20 days','active','purchase',true,$4)", [packId, clientId, offerId, cardId]);

    const res = await post(`/v1/cards/${cardId}/remove`, {}, h(CLIENT_TG));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, disabledAutoRenew: 1 });

    const [pk] = await q("select auto_renew, auto_renew_card from app.packs where id=$1", [packId]);
    expect(pk.auto_renew).toBe(false);
    expect(pk.auto_renew_card).toBeNull();
    const [ev] = await q("select type, meta from app.pack_events where pack_id=$1 and type='auto_renew_off'", [packId]);
    expect(ev.meta).toMatchObject({ via: "card_removed", cardId });
  });

  it("№27 (тірі): redemptions/:id/cancel чектің public.status өрісін 'Бас тартылды' қылып, internalStatus='cancelled' қайтарады", async () => {
    const packId = randomUUID();
    const redId = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,4,3,6000,6000,now()+interval '20 days','active','purchase')", [packId, clientId, offerId]);
    await q("insert into app.redemptions (id, pack_id, branch_id, units, amount, fee_pct, cashier_id, idempotency_key) values ($1,$2,$3,1,1500,10,$4,$5)", [redId, packId, branchId, cashierId, randomUUID()]);
    const rcNo = (await q(
      "insert into app.receipts (user_id, pack_id, venue_id, kind, total, public, internal) values ($1,$2,$3,'use',0,$4::jsonb,$5::jsonb) returning no",
      [clientId, packId, venueId, JSON.stringify({ status: "Қолданылды", title: "Донер" }), JSON.stringify({ redemptionId: redId, status: { current: "ok", history: [] } })],
    ))[0].no;

    const cRes = await post(`/v1/venue/redemptions/${redId}/cancel`, {}, h(OWNER_TG));
    expect(cRes.status).toBe(200);

    const rcRes = await get(`/v1/receipts/no/${rcNo}`, h(CLIENT_TG));
    expect(rcRes.status).toBe(200);
    const { receipt } = await rcRes.json();
    expect(receipt.status).toBe("Бас тартылды");
    expect(receipt.internalStatus).toBe("cancelled");
  });

  it("№32: complaints dueAt settings.complaintHours мәнін қолданады", async () => {
    await setSetting(dbh.db, "complaintHours", 48);
    const packId = randomUUID();
    const cmpId = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,4,3,6000,6000,now()+interval '20 days','active','purchase')", [packId, clientId, offerId]);
    const created = new Date("2026-12-20T10:00:00.000Z");
    await q("insert into app.complaints (id, user_id, venue_id, pack_id, reason, text, status, created_at) values ($1,$2,$3,$4,'quality','test','new',$5)", [cmpId, clientId, venueId, packId, created]);

    const res = await get(`/v1/venue/${venueId}/complaints`, h(OWNER_TG));
    expect(res.status).toBe(200);
    const { complaints } = await res.json();
    const item = complaints.find((x: { id: string }) => x.id === cmpId);
    expect(item).toBeTruthy();
    expect(Date.parse(item.dueAt) - created.getTime()).toBe(48 * 3600_000);
  });

  it("№33: admin checklist validDays=180 -> ok, offers pausedByVenue, admin/money uses тапсырыстарды санайды", async () => {
    const revOffer = randomUUID();
    await q("insert into app.offers (id, venue_id, slug, kind, title, unit_name, units, price, regular_unit_price, valid_days, status, photos, rules) values ($1,$2,$3,'food','Test 180d','дана',4,4000,1500,180,'paused',ARRAY['https://example.com/a.jpg'],'{\"pausedByVenue\":true}'::jsonb)", [revOffer, venueId, "test-180d-" + revOffer.slice(0, 6)]);

    const chkRes = await get(`/v1/admin/offers/${revOffer}`, admH());
    expect(chkRes.status).toBe(200);
    const { offer } = await chkRes.json();
    const validCheck = offer.checks.find((x: { t: string }) => x.t.includes("Мерзімі"));
    expect(validCheck.s).toBe("ok");

    const offRes = await get(`/v1/venue/${venueId}/offers`, h(OWNER_TG));
    expect(offRes.status).toBe(200);
    const { offers } = await offRes.json();
    expect(offers.find((x: { id: string }) => x.id === revOffer)?.pausedByVenue).toBe(true);

    // payable order counts in admin/money uses
    const beforeUses = (await (await get("/v1/admin/money?period=30", admH())).json()).money.uses as number;
    const packId = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,4,3,6000,6000,now()+interval '20 days','active','purchase')", [packId, clientId, offerId]);
    await q("insert into app.orders (pack_id, user_id, branch_id, type, status, code, amount, fee_pct, done_at) values ($1,$2,$3,'now','done','1234',1500,10,now())", [packId, clientId, branchId]);
    const afterUses = (await (await get("/v1/admin/money?period=30", admH())).json()).money.uses as number;
    expect(afterUses).toBe(beforeUses + 1);
  });

  it("№34.4, №34.10, №34.12: HALYK_INSTALLMENT=off, search title_en/keywords, map f.kind, reviews?venue=", async () => {
    // Enable feature flag in DB, but HALYK_INSTALLMENT env is "off"
    await setSetting(dbh.db, "features", { gifts: false, bonus: false, extendPaid: false, extendFree: false, installment: true });
    await q("update app.offers set title_en = 'Crispy Wrap EN', details = coalesce(details, '{}'::jsonb) || '{\"keywords\":[\"lavash-special\"]}'::jsonb, rules = coalesce(rules, '{}'::jsonb) || '{\"installment\":[6]}'::jsonb where id=$1", [offerId]);

    const catRes = await get("/v1/catalog", h(CLIENT_TG));
    expect(catRes.status).toBe(200);
    const cat = await catRes.json();
    const catOffer = cat.offers.find((o: { slug: string }) => o.slug === "doner");
    expect(catOffer?.rules?.installment).toBeUndefined();

    const sEn = await (await get("/v1/catalog/search?q=crispy", h(CLIENT_TG))).json();
    expect(sEn.items.some((x: { slug: string; titleEn?: string | null }) => x.slug === "doner" && x.titleEn === "Crispy Wrap EN")).toBe(true);
    const sKw = await (await get("/v1/catalog/search?q=lavash-special", h(CLIENT_TG))).json();
    expect(sKw.items.some((x: { slug: string }) => x.slug === "doner")).toBe(true);

    // Map filters by f.kind (not v.kind)
    await q("update app.branches set lat=49.80, lng=73.10 where id=$1", [branchId]);
    const crossOffer = randomUUID();
    await q("insert into app.offers (id, venue_id, slug, kind, title, unit_name, units, price, regular_unit_price, valid_days, status) values ($1,$2,$3,'coffee','Cross Coffee','кесе',4,3000,1000,30,'active')", [crossOffer, venueId, "cross-coffee-" + crossOffer.slice(0, 6)]);
    const mapRes = await (await get("/v1/catalog/map?minLat=49&maxLat=51&minLng=72&maxLng=74&kind=coffee", h(CLIENT_TG))).json();
    expect(mapRes.pins.some((p: { branchId: string }) => p.branchId === branchId)).toBe(true);

    // reviews?venue=<slug> includes ended offer reviews
    const [{ slug: vSlug }] = await q("select slug from app.venues where id=$1", [venueId]);
    const endedOffer = randomUUID();
    const endedPack = randomUUID();
    await q("insert into app.offers (id, venue_id, slug, kind, title, unit_name, units, price, regular_unit_price, valid_days, status) values ($1,$2,$3,'food','Ended Offer','дана',4,4000,1500,30,'ended')", [endedOffer, venueId, "ended-rev-" + endedOffer.slice(0, 6)]);
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,4,0,4000,4000,now()+interval '5 days','used','purchase')", [endedPack, clientId, endedOffer]);
    await q("insert into app.ratings (pack_id, user_id, venue_id, stars, text) values ($1,$2,$3,5,'Ескі ұсыныстың пікірі')", [endedPack, clientId, venueId]);
    const rvRes = await (await get(`/v1/catalog/reviews?venue=${vSlug}`, h(CLIENT_TG))).json();
    expect(rvRes.ok).toBe(true);
    expect(rvRes.reviews.some((x: { text: string | null }) => x.text === "Ескі ұсыныстың пікірі")).toBe(true);
  });

  it("№34.15: /orders/:id/cancel PIN сұрайды және кассир рөлінде ақша өрістері берілмейді", async () => {
    // Set user PIN and verify cancel requires X-Pin-Token
    const setPin = await post("/v1/me/pin", { pin: "1357" }, h(CLIENT_TG));
    expect(setPin.status).toBe(200);
    const packId = randomUUID();
    const ordId = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,4,3,6000,6000,now()+interval '20 days','active','purchase')", [packId, clientId, offerId]);
    await q("insert into app.orders (id, pack_id, user_id, branch_id, type, status, code, amount, fee_pct, scheduled_at) values ($1,$2,$3,$4,'plan','sent','4321',1500,10,now()+interval '1 day')", [ordId, packId, clientId, branchId]);

    const noPinCancel = await post(`/v1/orders/${ordId}/cancel`, {}, h(CLIENT_TG));
    expect(noPinCancel.status).toBe(403);
    expect((await noPinCancel.json()).error).toBe("pin_required");

    // Cashier endpoints omit money fields
    const dash = await (await get(`/v1/venue/${venueId}/dashboard`, h(CASHIER_TG))).json();
    expect(dash.dashboard.revenueToday).toBeUndefined();
    expect(dash.dashboard.revenueYesterday).toBeUndefined();
    expect(dash.dashboard.cashierRevenue).toBeUndefined();

    const hist = await (await get(`/v1/venue/${venueId}/history?days=7`, h(CASHIER_TG))).json();
    expect(hist.summary.amount).toBeUndefined();
    for (const item of hist.items) {
      expect(item.amount).toBeUndefined();
      expect(item.venueAmount).toBeUndefined();
    }

    const offs = await (await get(`/v1/venue/${venueId}/offers`, h(CASHIER_TG))).json();
    for (const o of offs.offers) {
      expect(o.fromPrice).toBeUndefined();
      expect(o.unitPrice).toBeUndefined();
    }

    const ord = await (await get(`/v1/venue/${venueId}/orders/${ordId}`, h(CASHIER_TG))).json();
    expect(ord.order.amount).toBeUndefined();
    expect(ord.order.venueAmount).toBeUndefined();
  });
});
