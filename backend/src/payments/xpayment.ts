// Kaspi Pay — xPayment арқылы (xpayment.kz: Kaspi Pay үстіндегі техникалық қабат; ақша тікелей Medeo-ның Kaspi шотына түседі).
// Құжаттама: https://xpayment.kz/ai (llms-full.txt, openapi/xpayment-api-v2.json). API v2 — бета, өзгеруі мүмкін.
//
// Ағын (2026-12-07):
//   1) Клиент Kaspi.kz нөмірін көрсетсе — тікелей шот: POST /v2/payments (payer_phone). Клиенттің Kaspi қосымшасына хабарлама келеді,
//      «Төлеу» басады. Нөмір көрсетілмесе — төлем сілтемесі: POST /v2/payments/link (qr_token — Kaspi ашатын сілтеме/QR).
//   2) Нәтиже: вебхук (payment.completed т.б.) — бірақ вебхук денесінде СОМА МЕН КҮЙ ЖОҚ, тек payment_id. Сондықтан вебхук келгенде
//      қолтаңбаны (X-xPayment-Signature = hex HMAC-SHA256(secret, сұраудың шикі денесі)) тексеріп, күйді GET /v2/payments/{id} арқылы өзіміз аламыз.
//      Вебхук кешіксе — қосымша күту бетінде check() шақырады (GET /payments/:id).
//   3) Қайтару: POST /v2/payments/{id}/refund — асинхронды (202); қысқа күтіп, нәтижесін көреміз. Біткен жоқ болса — «күтуде»,
//      соңғы нәтиже вебхукпен (payment.refunded / payment.refund_failed) payments.refund_status-қа жазылады.
//   Сілтеме (POST /payments/link) X-Idempotency-Key қабылдамайды (OpenAPI v2): қайталаудан біздің жақ қорғайды — бір төлем жолына
//   charge бір рет шақырылады (payments.idempotency_key бірегей), уақыт біткенде төлем «өтпеді» болады, ал ескі сілтемемен кейін
//   төленсе — «өтпегеннен кейін төленді» жолы ақшаны автоматты қайтарады (routes/payments.ts).
// Сынақ: кілт xapi_test_… және құрылғы «test» (ақша жүрмейді). Нақты: xapi_… және Kaspi кассасының «Имя для API».
// Кілттер мен вебхук құпиясы — тек орта айнымалысы/Secret Manager, репоға ЕШҚАШАН жазылмайды.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { CardInfo, ChargeResult, FailReason, PaymentProvider, WebhookEvent } from "./types.js";
import { PaymentError } from "./types.js";

export interface XPaymentConfig {
  apiKey: string;
  /** Нақты кассаның «Имя для API» (1–32 латын әріп/сан). Сынақ кілтінде әрқашан «test» */
  device: string;
  /** Вебхук құпиялары (ауыстыру кезінде екеуі де жарамды) */
  webhookSecrets?: string[];
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Қайтару күйін күту үшін (тестте тез) */
  sleep?: (ms: number) => Promise<void>;
}

export const XPAY_BASE = "https://api.xpayment.kz/v2";
export const isSandboxKey = (k: string) => k.startsWith("xapi_test_");

type XPayment = { payment_id: string; amount: number | string; status: string; merchant_order_id?: string | null; metadata?: Record<string, unknown> | null };
type XLink = { payment_id: string; qr_token: string; status?: string };
type XRefund = { refund_id: string; status: string; fail_reason?: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Шикі дене → hex HMAC-SHA256 (құжаттағы сынақ векторымен сәйкес: құпия «qwerty123») */
export const xpaySignature = (secret: string, rawBody: string) => createHmac("sha256", secret).update(rawBody).digest("hex");

/** xPayment күйі → біздің оқиға. FAILED — соңғы емес (кейін COMPLETED болуы мүмкін), сондықтан күтуде. */
export function eventOf(p: XPayment): WebhookEvent {
  const user = typeof p.metadata?.medeoUser === "string" ? p.metadata.medeoUser : undefined;
  const base = { externalId: p.payment_id, ...(p.merchant_order_id && UUID.test(p.merchant_order_id) ? { paymentId: p.merchant_order_id } : {}) };
  switch (p.status) {
    case "COMPLETED": case "PARTIALLY_REFUNDED": case "REFUNDED":
      return { ...base, status: "paid", amount: Number(p.amount), accountId: user };
    case "CANCELLED": case "EXPIRED":
      return { ...base, status: "failed", reason: "declined" as FailReason, accountId: user };
    default:
      return { ...base, status: "pending" };
  }
}

export function xpaymentProvider(c: XPaymentConfig): PaymentProvider & { simulate(externalId: string, outcome: "paid" | "declined" | "expired" | "failed"): Promise<boolean> } {
  const http: typeof fetch = (...a) => (c.fetch ?? fetch)(...a); // fetch кейін ауыстырылуы мүмкін (тест)
  const base = c.baseUrl ?? XPAY_BASE;
  const sandbox = isSandboxKey(c.apiKey);
  const device = sandbox ? "test" : c.device;
  const sleep = c.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const secrets = (c.webhookSecrets ?? []).filter(Boolean);

  async function call(path: string, init: { method?: string; body?: unknown; idem?: string } = {}) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await http(base + path, { method: init.method ?? "GET", signal: ctl.signal,
        headers: { Authorization: "Bearer " + c.apiKey, ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.idem ? { "X-Idempotency-Key": init.idem } : {}) },
        body: init.body ? JSON.stringify(init.body) : undefined });
      const text = await r.text();
      let body: Record<string, unknown> = {}; try { body = JSON.parse(text); } catch { /* бос жауап */ }
      if (r.status >= 500) throw new Error("xpayment_" + r.status);
      return { ok: r.ok, status: r.status, body };
    } finally { clearTimeout(t); }
  }
  const errCode = (b: Record<string, unknown>) => String(b.error ?? "");

  async function getPayment(id: string): Promise<XPayment | null> {
    const r = await call("/payments/" + encodeURIComponent(id));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("xpayment_get_" + r.status);
    return r.body as unknown as XPayment;
  }

  return {
    name: "xpayment",
    testMode: sandbox,
    async tokenize(): Promise<CardInfo> { throw new PaymentError("not_supported"); }, // Kaspi-де карта сақталмайды
    async charge(i): Promise<ChargeResult> {
      const meta = { medeoUser: i.user.id };
      let r;
      try {
        r = i.payerPhone
          // Тікелей шот: клиенттің Kaspi қосымшасына хабарлама. Қайталанған сұрау екінші шот жасамасын деп — біздің төлем ID-і кілт
          ? await call("/payments", { method: "POST", idem: i.paymentId, body: { device_name: device, payer_phone: i.payerPhone, amount: i.amount, comment: i.description, merchant_order_id: i.paymentId, metadata: meta } })
          // Сілтеме/QR: нөмір керек емес
          : await call("/payments/link", { method: "POST", body: { device_name: device, amount: i.amount, merchant_order_id: i.paymentId } });
      } catch (e) { console.error("xpayment charge", (e as Error).message); return { status: "failed", reason: "provider_error" }; }
      if (!r.ok) {
        const code = errCode(r.body);
        console.error("xpayment charge", r.status, code);
        // Клиент Kaspi-де жоқ — клиентке түсінікті себеп; қалғаны (тариф, кассаның сессиясы, лимит, кілт) — біздің жақтың мәселесі
        return { status: "failed", reason: code === "KASPI_CLIENT_NOT_FOUND" ? "no_kaspi_client" : "provider_error" };
      }
      if (i.payerPhone) {
        const p = r.body as unknown as XPayment;
        return { status: "action_required", externalId: p.payment_id, confirmUrl: null };
      }
      const l = r.body as unknown as XLink;
      return { status: "action_required", externalId: l.payment_id, confirmUrl: l.qr_token, qr: l.qr_token };
    },
    async check(externalId): Promise<WebhookEvent | null> {
      const p = await getPayment(externalId);
      return p ? eventOf(p) : null;
    },
    async webhook(req): Promise<WebhookEvent | null> {
      const got = (req.headers["x-xpayment-signature"] ?? "").toLowerCase();
      if (!secrets.length || !/^[0-9a-f]{64}$/.test(got)) return null;
      const ok = secrets.some((s) => timingSafeEqual(Buffer.from(xpaySignature(s, req.body)), Buffer.from(got)));
      if (!ok) return null;
      let j: { event?: string; payment_id?: string; environment?: string };
      try { j = JSON.parse(req.body); } catch { return null; }
      if (!j.payment_id) return null;
      // Сынақ ортасының оқиғасы нақты кілтпен келмейді, бірақ екі жақ та сәйкес болуын тексереміз
      if (j.environment && (j.environment === "sandbox") !== sandbox) return { externalId: j.payment_id, status: "pending" };
      // Қайтарудың соңғы нәтижесі: төлем күйі өзгермейді, тек refund_status (failed — Басқару «Пульсінде» шығады, қайта жіберуге болады)
      if (j.event === "payment.refunded") return { externalId: j.payment_id, status: "pending", refund: { status: "done" } };
      if (j.event === "payment.refund_failed") { console.error("xpayment refund failed", j.payment_id); return { externalId: j.payment_id, status: "pending", refund: { status: "failed", reason: "declined" } }; }
      // Тек төлем оқиғалары күйді өзгертеді; күйді оқиға атынан емес, API-ден аламыз (денеде сома мен күй жоқ)
      if (!j.event?.startsWith("payment.")) return { externalId: j.payment_id, status: "pending" };
      const p = await getPayment(j.payment_id); // желі/5xx → қате лақтырады → 500 → xPayment қайта жібереді (3 рет)
      return p ? eventOf(p) : { externalId: j.payment_id, status: "pending" };
    },
    async refund(externalId, amount, refundKey) {
      // Желі/5xx/таймаут қатесін жұтпаймыз — лақтырамыз: pushRefund оны «белгісіз» (pending) деп сақтайды, қос қайтару болмайды (#23)
      const idem = refundKey ? `ref_${refundKey}` : `ref_${externalId}_${amount}`;
      const r = await call("/payments/" + encodeURIComponent(externalId) + "/refund", { method: "POST", idem, body: { amount, reason: "Medeo refund" } });
      if (!r.ok) return { ok: false, reason: r.status === 409 ? "not_refundable" : r.status === 404 ? "not_found" : "declined" };
      // Қайтару асинхронды: бірнеше секунд күтіп, нәтижесін көреміз. Әлі біткен жоқ болса — «күтуде» (pending): ақша қайтты деп
      // белгіленбейді, соңғы нәтиже вебхукпен келеді (payment.refunded / payment.refund_failed), келмесе Пульсте «ескірген қайтару»
      const id = (r.body as unknown as XRefund).refund_id;
      for (let n = 0; id && n < 5; n++) {
        await sleep(1500);
        const s = await call("/refunds/" + encodeURIComponent(id)).catch(() => null);
        const st = s?.ok ? (s.body as unknown as XRefund) : null;
        if (st?.status === "COMPLETED") return { ok: true };
        if (st?.status === "FAILED") return { ok: false, reason: st.fail_reason || "declined" };
      }
      return { ok: false, pending: true, reason: "refund_pending" };
    },
    /** Тек сынақ кілтінде: төлемнің нәтижесін қолмен беру (клиент шын Kaspi-де төлей алмайды) */
    async simulate(externalId, outcome) {
      if (!sandbox) return false;
      const r = await call("/sandbox/payments/" + encodeURIComponent(externalId) + "/simulate", { method: "POST", body: { outcome } });
      return r.ok;
    },
  };
}
