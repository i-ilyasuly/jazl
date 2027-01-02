// B-кезең (47-құжат): №11, №12, №13, №15 регрессиялық тестілері
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { createApp } from "../../src/app.js";
import { signInitData } from "../../src/auth/telegram.js";
import { autoRenewTick } from "../../src/services/autoRenew.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { payments } from "../../src/db/schema.js";
import type { Notifier } from "../../src/notify/index.js";
import { closedEverKey } from "../../src/services/orders.js";
import { providerByName } from "../../src/payments/index.js";
import { applyEvent } from "../../src/routes/payments.js";
import { featuresOn } from "../on.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;

d("B-кезең (47-құжат) интеграциялық регрессиялық тестілері", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", PAYMENTS_MODE: "test" });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let seq = 0;
  const key = () => `pb-${Date.now()}-${seq++}`;
  const h = (id = 5001) => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "PB", username: `pb_${id}` }) }, TOKEN),
    "Content-Type": "application/json",
  });
  const q = (text: string, p: unknown[] = []) => dbh.pool.query(text, p).then((r) => r.rows);
  const post = (path: string, body: unknown, headers = h()) => app.request(path, { method: "POST", headers, body: JSON.stringify(body) });
  const get = (path: string, headers = h()) => app.request(path, { headers });
  const uidOf = async (tgId: number) => (await q("select id from app.users where telegram_id=$1", [tgId]))[0].id as string;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    await featuresOn(dbh.db);
    app = createApp(cfg, dbh.db);
  });

  afterAll(async () => { await dbh?.pool.end(); });

  it("№11: pending автожаңарту екінші tick-те қайта алынбайды; webhook paid болғанда renewed_to/auto_renew көшіп notify 1 рет барады", async () => {
    const tgId = 5101;
    await get("/v1/me", h(tgId));
    const uid = await uidOf(tgId);
    const [{ id: offerId, units, price }] = await q("select id, units, price from app.offers where slug='doner'");
    const cardId = randomUUID();
    await q("insert into app.payment_cards (id, user_id, provider, token, brand, last4, exp_month, exp_year, holder) values ($1,$2,'test','tok-pb11','Visa','4242',12,2029,'PB TEST')", [cardId, uid]);

    const oldPackId = randomUUID();
    const consentAt = new Date(Date.now() - 3600_000);
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source, auto_renew, auto_renew_card, auto_renew_at) values ($1,$2,$3,$4,0,$5,$5,now()+interval '10 days','used','purchase',true,$6,$7)",
      [oldPackId, uid, offerId, units, price, cardId, consentAt]);

    const prov = providerByName(cfg, "test")!;
    const origCharge = prov.charge;
    const origCheck = prov.check;
    let charges = 0;
    prov.charge = async () => {
      charges++;
      return { status: "action_required" as const, externalId: `halyk-pending-${charges}`, confirmUrl: null, pending: true };
    };
    prov.check = async () => ({ externalId: "halyk-pending-1", status: "pending" as const });

    const autoRenewSpy = vi.fn(async () => {});
    const fakeNotify = { autoRenew: autoRenewSpy } as unknown as Notifier;

    try {
      await autoRenewTick(dbh.db, cfg, fakeNotify);
      expect(charges).toBe(1);
      // meta->'client'->>'renewOf' сүзгісі қос төлемнен қорғайды (тіпті idempotency_key басқаша болса да)
      const [payRow] = await dbh.db.select().from(payments).where(eq(payments.userId, uid));
      expect(payRow.status).toBe("pending");
      await q("update app.payments set idempotency_key = $1 where id = $2", [key(), payRow.id]);

      await autoRenewTick(dbh.db, cfg, fakeNotify);
      expect(charges).toBe(1);

      // Енді вебхук арқылы paid келеді → renewed_to + auto_renew көшуі және notify 1 рет
      const [freshPay] = await dbh.db.select().from(payments).where(eq(payments.id, payRow.id));
      const res1 = await applyEvent(dbh.db, cfg, prov, freshPay, { externalId: "halyk-pending-1", status: "paid", amount: price }, fakeNotify);
      expect(res1.ok).toBe(true);
      expect(autoRenewSpy).toHaveBeenCalledTimes(1);
      expect(autoRenewSpy).toHaveBeenCalledWith(uid, expect.any(String), expect.anything(), expect.objectContaining({ ok: true, amount: price, packId: freshPay.packId }), expect.anything());

      const [oldAfter] = await q("select renewed_to from app.packs where id=$1", [oldPackId]);
      expect(oldAfter.renewed_to).toBe(freshPay.packId);
      const [newAfter] = await q("select auto_renew, auto_renew_card, status from app.packs where id=$1", [freshPay.packId]);
      expect(newAfter.status).toBe("active");
      expect(newAfter.auto_renew).toBe(true);
      expect(newAfter.auto_renew_card).toBe(cardId);

      // Қайталанған вебхук дубликат хабар жібермейді
      const [paidPay] = await dbh.db.select().from(payments).where(eq(payments.id, payRow.id));
      await applyEvent(dbh.db, cfg, prov, paidPay, { externalId: "halyk-pending-1", status: "paid", amount: price }, fakeNotify);
      expect(autoRenewSpy).toHaveBeenCalledTimes(1);
    } finally {
      prov.charge = origCharge;
      prov.check = origCheck;
    }
  });

  it("№12: GET /v1/orders pclosed_ever белгісін қайта ашылғанда да closed=true деп қайтарады", async () => {
    const tgId = 5102;
    await get("/v1/me", h(tgId));
    const uid = await uidOf(tgId);
    const [{ id: offerId, venue_id: venueId }] = await q("select id, venue_id from app.offers where slug='doner'");
    const [{ id: branchId }] = await q("select id from app.branches where venue_id=$1 and active=true limit 1", [venueId]);
    const packId = randomUUID();
    const orderId = randomUUID();
    const scheduled = new Date(Date.now() + 2 * 3600_000);
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source, offer_snapshot) values ($1,$2,$3,4,3,6000,6000,now()+interval '30 days','active','purchase',$4::jsonb)",
      [packId, uid, offerId, JSON.stringify({ portion: { value: 30, unit: "min" }, planOnly: false, preorder: true })]);
    await q("insert into app.orders (id, pack_id, user_id, branch_id, type, status, scheduled_at, code) values ($1,$2,$3,$4,'plan','accepted',$5,$6)",
      [orderId, packId, uid, branchId, scheduled, "4321"]);
    // Филиал уақытша жабылған тарихи белгі (pclosed_ever), ал филиал қазір қайта ашылған (active=true, closed_until=null)
    await q("insert into app.notify_log (key) values ($1)", [closedEverKey(orderId)]);

    const res = await get("/v1/orders", h(tgId));
    expect(res.status).toBe(200);
    const data = await res.json();
    const row = data.orders.find((o: { id: string }) => o.id === orderId);
    expect(row).toBeTruthy();
    expect(row.closed).toBe(true);
  });

  it("№13: GET /v1/packs және POST /v1/orders тірі ұсыныстан offer_snapshot-ты басым етеді", async () => {
    const tgId = 5103;
    await get("/v1/me", h(tgId));
    const uid = await uidOf(tgId);
    const [{ id: offerId, venue_id: venueId, rules: origRules, details: origDetails }] = await q("select id, venue_id, rules, details from app.offers where slug='doner'");
    const [{ id: branchId }] = await q("select id from app.branches where venue_id=$1 and active=true limit 1", [venueId]);
    const packId = randomUUID();
    const snap = { unitName: "даана-snap", regularUnitPrice: 2000, planOnly: false, preorder: false, choices: [] };
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source, offer_snapshot) values ($1,$2,$3,4,4,6000,6000,now()+interval '30 days','active','purchase',$4::jsonb)",
      [packId, uid, offerId, JSON.stringify(snap)]);

    // Тірі ұсыныс өзгерді: preorder=true және choices бар
    await q("update app.offers set rules = coalesce(rules,'{}'::jsonb) || '{\"preorder\": true}'::jsonb, details = coalesce(details,'{}'::jsonb) || '{\"choices\":[{\"key\":\"s\",\"title\":\"Соус\",\"items\":[\"Ащы\"]}]}'::jsonb where id=$1", [offerId]);
    try {
      const res = await get("/v1/packs", h(tgId));
      expect(res.status).toBe(200);
      const data = await res.json();
      const pk = data.packs.find((x: { id: string }) => x.id === packId);
      expect(pk).toBeTruthy();
      expect(pk.offer.preorder).toBe(false);
      expect(pk.offer.choices).toEqual([]);
      expect(pk.offer.unitName).toBe("даана-snap");

      // POST /v1/orders — snapshot бойынша preorder=false болғандықтан no_preorder қайтарады
      const ord = await post("/v1/orders", { packId, type: "now", branchId, idempotencyKey: key() }, h(tgId));
      expect(ord.status).toBe(409);
      const ordJson = await ord.json();
      expect(ordJson.error).toBe("no_preorder");
    } finally {
      await q("update app.offers set rules=$1::jsonb, details=$2::jsonb where id=$3", [JSON.stringify(origRules), JSON.stringify(origDetails), offerId]);
    }
  });

  it("№15: GET /v1/packs carriedIn бар пакетте valueTotal өрісін дәл қайтарады", async () => {
    const tgId = 5105;
    await get("/v1/me", h(tgId));
    const uid = await uidOf(tgId);
    const [{ id: offerId }] = await q("select id from app.offers where slug='doner'");
    const packId = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,15,15,10800,13500,now()+interval '30 days','active','rebuy')",
      [packId, uid, offerId]);
    await q("insert into app.pack_events (pack_id, type, units_delta, meta) values ($1,'carry_in',3,'{\"value\":2700}'::jsonb)", [packId]);

    const res = await get("/v1/packs", h(tgId));
    expect(res.status).toBe(200);
    const data = await res.json();
    const pk = data.packs.find((x: { id: string }) => x.id === packId);
    expect(pk).toBeTruthy();
    expect(pk.pricePaid).toBe(10800);
    expect(pk.valueTotal).toBe(13500);
    expect(pk.carriedIn).toBe(3);
  });
});
