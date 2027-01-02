// 48-құжат, Санат 1 (AUD-001–AUD-006, AUD-Q01) регрессиялық тесттері
import { createHmac, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { signInitData } from "../../src/auth/telegram.js";
import { autoRenewTick } from "../../src/services/autoRenew.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { syncFiscalQueue } from "../../src/fiscal/index.js";
import { xpaymentProvider } from "../../src/payments/xpayment.js";
import type { Notifier } from "../../src/notify/index.js";
import { receiptPdf } from "../../src/receipt/pdf.js";
import { finalizeRefund, pushRefundDetailed, refundPack } from "../../src/services/refund.js";
import { applyEvent } from "../../src/routes/payments.js";
import { setFeature } from "../../src/core/settings.js";
import { signKey } from "../../src/core/secret.js";
import { balances } from "../../src/services/venueMoney.js";

const DB_URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const ADMIN_TG = 991001;
const CLIENT_TG = 991002;
const d = DB_URL ? describe : describe.skip;

const halykSig = (hashKey: string, inv: string) =>
  createHmac("sha256", hashKey).update("halyk:" + inv).digest("hex").slice(0, 32);

describe("AUD-004 · xPayment refund X-Idempotency-Key", () => {
  it("бірдей refundKey қайталанса бірдей кілт жібереді, әр пакетте бөлек", async () => {
    const seen: string[] = [];
    const fakeFetch = (async (u: string | URL, init: RequestInit = {}) => {
      const path = new globalThis.URL(String(u)).pathname;
      if (path.endsWith("/refund")) {
        seen.push((init.headers as Record<string, string>)["X-Idempotency-Key"]);
        return new Response(JSON.stringify({ refund_id: "r1", status: "COMPLETED" }), { status: 202 });
      }
      if (path.endsWith("/refunds/r1")) {
        return new Response(JSON.stringify({ refund_id: "r1", status: "COMPLETED" }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    }) as typeof fetch;

    const p = xpaymentProvider({
      apiKey: "xapi_test_" + "b".repeat(32),
      device: "test",
      webhookSecrets: [],
      fetch: fakeFetch,
      sleep: async () => {},
    });
    await p.refund!("xp-1", 3000, "pack_1");
    await p.refund!("xp-1", 3000, "pack_1");
    await p.refund!("xp-1", 3000, "pack_2");
    expect(seen).toEqual(["ref_pack_1", "ref_pack_1", "ref_pack_2"]);
  });
});

describe("AUD-003 · PDF чек payment.ref = null болса құламайды", () => {
  it("receiptPdf null ref-пен «—» салып PDF қайтарады", async () => {
    const buf = await receiptPdf({
      no: "MD-9001",
      total: 6000,
      status: "Төленді",
      title: "Пакет сатып алынды",
      dateLocal: "2026-12-26 10:00",
      seller: { name: "Medeo Test", address: "Абай 1", bin: null },
      item: { title: "Донер", units: 4, unitName: "донер", pricePerUnit: 1500 },
      payment: { label: "Kaspi Pay", ref: null, mode: "live" },
      pack: { validFrom: "2026-12-26", validUntil: "2027-01-25", validDays: 30, howToUse: "QR" },
      verifyUrl: "https://medeo.app/r/MD-9001",
    });
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
  });
});

d("AUD-001–AUD-006 & AUD-Q01 интеграциялық регрессия тесттері", () => {
  const cfg = loadConfig({
    DATABASE_URL: DB_URL,
    BOT_TOKEN: TOKEN,
    DB_SSL: "disable",
    NODE_ENV: "test",
    PAYMENTS_MODE: "test",
    ADMIN_IDS: String(ADMIN_TG),
    HALYK_ENV: "prod",
    HALYK_CLIENT_ID: "cid",
    HALYK_CLIENT_SECRET: "sec",
    HALYK_TERMINAL_ID: "term",
    PUBLIC_URL: "https://api.example.com",
    FISCAL: "rekassa",
    REKASSA_URL: "https://app-test.rekassa.kz",
    REKASSA_API_KEY: "rk-test-key",
    REKASSA_NUMBER: "rk-num",
    REKASSA_PASSWORD: "rk-pass",
  });

  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let adminToken = "";
  let clientId = "";
  let cardId = "";
  const PIN = "739154";
  const realFetch = globalThis.fetch;
  const bank: {
    auth502: boolean;
    tx: Record<string, { status: string; amount: number }>;
  } = { auth502: false, tx: {} };

  const h = (id = CLIENT_TG, extra: Record<string, string> = {}) => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "А" }) }, TOKEN),
    "Content-Type": "application/json",
    ...extra,
  });
  const q = (sqlText: string, params: unknown[] = []) => dbh.pool.query(sqlText, params).then((r) => r.rows);
  let seq = 0;
  const key = () => "aud1-" + Date.now() + "-" + seq++;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: DB_URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(DB_URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    app = createApp(cfg, dbh.db);

    await app.request("/v1/me", { headers: h(ADMIN_TG) });
    const pinRes = await app.request("/v1/admin/pin", { method: "POST", headers: h(ADMIN_TG), body: JSON.stringify({ pin: PIN, setup: true }) });
    adminToken = (await pinRes.json()).token;
    await app.request("/v1/me", { headers: h(CLIENT_TG) });
    clientId = (await q("select id from app.users where telegram_id = $1", [CLIENT_TG]))[0].id;
    const [card] = await q(
      "insert into app.payment_cards (user_id, provider, token, brand, last4, exp_month, exp_year) values ($1, 'halyk', 'tok-aud1', 'VISA', '4417', 0, 0) returning id",
      [clientId],
    );
    cardId = card.id;

    vi.stubGlobal("fetch", (async (input: string | URL, init?: RequestInit) => {
      const u = String(input);
      if (u.includes("rekassa.kz")) return new Response("{}", { status: 404 });
      if (!u.includes("homebank.kz") && !u.includes("epayment.kz")) return realFetch(input, init);
      const json = (j: unknown, status = 200) => new Response(JSON.stringify(j), { status });
      if (u.includes("/oauth2/token")) return json({ access_token: "TOK", expires_in: 1200 });
      if (u.endsWith("/payments/cards/auth")) {
        if (bank.auth502) return new Response("bad gateway", { status: 502 });
        const b = JSON.parse(String(init?.body));
        bank.tx[String(b.invoiceId)] = { status: "CHARGE", amount: b.amount };
        return json({ status: "CHARGE", code: 0 });
      }
      if (u.includes("/check-status/")) {
        const inv = u.split("/").pop()!;
        const t = bank.tx[inv];
        return json(t ? { resultCode: "100", transaction: { id: "tx-" + inv, invoiceID: inv, amount: t.amount, statusName: t.status } } : { resultCode: "102", transaction: null });
      }
      const op = u.match(/operation\/tx-([^/]+)\/(\w+)/);
      if (op) {
        bank.tx[op[1]].status = op[2] === "charge" ? "CHARGE" : op[2] === "refund" ? "REFUND" : "CANCEL";
        return json({ code: 0 });
      }
      return json({}, 404);
    }) as typeof fetch);
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await dbh?.pool.end();
  });

  it("AUD-001 & AUD-Q01: сақталған Halyk картасында 502 → төлем pending + external_id сақталады, вебхук өтеді", async () => {
    bank.auth502 = true;
    const buy = await app.request("/v1/purchases", {
      method: "POST",
      headers: h(CLIENT_TG),
      body: JSON.stringify({ offerSlug: "doner", method: "card", card: { id: cardId }, idempotencyKey: key() }),
    });
    expect(buy.status).toBe(202);
    const bj = await buy.json();
    const [pRow] = await q("select no, status, external_id from app.payments where id = $1", [bj.paymentId]);
    expect(pRow.status).toBe("pending");
    expect(pRow.external_id).toBe(String(pRow.no));

    // Вебхук келгенде пакет белсенді болады
    bank.tx[String(pRow.no)] = { status: "CHARGE", amount: 6000 };
    const wh = await app.request("/payments/webhook/halyk", {
      method: "POST",
      body: JSON.stringify({ invoiceId: String(pRow.no), secret_hash: halykSig(signKey(cfg), String(pRow.no)) }),
    });
    expect(wh.status).toBe(200);
    expect((await q("select status from app.payments where id = $1", [bj.paymentId]))[0].status).toBe("paid");

    // AUD-001 fallback: external_id NULL болса да Halyk prod вебхугі payments.no арқылы табады
    const [nullPay] = await q(
      "insert into app.payments (user_id, pack_id, provider, method, amount, status, external_id, idempotency_key, meta) values ($1, (select id from app.packs where user_id = $1 limit 1), 'halyk', 'card', 6000, 'pending', null, $2, '{\"kind\":\"purchase\"}'::jsonb) returning id, no",
      [clientId, key()],
    );
    bank.tx[String(nullPay.no)] = { status: "CHARGE", amount: 6000 };
    await q("update app.payments set status = 'failed', failure = 'provider_error' where id = $1", [nullPay.id]);
    const wh2 = await app.request("/payments/webhook/halyk", {
      method: "POST",
      body: JSON.stringify({ invoiceId: String(nullPay.no), secret_hash: halykSig(signKey(cfg), String(nullPay.no)) }),
    });
    expect(wh2.status).toBe(200);
    const [afterNull] = await q("select external_id, meta from app.payments where id = $1", [nullPay.id]);
    expect(afterNull.external_id).toBe(String(nullPay.no));
    expect(afterNull.meta).toMatchObject({ paidAfterFail: true, autoRefunded: true });

    // AUD-Q01: extendPaid ақылы ұзартуда 502 → pending + external_id сақталады
    await setFeature(dbh.db, "extendPaid", true);
    const [activePack] = await q("select pack_id from app.payments where id = $1", [bj.paymentId]);
    const extRes = await app.request(`/v1/packs/${activePack.pack_id}/extend`, {
      method: "POST",
      headers: h(CLIENT_TG),
      body: JSON.stringify({ days: 14, idempotencyKey: key(), card: { id: cardId } }),
    });
    expect(extRes.status).toBe(202);
    const ej = await extRes.json();
    const [eRow] = await q("select no, status, external_id from app.payments where id = $1", [ej.paymentId]);
    expect(eRow.status).toBe("pending");
    expect(eRow.external_id).toBe(String(eRow.no));
    await setFeature(dbh.db, "extendPaid", false);
    bank.auth502 = false;
  });

  it("AUD-002: сәтсіз автоқайтару қайта сәтті өтсе refunded жаңартылып, sell_return кезегіне түседі", async () => {
    const inv = "990001234";
    const [pay] = await q(
      `insert into app.payments (user_id, provider, method, amount, refunded, status, refund_status, refund_failure, external_id, idempotency_key, meta, paid_at)
       values ($1, 'halyk', 'card', 6000, 0, 'failed', 'failed', 'declined', $2, $3, '{"paidAfterFail":true,"autoRefunded":false,"lastRefund":6000}'::jsonb, now())
       returning id, no`,
      [clientId, inv, key()],
    );
    await q(
      `insert into app.fiscal_receipts (payment_id, kind, amount, title, request_id, status)
       values ($1, 'sell', 6000, 'Донер · 4 бірлік', $2, 'ok')`,
      [pay.id, `md-${pay.no}-sell`],
    );
    bank.tx[inv] = { status: "CHARGE", amount: 6000 };

    const out = await pushRefundDetailed(dbh.db, cfg, pay.id);
    expect(out.status).toBe("done");
    const [after] = await q("select refunded, refund_status, meta from app.payments where id = $1", [pay.id]);
    expect(after).toMatchObject({ refunded: 6000, refund_status: "done" });
    expect(after.meta.autoRefunded).toBe(true);

    await syncFiscalQueue(dbh.db, cfg);
    const rets = await q("select kind, amount from app.fiscal_receipts where payment_id = $1 and kind = 'sell_return'", [pay.id]);
    expect(rets).toEqual([{ kind: "sell_return", amount: 6000 }]);

    // Идемпотенттік: жасалған жартылай қайтаруға қайта finalizeRefund шақыру meta мен refunded-ті бүлдірмейді
    const [partial] = await q(
      `insert into app.payments (user_id, provider, method, amount, refunded, status, refund_status, external_id, idempotency_key, meta)
       values ($1, 'halyk', 'card', 12000, 6000, 'paid', 'done', '990005678', $2, '{"count":2,"lastRefund":6000}'::jsonb)
       returning id`,
      [clientId, key()],
    );
    await finalizeRefund(dbh.db, cfg, partial.id);
    const [pAfter] = await q("select refunded, meta from app.payments where id = $1", [partial.id]);
    expect(pAfter.refunded).toBe(6000);
    expect(pAfter.meta.autoRefunded).toBeUndefined();
  });

  it("AUD-003: вебхук charge() жауабынан бұрын келсе external_id жазылып, қайтару жұмыс істейді", async () => {
    const [offer] = await q("select id, price, units, valid_days from app.offers where slug = 'doner'");
    const [pack] = await q(
      "insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status) values ($1, $2, $3, $3, $4, $4, now() + interval '30 days', 'pending_payment') returning id",
      [clientId, offer.id, offer.units, offer.price],
    );
    const [pay] = await q(
      "insert into app.payments (user_id, pack_id, provider, method, amount, status, external_id, idempotency_key, meta) values ($1, $2, 'halyk', 'card', $3, 'pending', null, $4, $5::jsonb) returning id, no",
      [clientId, pack.id, offer.price, key(), JSON.stringify({ body: { offerSlug: "doner", method: "card" }, units: offer.units, price: offer.price, methodLabel: "Halyk", card: null, client: {} })],
    );
    const inv = String(pay.no);
    bank.tx[inv] = { status: "CHARGE", amount: offer.price };
    const [pDb] = await dbh.db.select().from((await import("../../src/db/schema.js")).payments).where((await import("drizzle-orm")).eq((await import("../../src/db/schema.js")).payments.id, pay.id));
    const provider = (await import("../../src/payments/index.js")).providerByName(cfg, "halyk")!;

    const res = await applyEvent(dbh.db, cfg, provider, pDb, { paymentId: pay.id, externalId: inv, status: "paid", amount: offer.price });
    expect(res).toEqual({ ok: true });
    const [pAfter] = await q("select external_id, status from app.payments where id = $1", [pay.id]);
    expect(pAfter).toEqual({ external_id: inv, status: "paid" });
    const [rc] = await q("select public from app.receipts where pack_id = $1 and kind = 'purchase'", [pack.id]);
    expect(rc.public.payment.ref).toBe(inv);

    const ref = await refundPack(dbh.db, cfg, clientId, pack.id);
    expect(ref.refundStatus).toBe("done");
    expect(bank.tx[inv].status).toBe("REFUND");
  });

  it("AUD-005: автожаңартылған пакетті қайтарғанда ескі пакеттегі auto_renew өшіп, жалған ескерту кетпейді", async () => {
    const [offer] = await q("select id, price, units from app.offers where slug = 'doner'");
    const consentAt = new Date("2026-12-01T00:00:00Z");
    const [oldPack] = await q(
      "insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, auto_renew, auto_renew_card, auto_renew_at) values ($1, $2, $3, 0, $4, $4, now() - interval '1 day', 'used', true, $5, $6) returning id",
      [clientId, offer.id, offer.units, offer.price, cardId, consentAt],
    );
    const inv = "990009999";
    bank.tx[inv] = { status: "CHARGE", amount: offer.price };
    const [newPack] = await q(
      "insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, auto_renew, auto_renew_card, auto_renew_at) values ($1, $2, $3, $3, $4, $4, now() + interval '30 days', 'active', true, $5, $6) returning id",
      [clientId, offer.id, offer.units, offer.price, cardId, consentAt],
    );
    await q("update app.packs set renewed_to = $2 where id = $1", [oldPack.id, newPack.id]);
    await q(
      "insert into app.payments (user_id, pack_id, provider, method, amount, status, external_id, idempotency_key, meta) values ($1, $2, 'halyk', 'card', $3, 'paid', $4, $5, $6::jsonb)",
      [clientId, newPack.id, offer.price, inv, `renew_${oldPack.id}_${Math.floor(consentAt.getTime() / 1000)}`, JSON.stringify({ kind: "purchase", auto: true, renewOf: oldPack.id })],
    );

    const ref = await refundPack(dbh.db, cfg, clientId, newPack.id);
    expect(ref.refundStatus).toBe("done");
    const [oldAfter] = await q("select auto_renew from app.packs where id = $1", [oldPack.id]);
    expect(oldAfter.auto_renew).toBe(false);
    const evs = await q("select type from app.pack_events where pack_id = $1 and type = 'auto_renew_off'", [oldPack.id]);
    expect(evs.length).toBe(1);

    const autoRenewNotify = vi.fn();
    await autoRenewTick(dbh.db, cfg, { autoRenew: autoRenewNotify } as unknown as Notifier);
    expect(autoRenewNotify).not.toHaveBeenCalled();
  });

  it("AUD-006: негізгі алушысы жоқ желіде payee_id NULL аударымдары «Белгіленбеген» тобында есептеледі", async () => {
    const slug = "aud6-" + randomUUID().slice(0, 8);
    const [v] = await q("insert into app.venues (slug, name, kind, city, status, fee_pct) values ($1, 'AUD6 Желі', 'food', 'Алматы', 'active', 10) returning id", [slug]);
    await q("insert into app.venue_payees (venue_id, legal_name, is_main) values ($1, 'ТОО Екінші', false)", [v.id]);
    const [br] = await q("insert into app.branches (venue_id, address, active, payee_id) values ($1, 'Абай 99', true, null) returning id", [v.id]);
    const [offer] = await q("insert into app.offers (venue_id, slug, kind, title, price, units, regular_unit_price, unit_name, valid_days, status) values ($1, $2, 'food', 'Тест', 1000, 1, 1000, 'дана', 30, 'active') returning id", [v.id, slug + "-o"]);
    const [pk] = await q("insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status) values ($1, $2, 1, 0, 1000, 1000, now() + interval '30 days', 'used') returning id", [clientId, offer.id]);
    await q("insert into app.redemptions (pack_id, branch_id, units, amount, fee_pct, created_at) values ($1, $2, 1, 1000, 10, '2026-12-20')", [pk.id, br.id]); // күні бекітілген: аударым кезеңінің (01–25.12) ішінде
    await q("insert into app.venue_payouts (venue_id, payee_id, amount, period_from, period_to, paid_at) values ($1, null, 500, '2026-12-01', '2026-12-25', '2026-12-25')", [v.id]);

    const gs = await balances(dbh.db, v.id);
    const unassigned = gs.find((g) => g.payee === null);
    expect(unassigned).toMatchObject({ earned: 900, paid: 500, due: 400, paidThrough: "2026-12-25" });

    const r = await app.request(`/v1/admin/venues/${v.id}/payouts`, { headers: { ...h(ADMIN_TG), "X-Admin-Token": adminToken } });
    expect(r.status).toBe(200);
    const j = await r.json();
    const gApi = j.groups.find((g: { payee: unknown }) => g.payee === null);
    expect(gApi.remainder).toEqual({ from: "2026-12-01", to: "2026-12-25", amount: 400 });
  });
});
