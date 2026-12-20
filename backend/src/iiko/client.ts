// iikoCloud API клиенті (https://api-ru.iiko.services, OpenAPI: /api-docs/docs — 2026-12-07 оқылды).
// Кіру (v2): POST /api/v2/access_token { apiKey, appId, clientSecret } → JWT (1 сағат), әр сұрауда «Authorization: Bearer».
//   appId + clientSecret — Medeo-ның өз қосымшасы (iiko Developer Portal, public-api.iikoweb.ru/portal) — Secret Manager.
//   apiKey — мекеменің өзі iikoWeb → «Интеграции → API Keys» бөлімінде береді (әр мекемеге жеке, базада шифрланып сақталады).
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const IIKO_BASE = "https://api-ru.iiko.services";

/** iiko уақытша жауап бермеді (желі, 5xx, 408, 429) — кейін қайталаймыз */
export class IikoTemporary extends Error {}
/** iiko сұрауды қабылдамады (4xx): себебі — iiko-ның өз мәтіні */
export class IikoRejected extends Error { constructor(public status: number, message: string) { super(message); } }

export interface IikoAuth { base?: string; appId: string; clientSecret: string; apiKey: string; fetch?: typeof fetch }

const tokens = new Map<string, { token: string; until: number }>();
const keyOf = (a: IikoAuth) => createHash("sha256").update(`${a.base ?? IIKO_BASE}|${a.appId}|${a.apiKey}`).digest("hex");

export function iikoClient(a: IikoAuth) {
  const base = a.base ?? IIKO_BASE;
  const http: typeof fetch = (...x) => (a.fetch ?? fetch)(...x);

  async function raw(path: string, body: unknown, token?: string) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30000);
    let r: Response;
    try {
      r = await http(base + path, { method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body ?? {}) });
    } catch (e) { throw new IikoTemporary("iiko_network: " + (e as Error).message); } finally { clearTimeout(t); }
    const text = await r.text();
    let j: Record<string, unknown> = {}; try { j = text ? JSON.parse(text) : {}; } catch { /* мәтін */ }
    if (r.status >= 500 || r.status === 408 || r.status === 429) throw new IikoTemporary(`iiko_${r.status}`);
    if (!r.ok) throw new IikoRejected(r.status, String(j.errorDescription ?? j.message ?? j.error ?? text).slice(0, 300) || `iiko_${r.status}`);
    return j;
  }
  async function token(force = false) {
    const k = keyOf(a); const c = tokens.get(k);
    if (!force && c && c.until > Date.now()) return c.token;
    const j = await raw("/api/v2/access_token", { apiKey: a.apiKey, appId: a.appId, clientSecret: a.clientSecret });
    const t = String(j.token ?? "");
    if (!t) throw new IikoRejected(401, "no_token");
    tokens.set(k, { token: t, until: Date.now() + 50 * 60_000 }); // 1 сағат жарамды — 50 минутта жаңартамыз
    return t;
  }
  /** Токен ескірсе (401) — бір рет жаңартып қайталаймыз */
  async function call<T = Record<string, unknown>>(path: string, body: unknown): Promise<T> {
    try { return (await raw(path, body, await token())) as T; }
    catch (e) { if (e instanceof IikoRejected && e.status === 401) return (await raw(path, body, await token(true))) as T; throw e; }
  }

  return {
    call,
    organizations: () => call<{ organizations: { id: string; name: string | null }[] }>("/api/1/organizations", { returnAdditionalInfo: false, includeDisabled: false }),
    terminalGroups: (organizationId: string) => call<{ terminalGroups: { organizationId: string; items: { id: string; name: string; address?: string | null }[] }[] }>("/api/1/terminal_groups", { organizationIds: [organizationId] }),
    paymentTypes: (organizationId: string) => call<{ paymentTypes: IikoPaymentType[] }>("/api/1/payment_types", { organizationIds: [organizationId] }),
    menus: () => call<{ externalMenus: { id: string; name: string }[] | null; priceCategories: { id: string; name: string }[] | null }>("/api/2/menu", {}),
    menu: (organizationId: string, externalMenuId: string) => call<{ itemsGroups?: { name: string; isHidden?: boolean; items?: { productId: string | null; name: string; isHidden?: boolean; sizePrices?: { sizeId: string | null; price: number | null }[] | null }[] | null }[] | null }>("/api/menu/v3/by_id", { organizationId, externalMenuId }),
    createDelivery: (req: unknown) => call<{ correlationId: string; orderInfo: IikoOrderInfo }>("/api/1/deliveries/create", req),
    deliveriesById: (organizationId: string, orderIds: string[]) => call<{ orders: IikoOrderInfo[] }>("/api/1/deliveries/by_id", { organizationId, orderIds }),
    cancelDelivery: (organizationId: string, orderId: string, cancelComment: string) => call<{ correlationId: string }>("/api/1/deliveries/cancel", { organizationId, orderId, cancelComment }),
    updateWebhooks: (organizationId: string, webHooksUri: string, authToken: string) => call("/api/1/webhooks/update_settings", { organizationId, webHooksUri, authToken,
      webHooksFilter: { deliveryOrderFilter: { orderStatuses: ["Unconfirmed", "WaitCooking", "ReadyForCooking", "CookingStarted", "CookingCompleted", "Waiting", "OnWay", "Delivered", "Closed", "Cancelled"], errors: true } } }),
  };
}
export type IikoClient = ReturnType<typeof iikoClient>;
/** printCheque — «Является фискальным» (кассада чек шығады); paymentProcessingType — External | Internal | Both */
export type IikoPaymentType = { id: string | null; name: string | null; paymentTypeKind: string | null; isDeleted: boolean; printCheque?: boolean | null; paymentProcessingType?: string | null };
/** Medeo төлемі үшін жарамсыз төлем түрі: чекті Medeo береді (re:Kassa), сондықтан кассада екінші чек шықпауы тиіс,
 *  әрі төлем сырттан қабылдануы керек (iiko нұсқаулығы, «Вариант 1. Платит агрегатор»). */
export function paymentTypeProblem(p: IikoPaymentType): "payment_type_fiscal" | "payment_type_internal" | null {
  if (p.printCheque) return "payment_type_fiscal";
  if (p.paymentProcessingType && p.paymentProcessingType !== "External" && p.paymentProcessingType !== "Both") return "payment_type_internal";
  return null;
}
export type IikoOrderInfo = { id: string; creationStatus: "Success" | "InProgress" | "Error" | "Cancelled"; errorInfo?: { code?: string; message?: string | null; description?: string | null } | null; order?: { status?: string | null } | null };

// ── API-кілтті базада шифрлау (AES-256-GCM). Кілт — APP_SECRET-тен туындайды; ол ауысса, мекеме кілтті қайта енгізеді ──
const aesKey = (secret: string) => createHash("sha256").update("medeo-iiko:" + secret).digest();
export function sealKey(secret: string, plain: string): string {
  const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", aesKey(secret), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}
export function openKey(secret: string, sealed: string): string | null {
  const [v, iv, tag, enc] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !enc) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", aesKey(secret), Buffer.from(iv, "base64")); d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
  } catch { return null; }
}

/** iiko күтетін жергілікті уақыт: «yyyy-MM-dd HH:mm:ss.fff» (кассаның уақыт белдеуі — Қазақстан, Asia/Almaty) */
export function iikoTime(d: Date, tz = "Asia/Almaty"): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}.000`;
}
