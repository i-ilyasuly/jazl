// Halyk ePay (epayment.kz). Карта Halyk-тің қорғалған бетінде енгізіледі — карта деректері бізге ешқашан келмейді (PCI DSS қажет емес).
//
// Ағын (2026-11-18, ашық сынақ ортасында тексерілді):
//   1) OAuth токен (client_credentials, scope payment) — әр төлемге жеке: invoiceID, amount, terminal, secret_hash бірге жіберіледі.
//   2) Төлем беті: payform/?params=LZString(encodeParams({ invoiceId, amount, terminal, auth, backLink, postLink, cardSave … })).
//      Halyk-тің payment-api.js кітапханасы (halyk.pay) дәл осыны жасайды — біз сілтемені серверде құрамыз, клиент оны ашады.
//   3) Нәтиже: postLink (JSON) — қолтаңбасыз, сондықтан ОҒАН СЕНБЕЙМІЗ: secret_hash тексеріліп, күй статус API-ден қайта сұралады.
//      Статус: AUTH (ұсталды) → біз бірден charge жасаймыз; CHARGE — төленді; REFUND — қайтарылған; басқасы — өтпеді.
//   4) Сақталған карта (cardSave → cardID): /payments/cards/auth, paymentType=cardId — клиентсіз (автожаңарту).
//   5) Қайтару: /operation/:id/refund?amount= (жартылай да болады, кемінде 10 ₸); AUTH күйінде — толық болса cancel.
//   6) «Halyk арқылы төлеу» (QR by API, 2026-11-24, 21-құжат): токен (invoiceID+amount) → POST /payment/qr/generate → homebankLink (телефонда
//      Homebank ашылады) және qrcode (компьютерде экранға). Клиент Homebank-те растайды; нәтиже — сол check-status (PaymentType "QR"),
//      сондықтан settle/refund бұрынғыдай. QR 20 минутта жабылады (REJECTED). GET /qr (сол токенмен) CLOSED/RETURN/REJECTED-ті ерте көрсетеді.
//      Терминалда pay_qr_local қосылмаса — 219 қатесі (HALYK_QR=off ұстаймыз).
// Ескерту: құжатта көрсетілген testepay.homebank.kz / testoauth.homebank.kz жұмыс істемейді — сынақта test-epay-*.epayment.kz.
import { createHmac, timingSafeEqual } from "node:crypto";
import LZString from "lz-string";
import type { CardInfo, ChargeResult, FailReason, PaymentProvider, WebhookEvent } from "./types.js";
import { PaymentError } from "./types.js";

export interface HalykConfig { env: "test" | "prod"; clientId: string; clientSecret: string; terminalId: string; publicUrl?: string; qr?: boolean; hashKey: string; hashKeys?: string[]; fetch?: typeof fetch; sleep?: (ms: number) => Promise<void> }
const HOSTS = {
  test: { oauth: "https://test-epay-oauth.epayment.kz/oauth2/token", api: "https://test-epay-api.epayment.kz", page: "https://test-epay.epayment.kz/payform/" },
  prod: { oauth: "https://epay-oauth.homebank.kz/oauth2/token", api: "https://epay-api.homebank.kz", page: "https://epay.homebank.kz/payform/" },
};
const SCOPE = "webapi usermanagement email_send verification statement statistics payment";

/** Halyk payment-api.js-тегі encodeParams-тың дәл көшірмесі (кірістірілген объект те кодталады) */
export function encodeParams(p: unknown): string {
  if (p === undefined || p === null) return "";
  if (typeof p !== "object") return String(p);
  return Object.keys(p as object).filter(Boolean).map((k) => k + "=" + encodeURIComponent(encodeParams((p as Record<string, unknown>)[k]))).join("&");
}
/** Банктің соңғы «өтпеді» күйлері (check-status statusName) */
const FAILED = new Set(["REJECT", "REJECTED", "CANCEL", "CANCEL_OLD", "REFUND", "FAILED", "DECLINE", "DECLINED"]);
type Tx = { id: string; invoiceID: string; amount: number; statusName: string; accountID?: string; cardID?: string; cardMask?: string; cardType?: string; reason?: string; reasonCode?: string };

export function halykProvider(c: HalykConfig): PaymentProvider {
  const H = HOSTS[c.env];
  const http = c.fetch ?? fetch;
  /** postLink-тегі secret_hash: invoiceId-дің HMAC-ы — хабарлама біздің төлемге қатысты екенін көрсетеді (бірақ күйді бәрібір API-ден аламыз) */
  const hashOf = (invoiceId: string) => createHmac("sha256", c.hashKey).update("halyk:" + invoiceId).digest("hex").slice(0, 32);
  let svc: { token: string; until: number } | null = null;
  /** QR төлемінің токені (GET /qr тек сол токенмен): invoiceId → токен. Жады ғана — болмаса check-status жеткілікті */
  const qrTok = new Map<string, { token: string; until: number }>();
  async function oauth(extra: Record<string, string>) {
    const r = await http(H.oauth, { method: "POST", body: new URLSearchParams({ grant_type: "client_credentials", scope: SCOPE, client_id: c.clientId, client_secret: c.clientSecret, terminal: c.terminalId, ...extra }) });
    if (!r.ok) throw new Error("halyk_oauth_" + r.status);
    return (await r.json()) as { access_token: string; expires_in: number; refresh_token?: string; scope: string; token_type: string };
  }
  /** Қызметтік токен (статус, charge, refund, cancel) — уақыты біткенше қайта қолданылады */
  async function serviceToken() {
    if (svc && svc.until > Date.now()) return svc.token;
    const t = await oauth({});
    svc = { token: t.access_token, until: Date.now() + Math.max(60, t.expires_in - 60) * 1000 };
    return svc.token;
  }
  async function api(path: string, init: RequestInit = {}) {
    const r = await http(H.api + path, { ...init, headers: { Authorization: "Bearer " + (await serviceToken()), ...(init.headers ?? {}) } });
    const text = await r.text();
    let body: Record<string, unknown> = {}; try { body = JSON.parse(text); } catch { /* бос жауап */ }
    if (r.status >= 500) throw new Error("halyk_" + r.status); // жауап белгісіз — шақырушы «белгісіз» деп қарайды
    return { ok: r.ok, status: r.status, body };
  }
  async function status(invoiceId: string): Promise<Tx | null> {
    const r = await api("/check-status/payment/transaction/" + encodeURIComponent(invoiceId));
    const { resultCode, transaction: tx } = r.body as { resultCode?: string; transaction?: Tx };
    // 100 — табылды; 101 — банк бас тартты (транзакция бар, күйі REJECT); 102 — әлі жоқ (клиент төлемеген), 107 — өңделуде
    if ((resultCode !== "100" && resultCode !== "101") || !tx?.id) return null;
    return tx;
  }
  const cardOf = (tx: { cardID?: string; cardMask?: string; cardType?: string }): CardInfo | undefined =>
    tx.cardID ? { token: tx.cardID, brand: (tx.cardType || "Карта").slice(0, 20), last4: (tx.cardMask ?? "").replace(/\D/g, "").slice(-4) || "0000", expMonth: 0, expYear: 0 } : undefined;
  const reasonOf = (code?: string | number): FailReason => {
    const n = Number(code);
    return n === 473 || n === 455 ? "3ds_failed" : n === 2001 || n === 51 ? "insufficient_funds" : n === 54 ? "expired_card" : "declined";
  };
  /** Halyk күйі → біздің оқиға. AUTH болса — бірден есептен шығарамыз (charge): Medeo-да бір қадамды төлем. */
  async function settle(invoiceId: string, tx: Tx | null): Promise<WebhookEvent> {
    if (!tx) return { externalId: invoiceId, status: "pending" };
    if (tx.statusName === "AUTH") {
      const r = await api(`/operation/${tx.id}/charge`, { method: "POST" });
      if (!r.ok) return { externalId: invoiceId, status: "pending" }; // келесі тексеруде қайта көреміз
      tx = { ...tx, statusName: "CHARGE" };
    }
    if (tx.statusName === "CHARGE") return { externalId: invoiceId, status: "paid", amount: Number(tx.amount), card: cardOf(tx), accountId: tx.accountID || undefined };
    // Тек банк нақты «өтпеді» дегенде ғана — өтпеді. Белгісіз аралық күй (QR-да BLOCKED т.б.) — күтуде: клиент әлі растап жатуы мүмкін,
    // ерте «өтпеді» десек, кейін ақша алынып, пакет берілмей қалар еді
    if (FAILED.has(tx.statusName)) return { externalId: invoiceId, status: "failed", reason: reasonOf(tx.reasonCode), accountId: tx.accountID || undefined };
    if (tx.statusName !== "NEW" && tx.statusName !== "3D") console.error("halyk unknown status", invoiceId, tx.statusName);
    return { externalId: invoiceId, status: "pending" };
  }

  /** QR сессиясы банкте жабылды ма (клиент Homebank-ті жапты / артқа қайтты / 20 мин өтті) — онда төлем болмайды */
  async function qrClosed(invoiceId: string): Promise<boolean> {
    const t = qrTok.get(invoiceId);
    if (!t || t.until < Date.now()) return false;
    const r = await http(H.api + "/qr", { headers: { Authorization: "Bearer " + t.token } }).catch(() => null);
    if (!r?.ok) return false;
    const j = (await r.json().catch(() => ({}))) as { status?: string };
    return j.status === "REJECTED" || j.status === "CLOSED" || j.status === "RETURN";
  }
  const hook = c.publicUrl ? c.publicUrl + "/payments/webhook/halyk" : undefined;

  return {
    name: "halyk",
    hosted: true,
    qr: Boolean(c.qr),
    testMode: c.env === "test",
    async tokenize() { throw new PaymentError("hosted_only"); }, // карта тек банк бетінде (төлеммен бірге) сақталады
    async charge(i): Promise<ChargeResult> {
      if (!i.orderNo) throw new PaymentError("no_order_no");
      // Нақты терминал Medeo-ның өзінікі — реттік нөмір жеткілікті. Сынақ терминалын бәрі ортақ қолданады (100000026 сияқты нөмір
      // бұрын біреуде болған — банк бас тартады), сондықтан сынақта нөмір уақыт пен кездейсоқ саннан (12 цифр, соңғы 6-сы әр түрлі).
      const invoiceId = c.env === "prod" ? String(i.orderNo) : String(Date.now()).slice(-9) + String(Math.floor(Math.random() * 1000)).padStart(3, "0");
      // Сақталған картамен — клиентсіз (автожаңарту, бір басумен сатып алу)
      if (i.card.token) {
        const sleep = c.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
        const t = await oauth({ invoiceID: invoiceId, amount: String(i.amount), currency: "KZT", secret_hash: hashOf(invoiceId) });
        const cardHook = hook ? `${hook}?inv=${invoiceId}&h=${hashOf(invoiceId)}` : i.returnUrl;
        try {
          const r = await http(H.api + "/payments/cards/auth", { method: "POST", headers: { Authorization: "Bearer " + t.access_token, "Content-Type": "application/json" },
            body: JSON.stringify({ amount: i.amount, currency: "KZT", name: "MEDEO CLIENT", terminalId: c.terminalId, invoiceId, description: i.description.slice(0, 120), accountId: i.user.id,
              backLink: i.returnUrl, failureBackLink: i.returnUrl, postLink: cardHook, failurePostLink: cardHook,
              language: "rus", paymentType: "cardId", recurrent: true, cardId: { id: i.card.token } }) });
          if (r.status >= 500) return { status: "action_required", externalId: invoiceId, confirmUrl: null, pending: true };
          const j = (await r.json().catch(() => ({}))) as { status?: string; code?: number };
          if (j.status === "3D") return { status: "failed", externalId: invoiceId, reason: "3ds_required" };
          if (j.status === "CHARGE" || j.status === "AUTH") {
            for (let attempt = 0; attempt < 3; attempt++) {
              const ev = await settle(invoiceId, await status(invoiceId));
              if (ev.status === "paid") return { status: "paid", externalId: invoiceId };
              if (ev.status === "failed") return { status: "failed", externalId: invoiceId, reason: ev.reason ?? "declined" };
              if (attempt < 2) await sleep(400);
            }
            // Банк AUTH/CHARGE беріп қойды, статус кідірді — ешқашан declined демейміз, pending күйінде қалдырамыз (#23)
            return { status: "action_required", externalId: invoiceId, confirmUrl: null, pending: true };
          }
          return { status: "failed", externalId: invoiceId, reason: "declined" };
        } catch (e) {
          // Банкке сұрау кетіп үлгерген болуы мүмкін — externalId сақтап, pending күйінде қалдырамыз (AUD-001, AUD-Q01)
          console.error("halyk card auth unknown", invoiceId, (e as Error).message);
          return { status: "action_required", externalId: invoiceId, confirmUrl: null, pending: true };
        }
      }
      // «Halyk арқылы төлеу»: QR → Homebank (карта енгізілмейді)
      if (i.card.qr) {
        if (!c.qr) throw new PaymentError("qr_unavailable");
        const t = await oauth({ invoiceID: invoiceId, amount: String(i.amount), currency: "KZT", secret_hash: hashOf(invoiceId) });
        // Хабарлама сілтемесінде нөмір мен оның қолтаңбасы: сервер қайта қосылса да (жады жоқ) банк хабарламасы қабылданады
        const qrHook = hook ? `${hook}?inv=${invoiceId}&h=${hashOf(invoiceId)}` : i.returnUrl;
        const r = await http(H.api + "/payment/qr/generate", { method: "POST", headers: { Authorization: "Bearer " + t.access_token, "Content-Type": "application/json" },
          body: JSON.stringify({ accountId: i.user.id, postLink: qrHook, failurePostLink: qrHook, description: i.description.slice(0, 120), language: "ru",
            data: JSON.stringify({ statement: { invoiceID: invoiceId } }) }) });
        if (r.status >= 500) throw new Error("halyk_qr_" + r.status);
        const j = (await r.json().catch(() => ({}))) as { qrcode?: string; homebankLink?: string; code?: number; message?: string };
        if (!r.ok || !j.homebankLink || !j.qrcode) { console.error("halyk qr generate", r.status, j.code ?? "", j.message ?? ""); return { status: "failed", externalId: invoiceId, reason: "provider_error" }; }
        const now = Date.now();
        for (const [k, v] of qrTok) if (v.until < now) qrTok.delete(k);
        qrTok.set(invoiceId, { token: t.access_token, until: now + 20 * 60_000 });
        return { status: "action_required", externalId: invoiceId, confirmUrl: j.homebankLink, qr: j.qrcode };
      }
      if (i.card.cryptogram) throw new PaymentError("bad_card"); // ішкі карта формасы — PCI DSS-сіз мүмкін емес
      // Банктің қорғалған беті
      const t = await oauth({ invoiceID: invoiceId, amount: String(i.amount), currency: "KZT", secret_hash: hashOf(invoiceId),
        ...(c.publicUrl ? { postLink: c.publicUrl + "/payments/webhook/halyk", failurePostLink: c.publicUrl + "/payments/webhook/halyk" } : {}) });
      const params = { invoiceId, backLink: i.returnUrl, failureBackLink: i.returnUrl,
        postLink: c.publicUrl ? c.publicUrl + "/payments/webhook/halyk" : i.returnUrl, failurePostLink: c.publicUrl ? c.publicUrl + "/payments/webhook/halyk" : i.returnUrl,
        language: "RUS", description: i.description.slice(0, 120), accountId: i.user.id, terminal: c.terminalId, amount: i.amount, currency: "KZT", cardSave: Boolean(i.card.save),
        // Бөліп төлеу (Halyk «Installment/Credit»): банк бетінде қосымша бет болып шығады — терминалда рассрочка қосулы болса
        ...(i.installment?.length ? { installmentConditions: i.installment, ...(i.preferInstallment ? { defaultCredit: true } : {}) } : {}), auth: t };
      return { status: "action_required", externalId: invoiceId, confirmUrl: H.page + "?params=" + LZString.compressToEncodedURIComponent(encodeParams(params)) };
    },
    async webhook(req) {
      let j: { invoiceId?: string; invoiceID?: string; secret_hash?: string } = {};
      try { j = JSON.parse(req.body); } catch { /* QR хабарламасының пішімі белгісіз — нөмір мен қолтаңба сілтемеде (inv, h) */ }
      const q = req.query ?? {};
      const inv = String(j.invoiceId ?? j.invoiceID ?? q.inv ?? "");
      if (q.inv && inv !== q.inv) return null; // денедегі нөмір сілтемедегіден өзге — бөтен хабарлама
      const sig = String(j.secret_hash ?? q.h ?? "");
      if (!/^\d{6,15}$/.test(inv) || !(c.hashKeys ?? [c.hashKey]).some((k) => { const w = Buffer.from(createHmac("sha256", k).update("halyk:" + inv).digest("hex").slice(0, 32)); const g = Buffer.from(sig); return w.length === g.length && timingSafeEqual(w, g); })) return null;
      return settle(inv, await status(inv)); // хабарламаның өзіне емес, банктің API-іне сенеміз
    },
    async check(externalId) {
      const tx = await status(externalId);
      // QR: банкте транзакция мүлде жоқ (ақша ұсталмаған), ал QR сессиясы жабылған — клиент қайта бастауы керек
      if (!tx && (await qrClosed(externalId))) { qrTok.delete(externalId); return { externalId, status: "failed", reason: "declined" }; }
      return settle(externalId, tx);
    },
    async refund(externalId, amount, refundKey) {
      const tx = await status(externalId);
      if (!tx) return { ok: false, reason: "not_found" };
      if ((tx.statusName === "REFUND" || tx.statusName === "CANCEL") && amount >= Number(tx.amount)) return { ok: true };
      if (amount < 10) return { ok: false, reason: "min_amount" };
      if (tx.statusName === "AUTH" && amount >= Number(tx.amount)) {
        const r = await api(`/operation/${tx.id}/cancel`, { method: "POST" });
        return r.ok ? { ok: true } : { ok: false, reason: "declined" };
      }
      if (tx.statusName === "AUTH") { const ch = await api(`/operation/${tx.id}/charge`, { method: "POST" }); if (!ch.ok) return { ok: false, reason: "declined" }; }
      const extKey = ("medeo-" + (refundKey ?? `${externalId}-${amount}`)).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
      const r = await api(`/operation/${tx.id}/refund?amount=${amount}&externalID=${encodeURIComponent(extKey)}`, { method: "POST" });
      return r.ok ? { ok: true } : { ok: false, reason: "declined" };
    },
  };
}
