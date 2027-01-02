// Kaspi Pay — xPayment арқылы (src/payments/xpayment.ts): сыртқы қызмет жалған fetch-пен ауыстырылған, нақты ақша/желі жоқ.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { eventOf, xpaymentProvider, xpaySignature } from "../../src/payments/xpayment.js";
import { pushRefund } from "../../src/services/refund.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const SECRET = "whsec-" + "a".repeat(40);
const KEY = "xapi_test_" + "b".repeat(32);

type FakePay = { payment_id: string; amount: number; status: string; merchant_order_id?: string; metadata?: Record<string, unknown> };
/** Жалған xPayment сервері: сұрауларды жазып алады, күйді тест басқарады */
function fakeXpay() {
  const pays = new Map<string, FakePay>(); const calls: { method: string; path: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
  let createError: { status: number; error: string } | null = null; let refundStatus = "COMPLETED";
  const fetch = (async (url: string, init: RequestInit = {}) => {
    const path = new globalThis.URL(url).pathname.replace(/^\/v2/, ""); const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : {}; const headers = init.headers as Record<string, string>;
    calls.push({ method, path, body, headers });
    const json = (status: number, b: object) => new Response(JSON.stringify(b), { status });
    if (method === "POST" && (path === "/payments" || path === "/payments/link")) {
      if (createError) return json(createError.status, { error: createError.error, message: "x" });
      const id = randomUUID(); pays.set(id, { payment_id: id, amount: body.amount, status: path === "/payments" ? "WAITING_FOR_PAYER" : "QR_TOKEN_CREATED", merchant_order_id: body.merchant_order_id, metadata: body.metadata });
      return path === "/payments" ? json(201, pays.get(id)!) : json(200, { payment_id: id, qr_token: "https://qr.kaspi.kz/pay/" + id, status: "QrTokenCreated" });
    }
    const m = path.match(/^\/payments\/([^/]+)(\/refund)?$/);
    if (m && method === "GET") { const p = pays.get(m[1]); return p ? json(200, p) : json(404, { error: "PAYMENT_NOT_FOUND" }); }
    if (m && m[2] && method === "POST") return pays.has(m[1]) ? json(202, { refund_id: "r1", status: "PENDING" }) : json(404, { error: "PAYMENT_NOT_FOUND" });
    if (path === "/refunds/r1") return json(200, { refund_id: "r1", status: refundStatus, fail_reason: refundStatus === "FAILED" ? "KASPI_DECLINED" : null });
    const sim = path.match(/^\/sandbox\/payments\/([^/]+)\/simulate$/);
    if (sim && method === "POST") { const p = pays.get(sim[1])!; p.status = ({ paid: "COMPLETED", declined: "CANCELLED", expired: "EXPIRED", failed: "FAILED" } as Record<string, string>)[body.outcome]; return json(200, p); }
    return json(404, { error: "NOT_FOUND" });
  }) as unknown as typeof fetch;
  return { fetch, pays, calls, failCreate: (e: typeof createError) => { createError = e; }, setRefund: (s: string) => { refundStatus = s; } };
}

describe("xPayment · қолтаңба және күй", () => {
  it("HMAC-SHA256 hex (белгілі сынақ векторы)", () => {
    expect(xpaySignature("key", "The quick brown fox jumps over the lazy dog")).toBe("f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8");
  });
  it("күй: COMPLETED/REFUNDED — төленді; CANCELLED/EXPIRED — өтпеді; FAILED пен күту — күтуде (FAILED соңғы емес)", () => {
    const e = (status: string) => eventOf({ payment_id: "p", amount: "1500", status });
    expect(e("COMPLETED")).toMatchObject({ status: "paid", amount: 1500 });
    expect(e("PARTIALLY_REFUNDED").status).toBe("paid");
    expect(e("CANCELLED").status).toBe("failed"); expect(e("EXPIRED").status).toBe("failed");
    for (const s of ["FAILED", "PENDING", "WAITING_FOR_PAYER", "QR_TOKEN_CREATED", "CANCELLING"]) expect(e(s).status).toBe("pending");
  });
  it("вебхук: қолтаңбасыз/қате/құпиясыз — null; дұрысы GET арқылы күйді алады; ескі құпия да жарайды; тест оқиғасы (белгісіз төлем) — күтуде", async () => {
    const x = fakeXpay(); const id = randomUUID(); const oid = randomUUID();
    x.pays.set(id, { payment_id: id, amount: 2000, status: "COMPLETED", merchant_order_id: oid });
    const p = xpaymentProvider({ apiKey: KEY, device: "test", webhookSecrets: ["old-" + "z".repeat(30), SECRET], fetch: x.fetch });
    const body = JSON.stringify({ event: "payment.completed", payment_id: id, environment: "sandbox", delivery_id: "d1" });
    expect(await p.webhook({ headers: {}, body })).toBeNull();
    expect(await p.webhook({ headers: { "x-xpayment-signature": "0".repeat(64) }, body })).toBeNull();
    expect(await p.webhook({ headers: { "x-xpayment-signature": "nothex" }, body })).toBeNull();
    const ok = await p.webhook({ headers: { "x-xpayment-signature": xpaySignature(SECRET, body) }, body });
    expect(ok).toMatchObject({ status: "paid", amount: 2000, externalId: id, paymentId: oid });
    const unknown = JSON.stringify({ event: "payment.completed", payment_id: randomUUID() });
    expect((await p.webhook({ headers: { "x-xpayment-signature": xpaySignature(SECRET, unknown) }, body: unknown }))?.status).toBe("pending");
    const rf = (event: string) => JSON.stringify({ event, payment_id: id });
    expect(await p.webhook({ headers: { "x-xpayment-signature": xpaySignature(SECRET, rf("payment.refunded")) }, body: rf("payment.refunded") })).toMatchObject({ status: "pending", refund: { status: "done" } });
    expect(await p.webhook({ headers: { "x-xpayment-signature": xpaySignature(SECRET, rf("payment.refund_failed")) }, body: rf("payment.refund_failed") })).toMatchObject({ status: "pending", refund: { status: "failed" } });
    const noSecret = xpaymentProvider({ apiKey: KEY, device: "test", fetch: x.fetch });
    expect(await noSecret.webhook({ headers: { "x-xpayment-signature": xpaySignature(SECRET, body) }, body })).toBeNull();
  });
  it("қайтару: COMPLETED — ok; FAILED — себебімен; 409 — not_refundable; асинхронды әлі біткен жоқ — «күтуде» (ақша қайтты деп саналмайды)", async () => {
    const x = fakeXpay(); const id = randomUUID(); x.pays.set(id, { payment_id: id, amount: 2000, status: "COMPLETED" });
    const p = xpaymentProvider({ apiKey: KEY, device: "test", fetch: x.fetch, sleep: async () => {} });
    expect(await p.refund!(id, 2000)).toEqual({ ok: true });
    expect(x.calls.find((c) => c.path.endsWith("/refund"))!.body).toMatchObject({ amount: 2000 });
    x.setRefund("FAILED"); expect(await p.refund!(id, 13.13)).toEqual({ ok: false, reason: "KASPI_DECLINED" });
    x.setRefund("PROCESSING"); expect(await p.refund!(id, 100)).toEqual({ ok: false, pending: true, reason: "refund_pending" });
    x.setRefund("COMPLETED");
    expect(await p.refund!(randomUUID(), 100)).toEqual({ ok: false, reason: "not_found" });
  });
  it("сынақ кілті — құрылғы әрқашан «test»; нақты кілтте simulate жоқ", async () => {
    const x = fakeXpay();
    const sb = xpaymentProvider({ apiKey: KEY, device: "Kassa1", fetch: x.fetch });
    await sb.charge({ paymentId: randomUUID(), amount: 500, description: "d", user: { id: "u", telegramId: null }, card: {}, returnUrl: "x" });
    expect(x.calls[0].body.device_name).toBe("test");
    const live = xpaymentProvider({ apiKey: "xapi_" + "c".repeat(32), device: "Kassa1", fetch: x.fetch });
    expect(await live.simulate("p", "paid")).toBe(false);
  });
});

const d = URL ? describe : describe.skip;
d("Kaspi Pay · сатып алу (xPayment)", () => {
  const x = fakeXpay();
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", XPAY_API_KEY: KEY, XPAY_WEBHOOK_SECRET: SECRET });
  let dbh: ReturnType<typeof createDb>; let app: ReturnType<typeof createApp>;
  const U = 1201;
  const h = (id = U) => ({ Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "Айгерім" }) }, TOKEN), "Content-Type": "application/json" });
  const post = (p: string, body: object) => app.request(p, { method: "POST", headers: h(), body: JSON.stringify(body) });
  const get = (p: string) => app.request(p, { headers: h() });
  let n = 0; const key = () => "kx-" + Date.now() + "-" + n++;
  const buy = (extra: object = {}) => post("/v1/purchases", { offerSlug: "doner", method: "kaspi", idempotencyKey: key(), ...extra });
  const hook = (event: string, paymentId: string, secret = SECRET) => { const body = JSON.stringify({ event, payment_id: paymentId, environment: "sandbox", delivery_id: randomUUID() });
    return app.request("/payments/webhook/xpayment", { method: "POST", body, headers: { "x-xpayment-signature": xpaySignature(secret, body) } }); };
  const extId = async (paymentId: string) => (await dbh.pool.query("select external_id from app.payments where id = $1", [paymentId])).rows[0].external_id as string;

  beforeAll(async () => {
    vi.stubGlobal("fetch", x.fetch);
    const admin = new pg.Client({ connectionString: URL }); await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await admin.end();
    await runMigrations(URL!, "disable"); dbh = createDb(cfg); await seedCatalog(dbh.db); app = createApp(cfg, dbh.db);
  });
  afterAll(async () => { vi.unstubAllGlobals(); await dbh?.pool.end(); });
  afterEach(() => x.failCreate(null));

  it("нөмірмен: шот Kaspi-ге жіберіледі (+77…, сома, біздің төлем ID-і), төлем «күтуде»; вебхук → пакет бір рет беріледі", async () => {
    const r = await buy({ kaspiPhone: "8 777 123 45 67" });
    expect(r.status).toBe(202);
    const j = await r.json();
    expect(j).toMatchObject({ status: "action_required", confirmUrl: null });
    const call = x.calls.filter((c) => c.path === "/payments" && c.method === "POST").at(-1)!;
    expect(call.body).toMatchObject({ device_name: "test", payer_phone: "+77771234567", merchant_order_id: j.paymentId });
    expect(call.headers["X-Idempotency-Key"]).toBe(j.paymentId);
    expect(call.headers.Authorization).toBe("Bearer " + KEY);
    const packs0 = (await (await get("/v1/packs")).json()).packs.length;
    expect((await get(`/v1/payments/${j.paymentId}`)).status).toBe(202); // клиент әлі төлемеді
    const ext = await extId(j.paymentId);
    x.pays.get(ext)!.status = "COMPLETED";
    expect((await hook("payment.completed", ext)).status).toBe(200);
    expect((await hook("payment.completed", ext)).status).toBe(200); // қайталанса — екі рет берілмейді
    expect((await (await get(`/v1/payments/${j.paymentId}`)).json()).status).toBe("paid");
    expect((await (await get("/v1/packs")).json()).packs.length).toBe(packs0 + 1);
    expect((await dbh.pool.query("select count(*)::int as n from app.receipts where payment_id = $1", [j.paymentId])).rows[0].n).toBe(1);
    expect((await dbh.pool.query("select provider, method from app.payments where id = $1", [j.paymentId])).rows[0]).toEqual({ provider: "xpayment", method: "kaspi" });
  });

  it("вебхук кешіксе: қосымшаның күту беті (GET /payments/:id) xPayment-тен күйді өзі сұрайды", async () => {
    const j = await (await buy({ kaspiPhone: "+77771234567" })).json();
    x.pays.get(await extId(j.paymentId))!.status = "COMPLETED";
    expect((await (await get(`/v1/payments/${j.paymentId}`)).json()).status).toBe("paid");
  });

  it("нөмірсіз: төлем сілтемесі (qr_token) — клиент Kaspi-ді сілтемеден ашады", async () => {
    const j = await (await buy()).json();
    expect(j.status).toBe("action_required");
    expect(j.confirmUrl).toMatch(/^https:\/\/qr\.kaspi\.kz\/pay\//);
    expect(x.calls.filter((c) => c.path === "/payments/link").at(-1)!.body).toMatchObject({ device_name: "test", merchant_order_id: j.paymentId });
  });

  it("бас тарту/мерзімі өту → төлем «өтпеді», пакет берілмейді; FAILED күйі әлі соңғы емес", async () => {
    const packs0 = (await (await get("/v1/packs")).json()).packs.length;
    const a = await (await buy({ kaspiPhone: "+77771234567" })).json();
    const ea = await extId(a.paymentId); x.pays.get(ea)!.status = "FAILED"; await hook("payment.failed", ea);
    expect((await get(`/v1/payments/${a.paymentId}`)).status).toBe(202); // FAILED — күтуде
    x.pays.get(ea)!.status = "EXPIRED"; await hook("payment.expired", ea);
    const r = await get(`/v1/payments/${a.paymentId}`);
    expect(r.status).toBe(402); expect((await r.json()).error).toBe("payment_failed");
    expect((await (await get("/v1/packs")).json()).packs.length).toBe(packs0);
  });

  it("қауіпсіздік: қолтаңбасыз/қате құпия — 401; сома сәйкес келмесе — 409; басқа адамның төлемі қосылмайды", async () => {
    const j = await (await buy({ kaspiPhone: "+77771234567" })).json();
    const ext = await extId(j.paymentId);
    expect((await app.request("/payments/webhook/xpayment", { method: "POST", body: "{}", headers: {} })).status).toBe(401);
    expect((await hook("payment.completed", ext, "wrong-secret-" + "q".repeat(30))).status).toBe(401);
    x.pays.get(ext)!.status = "COMPLETED"; x.pays.get(ext)!.amount = 1; // банк басқа сома айтса
    expect((await hook("payment.completed", ext)).status).toBe(409);
    expect((await (await get(`/v1/payments/${j.paymentId}`)).json()).status).not.toBe("paid");
    // Сомасы сәйкессіз COMPLETED төлемі тұрғанда қос төлем жасалмайды (47-құжат №1)
    expect((await buy({ kaspiPhone: "+77771234567" })).status).toBe(409);
    await dbh.pool.query("update app.payments set status = 'failed' where id = $1", [j.paymentId]);
  });

  it("Kaspi-де тіркелмеген нөмір → 402 «no_kaspi_client»; қате нөмір → 400; тариф/кілт қатесі → жалпы «өтпеді», ақша алынбайды", async () => {
    x.failCreate({ status: 422, error: "KASPI_CLIENT_NOT_FOUND" });
    const a = await buy({ kaspiPhone: "+77000000001" });
    expect(a.status).toBe(402); expect(await a.json()).toMatchObject({ error: "payment_failed", reason: "no_kaspi_client" });
    x.failCreate({ status: 402, error: "NO_ACTIVE_BILLING" });
    expect((await (await buy({ kaspiPhone: "+77771234567" })).json()).reason).toBe("provider_error");
    expect((await buy({ kaspiPhone: "12345" })).status).toBe(400);
  });

  it("режим мен кілт сәйкес келмесе (сынақ режимі + нақты кілт) Kaspi xPayment-ке жіберілмейді — бұрынғы сынақ жолы", async () => {
    const live = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", XPAY_API_KEY: "xapi_" + "d".repeat(32) });
    const app2 = createApp(live, dbh.db); const before = x.calls.length;
    const r = await app2.request("/v1/purchases", { method: "POST", headers: h(), body: JSON.stringify({ offerSlug: "doner", method: "kaspi", idempotencyKey: key() }) });
    expect((await r.json()).status).toBe("paid"); expect(x.calls.length).toBe(before);
  });

  it("сынақ ортасында нәтижені қолмен беру (kaspi-simulate): paid → пакет; тек сынақ режимінде", async () => {
    const j = await (await buy({ kaspiPhone: "+77771234567" })).json();
    expect((await post(`/v1/payments/${j.paymentId}/kaspi-simulate`, { outcome: "paid" })).status).toBe(200);
    expect((await (await get(`/v1/payments/${j.paymentId}`)).json()).status).toBe("paid");
    const live = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", PAYMENTS_MODE: "live", XPAY_API_KEY: KEY });
    const app3 = createApp(live, dbh.db);
    expect((await app3.request(`/v1/payments/${j.paymentId}/kaspi-simulate`, { method: "POST", headers: h(), body: JSON.stringify({ outcome: "paid" }) })).status).toBe(404);
  });

  it("қайтару «күтуде» қалады, соңғы нәтиже вебхукпен: refund_failed → Пульсте «сәтсіз»; refunded → «өтті»; өткені кейін сәтсізге ауыспайды", async () => {
    const j = await (await buy({ kaspiPhone: "+77771234567" })).json();
    const ext = await extId(j.paymentId);
    x.pays.get(ext)!.status = "COMPLETED"; await hook("payment.completed", ext);
    x.setRefund("PROCESSING");
    expect(await pushRefund(dbh.db, cfg, j.paymentId, 2000)).toBe("unknown");
    const st = async () => (await dbh.pool.query("select refund_status, refund_failure from app.payments where id = $1", [j.paymentId])).rows[0];
    expect(await st()).toEqual({ refund_status: "pending", refund_failure: null });
    expect((await hook("payment.refund_failed", ext)).status).toBe(200);
    expect(await st()).toEqual({ refund_status: "failed", refund_failure: "declined" });
    expect((await hook("payment.refunded", ext)).status).toBe(200);
    expect(await st()).toEqual({ refund_status: "done", refund_failure: null });
    expect((await hook("payment.refund_failed", ext)).status).toBe(200);
    expect((await st()).refund_status).toBe("done");
    expect((await (await get(`/v1/payments/${j.paymentId}`)).json()).status).toBe("paid"); // төлем күйі өзгермейді
    x.setRefund("COMPLETED");
  });
});
