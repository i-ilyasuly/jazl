// 3-кезең (46-құжат): 3-топтың 7 қатесіне (#17–#23) арналған регрессиялық тестілер
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { createApp } from "../../src/app.js";
import { signInitData } from "../../src/auth/telegram.js";
import { autoRenewTick } from "../../src/services/autoRenew.js";
import { creditBreakage } from "../../src/services/bonus.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { venueOutstanding } from "../../src/services/limits.js";
import { halykProvider } from "../../src/payments/halyk.js";
import { testProvider } from "../../src/payments/test.js";
import { xpaymentProvider } from "../../src/payments/xpayment.js";
import { applyEvent, expireStalePayments } from "../../src/routes/payments.js";
import { finalizeRefund } from "../../src/services/refund.js";
import { payments } from "../../src/db/schema.js";
import { eq } from "drizzle-orm";
import { featuresOn } from "../on.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;

describe("3-кезең · төлем провайдерлері (#18, #23)", () => {
  it("#18/#23: Halyk сақталған карта secret_hash + қол қойылған postLink жібереді; AUTH/CHARGE кідірсе declined емес pending қайтарады", async () => {
    const calls: { url: string; body?: string }[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const u = String(input);
      calls.push({ url: u, body: init?.body ? String(init.body) : undefined });
      if (u.includes("/oauth2/token")) {
        return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600, scope: "payment", token_type: "Bearer" }), { status: 200 });
      }
      if (u.includes("/payments/cards/auth")) {
        return new Response(JSON.stringify({ status: "AUTH" }), { status: 200 });
      }
      if (u.includes("/check-status/payment/transaction/")) {
        return new Response(JSON.stringify({ resultCode: "102" }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    };
    const p = halykProvider({
      env: "test", clientId: "cid", clientSecret: "csec", terminalId: "term",
      publicUrl: "https://api.medeo.test", hashKey: "hash-key-3", fetch: mockFetch, sleep: async () => {},
    });
    const res = await p.charge({
      paymentId: "pay-h1", orderNo: 1001, amount: 5000, description: "Medeo pack",
      user: { id: "u1", telegramId: 123 }, card: { token: "card-tok-1" }, returnUrl: "https://app.medeo.test/pay",
    });
    expect(res).toMatchObject({ status: "action_required", confirmUrl: null, pending: true });
    const oauthCall = calls.find((c) => c.url.includes("/oauth2/token"));
    expect(oauthCall?.body).toContain("secret_hash=");
    const authCall = calls.find((c) => c.url.includes("/payments/cards/auth"));
    const authBody = JSON.parse(authCall?.body ?? "{}");
    expect(authBody.postLink).toMatch(/^https:\/\/api\.medeo\.test\/payments\/webhook\/halyk\?inv=\d+&h=[a-f0-9]{32}$/);
    expect(calls.filter((c) => c.url.includes("/check-status/"))).toHaveLength(3);
  });

  it("#18/#23: XPayment refund X-Idempotency-Key жібереді және 5xx қатесін жұтпай лақтырады", async () => {
    let seenIdem: string | null = null;
    const p = xpaymentProvider({
      apiKey: "xapi_test_123", device: "test", webhookSecrets: ["s"],
      fetch: async (_input, init) => {
        seenIdem = new Headers(init?.headers).get("X-Idempotency-Key");
        return new Response(JSON.stringify({ error: "DOWN" }), { status: 503 });
      },
      sleep: async () => {},
    });
    await expect(p.refund!("xp-99", 4000)).rejects.toThrow("xpayment_503");
    expect(seenIdem).toBe("ref_xp-99_4000");
  });
});

d("3-кезең (46-құжат) интеграциялық регрессиялық тестілері", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", PAYMENTS_MODE: "test" });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let seq = 0;
  const key = () => `p3-${Date.now()}-${seq++}`;
  const h = (id = 3001) => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "P3", username: `p3_${id}` }) }, TOKEN),
    "Content-Type": "application/json",
  });
  const q = (text: string, p: unknown[] = []) => dbh.pool.query(text, p).then((r) => r.rows);
  const post = (path: string, body: unknown, id = 3001) => app.request(path, { method: "POST", headers: h(id), body: JSON.stringify(body) });
  const get = (path: string, id = 3001) => app.request(path, { headers: h(id) });
  const buy = async (extra: Record<string, unknown> = {}, id = 3001, offerSlug = "doner") => {
    const res = await post("/v1/purchases", { offerSlug, units: 4, method: "card", idempotencyKey: key(), ...extra }, id);
    return { status: res.status, body: await res.json() };
  };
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

  it("#20: expectedPrice өскен бағадан төмен болса 409 price_changed", async () => {
    const r = await buy({ expectedPrice: 100 }, 3010);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ ok: false, error: "price_changed" });
  });

  it("#20: бірдей idempotencyKey-мен параллель 2 сұраныс → 1 ғана төлем/пакет", async () => {
    const idem = `par-${Date.now()}`;
    const [a, b] = await Promise.all([
      post("/v1/purchases", { offerSlug: "doner", units: 4, method: "card", idempotencyKey: idem }, 3011),
      post("/v1/purchases", { offerSlug: "doner", units: 4, method: "card", idempotencyKey: idem }, 3011),
    ]);
    expect([200, 202]).toContain(a.status);
    expect([200, 202]).toContain(b.status);
    const ja = await a.json();
    const jb = await b.json();
    expect(ja.paymentId).toBe(jb.paymentId);
    const uid = await uidOf(3011);
    const [{ n }] = await q("select count(*)::int n from app.payments where user_id=$1 and idempotency_key=$2", [uid, idem]);
    const [{ pn }] = await q("select count(*)::int pn from app.packs where user_id=$1", [uid]);
    expect(n).toBe(1);
    expect(pn).toBe(1);
  });

  it("#20: POST /v1/payments/:id/cancel төленбеген төлемді cancelled қылып бонусты қайтарады, төленгенді paid қайтарады", async () => {
    await buy({}, 3012);
    const uid = await uidOf(3012);
    await q("insert into app.bonuses (user_id, kind, amount, \"left\", units, expires_at) values ($1, 'manual', 1000, 1000, 0, now() + interval '1 month')", [uid]);
    // Төленбеген pending төлем + бонус ұстап тұру
    const payId = randomUUID();
    const packId = randomUUID();
    const [{ offer_id }] = await q("select id as offer_id from app.offers where slug='doner'");
    const [bon] = await q("select id from app.bonuses where user_id=$1 and kind='manual' limit 1", [uid]);
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, valid_until, status, source) values ($1,$2,$3,4,4,6000,now()+interval '30 days','pending_payment','purchase')", [packId, uid, offer_id]);
    await q("update app.bonuses set \"left\" = 0 where id=$1", [bon.id]);
    await q("insert into app.payments (id, user_id, pack_id, provider, method, amount, status, idempotency_key, meta) values ($1,$2,$3,'test','card',5000,'pending',$4,$5::jsonb)",
      [payId, uid, packId, key(), JSON.stringify({ bonus: { used: 1000, from: [{ id: bon.id, n: 1000 }] } })]);

    const c = await post(`/v1/payments/${payId}/cancel`, {}, 3012);
    expect(c.status).toBe(200);
    expect(await c.json()).toMatchObject({ ok: true, cancelled: true });
    expect((await q("select status, failure from app.payments where id=$1", [payId]))[0]).toEqual({ status: "failed", failure: "cancelled" });
    expect((await q("select \"left\" from app.bonuses where id=$1", [bon.id]))[0].left).toBe(1000);

    // Төленген төлемді cancel қылса — paid күйінде қалады
    const paid = await buy({}, 3012);
    const c2 = await post(`/v1/payments/${paid.body.paymentId}/cancel`, {}, 3012);
    expect(c2.status).toBe(200);
    expect(await c2.json()).toMatchObject({ ok: true, status: "paid" });
  });

  it("#18/#20: expireStalePayments ескірген created төлемді expired қылып бонусты қайтарады", async () => {
    await buy({}, 3013);
    const uid = await uidOf(3013);
    const [bon] = await q("insert into app.bonuses (user_id, kind, amount, \"left\", units, expires_at) values ($1, 'manual', 500, 0, 0, now() + interval '1 month') returning id", [uid]);
    const payId = randomUUID();
    await q("insert into app.payments (id, user_id, provider, method, amount, status, idempotency_key, meta, created_at) values ($1,$2,'test','card',5500,'created',$3,$4::jsonb, now() - interval '10 minutes')",
      [payId, uid, key(), JSON.stringify({ bonus: { used: 500, from: [{ id: bon.id, n: 500 }] } })]);
    const out = await expireStalePayments(dbh.db, cfg);
    expect(out.expired).toBeGreaterThanOrEqual(1);
    expect((await q("select status, failure from app.payments where id=$1", [payId]))[0]).toEqual({ status: "failed", failure: "expired" });
    expect((await q("select \"left\" from app.bonuses where id=$1", [bon.id]))[0].left).toBe(500);
  });

  it("#20/#23: applyEvent paid → кеш келген failed үстінен жазбайды; paidAfterFail бір рет қана автоқайтарады", async () => {
    const r = await buy({}, 3014);
    const [payRow] = await dbh.db.select().from(payments).where(eq(payments.id, r.body.paymentId));
    await applyEvent(dbh.db, cfg, testProvider(), payRow, { externalId: payRow.externalId ?? "ext", status: "failed", reason: "declined" });
    expect((await q("select status from app.payments where id=$1", [payRow.id]))[0].status).toBe("paid");

    // paidAfterFail: автоқайтару сәтсіз болса refund_status = 'failed', қайта шақырса екінші рет refund шақырылмайды
    const uid = await uidOf(3014);
    const latePayId = randomUUID();
    await q("insert into app.payments (id, user_id, provider, method, amount, status, external_id, idempotency_key) values ($1,$2,'test','card',4000,'failed','late-ext-1',$3)",
      [latePayId, uid, key()]);
    const [lateRow] = await dbh.db.select().from(payments).where(eq(payments.id, latePayId));
    const refundSpy = vi.fn(async () => ({ ok: false as const, reason: "declined" }));
    const fakeProv = { ...testProvider(), refund: refundSpy };
    await applyEvent(dbh.db, cfg, fakeProv, lateRow, { externalId: "late-ext-1", status: "paid", amount: 4000 });
    await applyEvent(dbh.db, cfg, fakeProv, lateRow, { externalId: "late-ext-1", status: "paid", amount: 4000 });
    expect(refundSpy).toHaveBeenCalledTimes(1);
    expect((await q("select refund_status, refund_failure from app.payments where id=$1", [latePayId]))[0]).toEqual({ refund_status: "failed", refund_failure: "declined" });
  });

  it("#21: auto-renew карта/баға/жабық ұсыныс, өлі pending_payment breakage/venueCap-қа кедергі болмайды", async () => {
    const r = await buy({}, 3015);
    const uid = await uidOf(3015);
    const [card] = await q("insert into app.payment_cards (user_id, provider, token, brand, last4, exp_month, exp_year) values ($1,'test','tok-1','Visa','4417',12,2029) returning id", [uid]);
    const on = await post(`/v1/packs/${r.body.pack.id}/auto-renew`, { on: true, cardId: card.id }, 3015);
    expect(on.status).toBe(200);
    const list = await (await get("/v1/packs", 3015)).json();
    const dto = list.packs.find((x: { id: string }) => x.id === r.body.pack.id);
    expect(dto.autoRenewCard).toEqual({ id: card.id, brand: "Visa", last4: "4417" });
    expect(dto.autoRenewPrice).toBe(6000);
    expect(dto.carriedIn).toBe(0);

    // Жабылған ұсыныста қосу — 409 offer_unavailable, ал өшіру — 200
    const [{ offer_id, venue_id }] = await q("select o.id as offer_id, o.venue_id from app.offers o where o.slug='doner'");
    await q("update app.offers set status='ended' where id=$1", [offer_id]);
    const offRes = await post(`/v1/packs/${r.body.pack.id}/auto-renew`, { on: false }, 3015);
    expect(offRes.status).toBe(200);
    const onClosed = await post(`/v1/packs/${r.body.pack.id}/auto-renew`, { on: true, cardId: card.id }, 3015);
    expect(onClosed.status).toBe(409);
    expect(await onClosed.json()).toMatchObject({ ok: false, error: "offer_unavailable" });
    await q("update app.offers set status='active' where id=$1", [offer_id]);

    // Өлі pending_payment (төлемі failed) breakage-ді бұғаттамайды және venueOutstanding-ке кірмейді
    const deadPack = randomUUID();
    const deadPay = randomUUID();
    const expPack = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, valid_until, status, source, bonus_scope) values ($1,$2,$3,4,4,6000,now()+interval '30 days','pending_payment','purchase','venue')", [deadPack, uid, offer_id]);
    await q("insert into app.payments (id, user_id, pack_id, provider, method, amount, status, idempotency_key) values ($1,$2,$3,'test','card',6000,'failed',$4)", [deadPay, uid, deadPack, key()]);
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, valid_until, status, source, bonus_scope) values ($1,$2,$3,4,2,6000,now()-interval '10 days','active','purchase','venue')", [expPack, uid, offer_id]);
    const beforeOut = await venueOutstanding(dbh.db, venue_id);
    await q("delete from app.payments where id=$1", [deadPay]);
    const deadPay2 = randomUUID();
    await q("insert into app.payments (id, user_id, pack_id, provider, method, amount, status, idempotency_key) values ($1,$2,$3,'test','card',6000,'pending',$4)", [deadPay2, uid, deadPack, key()]);
    const withPendingOut = await venueOutstanding(dbh.db, venue_id);
    expect(withPendingOut).toBeGreaterThan(beforeOut);
    await q("update app.payments set status='failed' where id=$1", [deadPay2]);
    await creditBreakage(dbh.db);
    const bonuses = await q("select amount from app.bonuses where pack_id=$1", [expPack]);
    expect(bonuses).toHaveLength(1);

    // autoRenewTick: in-flight renew төлемі болса екінші төлем ашпайды
    const duePack = (await buy({}, 3016)).body.pack.id;
    const uid16 = await uidOf(3016);
    const [card16] = await q("insert into app.payment_cards (user_id, provider, token, brand, last4, exp_month, exp_year) values ($1,'test','tok-16','Visa','9999',12,2029) returning id", [uid16]);
    await q("update app.packs set units_left=0, status='used', auto_renew=true, auto_renew_card=$2, auto_renew_at=now() where id=$1", [duePack, card16.id]);
    await q("insert into app.payments (user_id, provider, method, amount, status, idempotency_key, meta) values ($1,'test','card',6000,'pending',$2,$3::jsonb)",
      [uid16, `renew_${duePack}_in_flight`, JSON.stringify({ renewOf: duePack })]);
    expect(await autoRenewTick(dbh.db, cfg)).toBe(0);
  });

  it("#22a (A нұсқасы), #22b, #22c: қайтаруда renewed_to тазаланып 3 күн көшіру терезесі ашылады, active_orders және off_peak_mismatch қорғанысы", async () => {
    // #22a: мерзімі өткен ескі пакет → жаңа пакетке көшіру → жаңасын қайтару
    const oldP = (await buy({}, 3020)).body.pack.id;
    await q("update app.packs set units_left=2, valid_until=now()-interval '1 day' where id=$1", [oldP]);
    const rebuy = await buy({ fromPackId: oldP }, 3020);
    expect(rebuy.status).toBe(200);
    expect(rebuy.body.carried).toBe(2);
    const ref = await post(`/v1/packs/${rebuy.body.pack.id}/refund`, {}, 3020);
    expect(ref.status).toBe(200);
    const [afterOld] = await q("select units_left, status, renewed_to, extract(epoch from (now() - valid_until))::float as age_sec from app.packs where id=$1", [oldP]);
    expect(afterOld.units_left).toBe(2);
    expect(afterOld.renewed_to).toBeNull();
    expect(afterOld.age_sec).toBeGreaterThanOrEqual(0); // тегін қолдануға болмайды (valid_until <= now)
    expect(afterOld.age_sec).toBeLessThan(60); // жаңа 3 күндік көшіру терезесі ашылды

    // #22b: белсенді тапсырысы бар пакеттен көшіру — 409 active_orders
    const ordPack = (await buy({}, 3021)).body.pack.id;
    const uid21 = await uidOf(3021);
    const [{ branch_id }] = await q("select b.id as branch_id from app.branches b join app.offers o on o.venue_id=b.venue_id where o.slug='doner' limit 1");
    await q("insert into app.orders (user_id, pack_id, branch_id, type, status, code) values ($1,$2,$3,'now','sent','1111')", [uid21, ordPack, branch_id]);
    const blocked = await buy({ fromPackId: ordPack }, 3021);
    expect(blocked.status).toBe(409);
    expect(blocked.body).toMatchObject({ ok: false, error: "active_orders" });

    // #22c: offPeak пакет пен кәдімгі пакет бір-біріне көшпейді
    const offPack = (await buy({}, 3022)).body.pack.id;
    await q("update app.packs set units_left=1, off_peak=$2::jsonb where id=$1", [offPack, JSON.stringify({ days: [1], from: "10:00", to: "12:00", pct: 10 })]);
    const mis = await buy({ fromPackId: offPack }, 3022);
    expect(mis.status).toBe(409);
    expect(mis.body).toMatchObject({ ok: false, error: "off_peak_mismatch" });
  });

  it("#23 (A нұсқасы): Halyk < 10 ₸ refund_min_amount, async refunding + finalizeRefund, сыйлықтан кейін pack: null", async () => {
    // < 10 ₸ Halyk қайтаруы
    const small = (await buy({}, 3030)).body;
    await q("update app.payments set provider='halyk', amount=5 where id=$1", [small.paymentId]);
    const minRes = await post(`/v1/packs/${small.pack.id}/refund`, {}, 3030);
    expect(minRes.status).toBe(409);
    expect(await minRes.json()).toMatchObject({ ok: false, error: "refund_min_amount" });

    // Async pending → refunding → пайдалануға болмайды → finalizeRefund → refunded + purchases status
    const asyncBuy = (await buy({}, 3031)).body;
    await q("update app.packs set status='refunding' where id=$1", [asyncBuy.pack.id]);
    const [pkInfo] = await q(
      `select p.user_id, p.price_paid, p.units_total, o.venue_id, o.title, o.unit_name, v.name as venue_name
       from app.packs p join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id where p.id = $1`,
      [asyncBuy.pack.id],
    );
    await q("update app.payments set refund_status='pending', meta = coalesce(meta,'{}'::jsonb) || $2::jsonb where id=$1",
      [asyncBuy.paymentId, JSON.stringify({ pendingRefund: { packId: asyncBuy.pack.id, userId: pkInfo.user_id, prevStatus: "active", giftId: null, cash: 6000, bonus: 0, pricePaid: Number(pkInfo.price_paid), unitsTotal: Number(pkInfo.units_total), venueId: pkInfo.venue_id, title: pkInfo.title, unitName: pkInfo.unit_name, venueName: pkInfo.venue_name, address: null } })]);
    const myPurch = await (await get("/v1/me/purchases", 3031)).json();
    expect(myPurch.items.find((x: { packId: string }) => x.packId === asyncBuy.pack.id)?.status).toBe("refunding");
    expect(await finalizeRefund(dbh.db, cfg, asyncBuy.paymentId)).toMatchObject({ cash: 6000, refunded: 6000 });
    expect((await q("select status from app.packs where id=$1", [asyncBuy.pack.id]))[0].status).toBe("refunded");
    expect((await q("select status, refund_status from app.payments where id=$1", [asyncBuy.paymentId]))[0]).toEqual({ status: "refunded", refund_status: "done" });

    // Сыйлықты басқа адам қабылдаған соң беруші GET /v1/payments/:id шақырса HTTP 500 бермейді, pack: null қайтарады
    const g = await buy({ gift: { anonymous: false } }, 3032);
    expect(g.status).toBe(200);
    const acc = await post(`/v1/gifts/${g.body.gift.code}/accept`, {}, 3033);
    expect(acc.status).toBe(200);
    const pRes = await get(`/v1/payments/${g.body.paymentId}`, 3032);
    expect(pRes.status).toBe(200);
    const pBody = await pRes.json();
    expect(pBody.status).toBe("paid");
    expect(pBody.pack).toBeNull();
  });
});
