// A-кезең (47-құжат): №1, №3, №4, №5, №7, №9 регрессиялық тестілері
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { createApp } from "../../src/app.js";
import { signInitData } from "../../src/auth/telegram.js";
import { autoRenewTick } from "../../src/services/autoRenew.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb, withAdvisoryLock } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { payments } from "../../src/db/schema.js";
import { halykProvider } from "../../src/payments/halyk.js";
import { providerByName } from "../../src/payments/index.js";
import { xpaymentProvider } from "../../src/payments/xpayment.js";
import { receiptPdf } from "../../src/receipt/pdf.js";
import { applyEvent, expireStalePayments } from "../../src/routes/payments.js";
import { startPurchase } from "../../src/routes/purchases.js";
import { featuresOn } from "../on.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const ADMIN_TG = 990101;
const d = URL ? describe : describe.skip;

describe("A-кезең · провайдер және PDF unit тестілері (№5a, №7)", () => {
  it("№5a: Halyk refund() REFUND немесе CANCEL күйінде қайта қайтару сұрамай ok: true береді", async () => {
    const calls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const u = String(input);
      calls.push(u);
      if (u.includes("/oauth2/token")) {
        return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
      }
      if (u.includes("/check-status/payment/transaction/inv-done")) {
        return new Response(JSON.stringify({ resultCode: "100", transaction: { id: "tx-1", invoiceID: "inv-done", amount: 5000, statusName: "REFUND" } }), { status: 200 });
      }
      if (u.includes("/check-status/payment/transaction/inv-cancel")) {
        return new Response(JSON.stringify({ resultCode: "100", transaction: { id: "tx-2", invoiceID: "inv-cancel", amount: 3000, statusName: "CANCEL" } }), { status: 200 });
      }
      return new Response("{}", { status: 500 });
    };
    const p = halykProvider({ env: "test", clientId: "c", clientSecret: "s", terminalId: "t", hashKey: "hk", fetch: mockFetch });
    expect(await p.refund!("inv-done", 5000)).toEqual({ ok: true });
    expect(await p.refund!("inv-cancel", 3000)).toEqual({ ok: true });
    expect(calls.some((u) => u.includes("/refund?") || u.includes("/cancel"))).toBe(false);
  });

  it("№7: receiptPdf ұзарту (seller бар және ескі seller жоқ) және қайтару чектерін 500-сіз %PDF- қылып жасайды", async () => {
    const extOld = await receiptPdf({
      no: "MD-100010",
      total: 1000,
      status: "Төленді",
      title: "Мерзімі ұзартылды",
      dateLocal: "25.12.2026, 12:00",
      kind: "extend",
      item: { title: "Донер пакеті", days: 14 },
      newUntil: "08.01.2027, 12:00",
      verifyUrl: "https://medeo.test/r/MD-100010",
    });
    expect(extOld.subarray(0, 5).toString("utf8")).toBe("%PDF-");

    const extNew = await receiptPdf({
      no: "MD-100011",
      total: 0,
      status: "Тегін",
      title: "Мерзімі ұзартылды",
      dateLocal: "25.12.2026, 12:00",
      kind: "extend",
      seller: { name: "Dämdi Doner", address: "Абай 10", bin: null },
      item: { title: "Донер пакеті", days: 7 },
      newUntil: "01.01.2027, 12:00",
      verifyUrl: "https://medeo.test/r/MD-100011",
    });
    expect(extNew.subarray(0, 5).toString("utf8")).toBe("%PDF-");

    const refPdf = await receiptPdf({
      no: "MD-100012",
      total: -6000,
      status: "Қайтарылды",
      title: "Ақша қайтарылды",
      dateLocal: "25.12.2026, 12:00",
      kind: "refund",
      seller: { name: "Dämdi Doner", address: "Абай 10", bin: null },
      item: { title: "Донер пакеті", units: 4, unitName: "донер" },
      refund: { cash: 5000, bonus: 1000, carriedBack: 0 },
      note: "5 000 ₸ төлем тәсіліңізге 1–3 жұмыс күнінде түседі",
      verifyUrl: "https://medeo.test/r/MD-100012",
    });
    expect(refPdf.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(refPdf.length).toBeGreaterThan(1000);
  });
});

d("A-кезең (47-құжат) интеграциялық регрессиялық тестілері", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", PAYMENTS_MODE: "test", ADMIN_IDS: String(ADMIN_TG) });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let seq = 0;
  let adminToken = "";
  const PIN = "482916";
  const key = () => `pa-${Date.now()}-${seq++}`;
  const h = (id = 4001) => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "PA", username: `pa_${id}` }) }, TOKEN),
    "Content-Type": "application/json",
  });
  const admH = () => ({ ...h(ADMIN_TG), "X-Admin-Token": adminToken });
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
    await get("/v1/me", h(ADMIN_TG));
    const pinRes = await post("/v1/admin/pin", { pin: PIN, setup: true }, h(ADMIN_TG));
    adminToken = (await pinRes.json()).token;
  });

  afterAll(async () => { await dbh?.pool.end(); });

  it("№1: бұрынғы pending төлем банкте paid болып шықса 2-ші төлем жасалмай repeated қайтады; extend төлемі superseded болмайды", async () => {
    const tgId = 4101;
    await get("/v1/me", h(tgId));
    const uid = await uidOf(tgId);
    const [{ id: offerId }] = await q("select id from app.offers where slug='doner'");
    const extPack = randomUUID();
    const extPay = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, valid_until, status, source) values ($1,$2,$3,4,4,6000,now()+interval '30 days','active','purchase')", [extPack, uid, offerId]);
    await q("insert into app.payments (id, user_id, pack_id, provider, method, amount, status, idempotency_key, meta) values ($1,$2,$3,'test','card',1000,'pending',$4,$5::jsonb)",
      [extPay, uid, extPack, key(), JSON.stringify({ kind: "extend", days: 14, price: 1000 })]);

    const oldPack = randomUUID();
    const oldPay = randomUUID();
    const oldExtId = "old-paid-" + Date.now();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, valid_until, status, source) values ($1,$2,$3,4,4,6000,now()+interval '30 days','pending_payment','purchase')", [oldPack, uid, offerId]);
    await q("insert into app.payments (id, user_id, pack_id, provider, method, amount, status, external_id, idempotency_key, meta) values ($1,$2,$3,'test','card',6000,'pending',$4,$5,$6::jsonb)",
      [oldPay, uid, oldPack, oldExtId, key(), JSON.stringify({ kind: "purchase", units: 4, price: 6000, count: 1, methodLabel: "Visa", body: { offerSlug: "doner", units: 4, method: "card", idempotencyKey: "k-old" } })]);

    const p = providerByName(cfg, "test")!;
    const origCheck = p.check;
    p.check = async (id) => (id === oldExtId ? { externalId: id, status: "paid", amount: 6000 } : origCheck ? origCheck(id) : null);
    try {
      const r = await startPurchase(dbh.db, cfg, { id: uid, telegramId: tgId, username: null },
        { offerSlug: "doner", units: 4, method: "card", idempotencyKey: key() }, {});
      expect(r.type).toBe("repeated");
      if (r.type === "repeated") {
        expect(r.pay.id).toBe(oldPay);
        expect(r.pay.status).toBe("paid");
      }
    } finally { p.check = origCheck; }

    // Жаңа 2-ші purchase төлемі жасалмаған және extend төлемі superseded болмаған
    const [{ pn }] = await q("select count(*)::int pn from app.payments where user_id=$1 and coalesce(meta->>'kind','purchase')='purchase'", [uid]);
    expect(pn).toBe(1);
    expect((await q("select status from app.payments where id=$1", [extPay]))[0].status).toBe("pending");
  });

  it("№3: external_id=null failed төлемде ev.externalId сақталып автоқайтару шақырылады; pending вебхук refund_failed/refunded өңделеді", async () => {
    const tgId = 4102;
    await get("/v1/me", h(tgId));
    const uid = await uidOf(tgId);
    const payId = randomUUID();
    await q("insert into app.payments (id, user_id, provider, method, amount, status, external_id, idempotency_key) values ($1,$2,'test','card',5000,'failed',null,$3)", [payId, uid, key()]);
    const [row] = await dbh.db.select().from(payments).where(eq(payments.id, payId));
    const refundSpy = vi.fn(async () => ({ ok: false as const, pending: true as const, reason: "refund_pending" }));
    const fake = { ...providerByName(cfg, "test")!, refund: refundSpy };
    await applyEvent(dbh.db, cfg, fake, row, { externalId: "xp-late-1", status: "paid", amount: 5000 });
    expect(refundSpy).toHaveBeenCalledWith("xp-late-1", 5000, `auto_${payId}_5000`);
    const [after1] = await q("select external_id, refund_status, refund_failure, refunded from app.payments where id=$1", [payId]);
    expect(after1).toEqual({ external_id: "xp-late-1", refund_status: "pending", refund_failure: null, refunded: 0 });

    // payment.refund_failed вебхугы refund_status = 'pending' жолын 'failed' қылады
    const xpCfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", PAYMENTS_MODE: "test", XPAY_API_KEY: "xapi_test_" + "a".repeat(24), XPAY_WEBHOOK_SECRET: "sec_" + "b".repeat(24) });
    const xpApp = createApp(xpCfg, dbh.db);
    const xpPayId = randomUUID();
    await q("insert into app.payments (id, user_id, provider, method, amount, status, external_id, refund_status, idempotency_key, meta) values ($1,$2,'xpayment','kaspi',4500,'failed','xp-wh-1','pending',$3,$4::jsonb)",
      [xpPayId, uid, key(), JSON.stringify({ autoRefunded: false, autoRefundPending: true, lastRefund: 4500 })]);
    const xp = xpaymentProvider({ apiKey: "xapi_test_" + "a".repeat(24), device: "test", webhookSecrets: ["sec_" + "b".repeat(24)] });
    void xp;
    const { createHmac } = await import("node:crypto");
    const whFail = JSON.stringify({ event: "payment.refund_failed", payment_id: "xp-wh-1", environment: "sandbox" });
    const sigFail = createHmac("sha256", "sec_" + "b".repeat(24)).update(whFail).digest("hex");
    const rFail = await xpApp.request("/payments/webhook/xpayment", { method: "POST", body: whFail, headers: { "x-xpayment-signature": sigFail } });
    expect(rFail.status).toBe(200);
    expect((await q("select refund_status, refund_failure from app.payments where id=$1", [xpPayId]))[0]).toEqual({ refund_status: "failed", refund_failure: "declined" });

    // payment.refunded вебхугы refund_status='done', refunded=4500, autoRefunded=true қылады
    const whOk = JSON.stringify({ event: "payment.refunded", payment_id: "xp-wh-1", environment: "sandbox" });
    const sigOk = createHmac("sha256", "sec_" + "b".repeat(24)).update(whOk).digest("hex");
    const rOk = await xpApp.request("/payments/webhook/xpayment", { method: "POST", body: whOk, headers: { "x-xpayment-signature": sigOk } });
    expect(rOk.status).toBe(200);
    const [afterOk] = await q("select refund_status, refunded, meta->>'autoRefunded' as ar from app.payments where id=$1", [xpPayId]);
    expect(afterOk).toEqual({ refund_status: "done", refunded: 4500, ar: "true" });
  });

  it("№4: withAdvisoryLock параллель шақыруда екіншісін бұғаттайды және unlock жасайды; expireStalePayments/autoRenewTick өтеді", async () => {
    let release!: () => void;
    const gate = new Promise<void>((res) => { release = res; });
    const first = withAdvisoryLock(dbh.db, "test-phaseA-lock", async () => { await gate; return "one"; });
    await new Promise((r) => setTimeout(r, 40));
    const second = await withAdvisoryLock(dbh.db, "test-phaseA-lock", async () => "two");
    expect(second).toEqual({ acquired: false });
    release();
    expect(await first).toEqual({ acquired: true, value: "one" });
    const third = await withAdvisoryLock(dbh.db, "test-phaseA-lock", async () => "three");
    expect(third).toEqual({ acquired: true, value: "three" });
    expect(await expireStalePayments(dbh.db, cfg)).toMatchObject({ expired: expect.any(Number), paid: expect.any(Number) });
    expect(await autoRenewTick(dbh.db, cfg)).toBe(0);
  });

  it("№5 & №9: units_delta === -4; >15 мин pending қайтаруға retry және rollback істейді (15 мин толмаса 409)", async () => {
    const tgId = 4103;
    const bought = await (await post("/v1/purchases", { offerSlug: "doner", units: 4, method: "card", idempotencyKey: key() }, h(tgId))).json();
    expect(bought.status).toBe("paid");
    const refRes = await post(`/v1/packs/${bought.pack.id}/refund`, {}, h(tgId));
    expect(refRes.status).toBe(200);
    const [ev] = await q("select units_delta::int as d from app.pack_events where pack_id=$1 and type='refund'", [bought.pack.id]);
    expect(ev.d).toBe(-4);

    // >15 мин pending refund (pendingRefund метасымен) — 15 мин толмағанда 409
    const freshPack = (await (await post("/v1/purchases", { offerSlug: "doner", units: 4, method: "card", idempotencyKey: key() }, h(tgId))).json());
    await q("update app.packs set status='refunding' where id=$1", [freshPack.pack.id]);
    const prMeta = { pendingRefund: { packId: freshPack.pack.id, userId: await uidOf(tgId), prevStatus: "active", giftId: null, cash: 6000, bonus: 0, pricePaid: 6000, unitsTotal: 4, venueId: (await q("select venue_id from app.offers where slug='doner'"))[0].venue_id, title: "Донер", unitName: "донер", venueName: "Dämdi", address: null }, lastRefund: 6000, refundAt: new Date().toISOString() };
    await q("update app.payments set refund_status='pending', meta=coalesce(meta,'{}'::jsonb) || $2::jsonb where id=$1", [freshPack.paymentId, JSON.stringify(prMeta)]);
    expect((await post(`/v1/admin/payments/${freshPack.paymentId}/refund-retry`, { pin: PIN }, admH())).status).toBe(409);
    expect((await post(`/v1/admin/payments/${freshPack.paymentId}/refund-rollback`, { pin: PIN }, admH())).status).toBe(409);

    // 20 минут бұрынғы pending → тізімде hasPendingPack: true, rollback пакетті active етеді
    await q("update app.payments set meta = jsonb_set(meta, '{refundAt}', to_jsonb((now() - interval '20 minutes')::text)) where id=$1", [freshPack.paymentId]);
    const list = await (await get("/v1/admin/refunds/failed", admH())).json();
    const row = list.refunds.find((x: { id: string }) => x.id === freshPack.paymentId);
    expect(row).toMatchObject({ status: "pending", hasPendingPack: true });
    const rb = await post(`/v1/admin/payments/${freshPack.paymentId}/refund-rollback`, { pin: PIN }, admH());
    expect(rb.status).toBe(200);
    expect((await q("select status from app.packs where id=$1", [freshPack.pack.id]))[0].status).toBe("active");

    // 20 минут бұрынғы pending → refund-retry 200 ok
    const stalePack = (await (await post("/v1/purchases", { offerSlug: "doner", units: 4, method: "card", idempotencyKey: key() }, h(tgId))).json());
    await q("update app.packs set status='refunding' where id=$1", [stalePack.pack.id]);
    const prMeta2 = { ...prMeta, pendingRefund: { ...prMeta.pendingRefund, packId: stalePack.pack.id }, refundAt: new Date(Date.now() - 20 * 60_000).toISOString() };
    await q("update app.payments set refund_status='pending', meta=coalesce(meta,'{}'::jsonb) || $2::jsonb where id=$1", [stalePack.paymentId, JSON.stringify(prMeta2)]);
    const ret = await post(`/v1/admin/payments/${stalePack.paymentId}/refund-retry`, { pin: PIN }, admH());
    expect(ret.status).toBe(200);
    expect((await ret.json()).refundStatus).toBe("done");
    expect((await q("select status from app.packs where id=$1", [stalePack.pack.id]))[0].status).toBe("refunded");
  });
});
