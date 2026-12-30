// Мекеме деректері: түрлер (сервер: backend/src/routes/venue.ts), сұраулар, таңдалған мекеме, пішімдеу.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, ApiError, onForbidden, post, put, API_BASE, session } from "./api";
import { getLang, L } from "./i18n";

export type Role = "owner" | "manager" | "cashier";
export type Tier = { rating: number; reviews: number; pct: number };
export interface StaffOf {
  venue: { id: string; slug: string; name: string; kind: string; status?: string; statusNote?: string | null; city: string; logoUrl: string | null; coverUrl: string | null; rating: number | null; reviews: number; branchesTotal: number;
    fee?: { pct: number; base: number; custom: boolean; tiers: Tier[]; next: Tier | null }; reliability?: number | null; reliabilityN?: number };
  role: Role; status: "active" | "pending"; branchId: string | null; branches: { id: string; address: string }[];
}
export interface Use { id: string; kind: "scan" | "order"; at: string; units: number; title: string; slug: string; customer: string; branch: string; branchId: string; orderNo: number | null; amount?: number; venueAmount?: number; cancelled: boolean; canCancel: boolean }
export interface Dashboard { total?: number; record?: number; offers?: number; cashiers?: number; complaints?: number; today: number; yesterday: number; series: number[]; revenueToday?: number; revenueYesterday?: number; cashierToday: number; cashierRevenue?: number; activePacks: number; unitsLeft: number; recent: Use[] }
export interface VOrder { id: string; no: number; type: "now" | "plan"; status: string; scheduledAt: string | null; courier: boolean; title: string; customer: string; branch: string; branchId: string; createdAt: string; code: string; slug: string; doneAt: string | null; choice?: Record<string, string> | null }
export type OfferStatus = "active" | "paused" | "draft" | "review" | "ended";
export interface VOffer { id: string; slug: string; title: string; titleRu?: string | null; photo?: string | null; kind: string; unitName: string; status: OfferStatus; sold: number; activePacks?: number; validDays: number; sizes: number[]; fromPrice?: number; unitPrice?: number; limit?: number | null; soldMonth: number; stoppedByAdmin?: boolean; pausedByVenue?: boolean; branches?: string[] | null }
/** Қосымша мүмкіндіктер (сервердегі settings.features). Мән келмесе — өшірулі */
export type Features = Partial<Record<"gifts" | "bonus" | "extendPaid" | "extendFree" | "installment", boolean>>;
/** carry мен extend — серверде сақталған мән: өңдегенде өзгермей қайтады */
export interface OfferRules { carry: boolean; extend: boolean; preorder: boolean; branches: string[] | null; planOnly?: boolean; offPeak?: unknown; monthlyLimit?: number | null; perUserLimit?: number | null; saleUntil?: string | null; installment?: number[] | null; [k: string]: unknown }
/** Клиент тапсырыста таңдайтын нәрсе (соус, сусын, сүт): топ пен нұсқалары. Орысша нұсқалар саны қазақшасымен тең */
export interface Choice { key: string; title: string; titleRu?: string | null; titleEn?: string | null; items: string[]; itemsRu?: string[] | null; itemsEn?: string[] | null }
export interface OfferFull {
  id: string; slug: string; title: string; titleRu: string | null; titleEn?: string | null; kind: string; status: OfferStatus; stoppedByAdmin?: boolean; reviewNote: string | { text: string; field?: string; at?: string } | null; category: string | null; about: string; aboutRu: string | null;
  packName: string; packNameRu: string; bonus: string; bonusRu: string; perk: string; perkRu: string; keywords: string[]; composition: string; compositionRu: string;
  /** Кірмейтіні; ескі сервер бұл өрісті бермейді (undefined) — онда бос мәнін жібермейміз */
  excludes?: string; excludesRu?: string; excludesEn?: string;
  aboutEn?: unknown; compositionEn?: string; packNameEn?: string; bonusEn?: string; perkEn?: string; portion: { value: number; unit: string } | null; choices?: Choice[] | null;
  soldMonth: number; regularUnitPrice: number; validDays: number; photos: string[]; rules: OfferRules; sizes: { units: number; price: number; sold: number }[];
  stats: { sold: number; active: number; used: number; gross: number; revenue: number; series: { date: string; n: number }[]; growth: number | null };
}
export interface StaffRow { userId: string; name: string; username: string | null; photoUrl: string | null; role: Role; status: "active" | "pending"; branch: string | null; branchId: string | null; since: string; lastSeen: string | null }
export interface Paid { redemptionId: string; customer: string; title: string; units: number; left: number; total: number; amount?: number; venueAmount?: number; extra: number; at: string; ref: string | null; receiptId: string | null; cancelled: boolean }
export type QrState = { status: "waiting"; code: string; codeExp: string; expiresAt: string; payload: string; exp: number; ttl: number; units: number; extra: number; title: string | null; unitName: string | null } | { status: "paid"; paid: Paid } | { status: "expired"; reason?: string } | { status: "cancelled" };
export interface Branch { id: string; address: string; lat: number | null; lng: number | null; is247: boolean; hours: { days?: { on: boolean; open: string; close: string }[]; daily?: [string, string] } | null; holidays: { name: string; from: string; to: string; closed: boolean; open?: string; close?: string }[]; closedUntil: string | null; closedReason: string | null; /** Бір уақытқа неше клиент жазыла алады; null — әдепкі (шаштаразда 1, қалғанында шектеусіз) */ slotCapacity?: number | null; status: { open: boolean; kind: string; until: string | null; reason?: string | null } | string; today: number; cashiers: number }
export interface Review { id: string; stars: number; text: string | null; reply: string | null; repliedAt: string | null; at: string; customer: string; offer: string | null; branch: string | null }
export interface Complaint { id: string; status: "new" | "refunded" | "rejected" | string; text: string; reason: string | null; reply: string | null; at: string; decidedAt: string | null; customer: string; offer: string; usedAt: string | null; units: number; amount: number; dueAt: string }
export interface Prefs { newOrder?: boolean; daily?: boolean; newReview: boolean; paymentSent: boolean; orderFailed: boolean; offerEnding: boolean; pin: boolean }
export interface Profile { name: string; about: string; logoUrl: string | null; coverUrl: string | null; gallery: string[]; tags: string[] }
export interface Pulse { now: string; counts: { ordersOpen: number; offers?: number; reviewsUnanswered?: number; complaintsNew?: number; branches?: number; staff?: number }; newOrders?: { id: string; no: number; type: string; scheduledAt: string | null; createdAt: string; title: string; address: string }[] }
export interface InboxItem { id: string; kk: string; ru: string; en: string | null; start: string | null; url: string | null; read: boolean; at: string }
export interface VReportData {
  today: number; total: number; prevTotal: number | null; feePct: number; testMode: boolean;
  bars: { label: string; amount: number }[];
  days: { date: string; count: number; amount: number; status: "paid" | "pending" }[];
  money: { earned: number; paid: number; due: number; paidThrough: string | null };
  payouts: { id: string; amount: number; from: string; to: string; paidAt: string; ref: string | null }[];
  payees?: { name: string | null; iban4: string | null; branches: string[]; earned: number; paid: number; due: number; paidThrough: string | null }[];
}
export interface VInsights {
  period: string; days: number; feePct: number;
  customers: { buyers: number; buyersPrev: number | null; newBuyers: number; newPrev: number | null; returning: number; visitors: number; visitorsPrev: number | null; everBuyers: number; repeatRate: number | null };
  money: { packs: number; packsPrev: number | null; prepaid: number; prepaidPrev: number | null; liability: number; unitsLeft: number; activePacks: number; expiredUnits: number; expiredValue: number };
  rating: { all: number | null; reviews: number; period: number | null; periodReviews: number };
  offers: { id: string; title: string; packs: number; prepaid: number; uses: number; utilization: number | null; repeatRate: number | null }[];
  load: { hours: number[]; weekdays: number[]; total: number };
}
export interface IikoState { connected: boolean; keyOk: boolean; enabled: boolean; organizationId: string | null; paymentTypeId: string | null; paymentTypeKind: "External" | "Card";
  branches: { id: string; address: string; terminalGroupId: string | null }[]; offers: { id: string; title: string; status: string; productId: string | null; sizeId: string | null }[];
  queue: { kind: "order" | "redemption"; status: string; iikoStatus: string | null; lastError: string | null; createdAt: string }[] }
export interface IikoCatalog { organizationId?: string; organizations: { id: string; name: string }[]; terminalGroups: { id: string; name: string; address: string | null }[];
  paymentTypes: { id: string; name: string; kind: string; problem?: "payment_type_fiscal" | "payment_type_internal" | null }[]; menus: { id: string | number; name: string }[]; products: { productId: string; name: string; group: string; sizes: { sizeId: string | null; price: number | null }[] }[] }
export type Period = "week" | "month" | "all";

export const roleName = (r: Role) => (r === "owner" ? L("Иесі", "Владелец") : r === "manager" ? L("Басқарушы", "Управляющий") : L("Кассир", "Кассир"));

// ── Мен қай мекеменің қызметкерімін ──
let staff: StaffOf[] | null = null;
let complaintHours = 24;
let pickId: string | null = (() => { try { return localStorage.getItem("medeo_panel_venue"); } catch { return null; } })();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useStaffList = () => useSyncExternalStore(sub, () => staff);
export const useComplaintHours = () => useSyncExternalStore(sub, () => complaintHours);
export const usePickId = () => useSyncExternalStore(sub, () => pickId);
export function pickVenue(id: string | null) { pickId = id; try { if (id) localStorage.setItem("medeo_panel_venue", id); else localStorage.removeItem("medeo_panel_venue"); } catch { /* */ } emit(); }
export async function loadStaff() { const r = await api<{ staff: StaffOf[]; complaintHours?: number }>("/v1/venue/me"); staff = r.staff; if (typeof r.complaintHours === "number" && r.complaintHours > 0) complaintHours = r.complaintHours; emit(); return r.staff; }
export function resetStaff() { staff = null; emit(); }
export const activeOf = (list: StaffOf[] | null) => list?.filter((x) => x.status === "active") ?? [];
export function useCurrent(): StaffOf | null {
  const list = useStaffList(); const id = usePickId();
  const act = activeOf(list);
  return act.find((x) => x.venue.id === id) ?? (act.length === 1 ? act[0] : null);
}

const q = (o: Record<string, string | number | undefined | null>) => { const s = Object.entries(o).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&"); return s ? "?" + s : ""; };
export const V = {
  features: () => api<{ features?: Features }>("/v1/app/config").then((r) => r.features ?? {}),
  dashboard: (vid: string, branch?: string) => api<{ dashboard: Dashboard }>(`/v1/venue/${vid}/dashboard${q({ branch })}`).then((r) => r.dashboard),
  pulse: (vid: string, since?: string | null) => api<Pulse>(`/v1/venue/${vid}/pulse${q({ since })}`),
  inbox: (vid: string) => api<{ unread: number; items: InboxItem[] }>(`/v1/venue/${vid}/inbox`),
  readInbox: (vid: string, id?: string) => post(`/v1/venue/${vid}/inbox/read`, id ? { id } : {}),
  history: (vid: string, days: number, branch?: string) => api<{ summary: { count: number; amount?: number; refunds: number }; truncated?: boolean; items: Use[] }>(`/v1/venue/${vid}/history${q({ days, branch })}`),
  historyCsv: async (vid: string, days: number, branch?: string) => {
    const r = await api<Response>(`/v1/venue/${vid}/history.csv${q({ days, branch })}`, { raw: true });
    const blob = await r.blob(); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `medeo-history-${days}d.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  orders: (vid?: string) => api<{ orders: VOrder[] }>(`/v1/venue/orders${q({ venue: vid })}`).then((r) => r.orders),
  order: (vid: string, id: string) => api<{ order: VOrder & { amount?: number; venueAmount?: number } }>(`/v1/venue/${vid}/orders/${id}`).then((r) => r.order),
  setOrderStatus: (id: string, status: "accepted" | "ready" | "missed") => post(`/v1/venue/orders/${id}/status`, { status }),
  verify: (code: string, vid?: string) => post<{ order: { no: number; title: string; customer: string } }>("/v1/venue/orders/verify", { code, ...(vid ? { venueId: vid } : {}) }),
  offers: (vid: string) => api<{ offers: VOffer[] }>(`/v1/venue/${vid}/offers`).then((r) => r.offers),
  offer: (vid: string, id: string) => api<{ offer: OfferFull }>(`/v1/venue/${vid}/offers/${id}`).then((r) => r.offer),
  createOffer: (vid: string, body: object) => post<{ offer: { id: string; status: OfferStatus } }>(`/v1/venue/${vid}/offers`, body).then((r) => r.offer),
  updateOffer: (vid: string, id: string, body: object) => put<{ status: OfferStatus }>(`/v1/venue/${vid}/offers/${id}`, body),
  offerStatus: (vid: string, id: string, status: "active" | "paused") => post(`/v1/venue/${vid}/offers/${id}/status`, { status }),
  offerPrice: (vid: string, id: string, units: number, price: number, confirmDrop?: boolean) => post(`/v1/venue/${vid}/offers/${id}/price`, { units, price, ...(confirmDrop ? { confirmDrop } : {}) }),
  offerRemove: (vid: string, id: string) => post(`/v1/venue/${vid}/offers/${id}/remove`),
  media: async (vid: string, file: File, kind: "offer" | "logo" | "cover" | "gallery") => {
    const r = await api<{ url: string }>(`/v1/venue/${vid}/media?kind=${kind}`, { method: "POST", body: file, headers: { "Content-Type": file.type } });
    return r.url;
  },
  /** Жазылым суреті: сервер ережелер бойынша тексереді (docs/photo-requirements.md). Қабылданбаса ApiError.body.message {kk, ru} */
  offerPhoto: (vid: string, file: File, o: { consent: boolean; cover: boolean; title?: string; category?: string }) => {
    const q = new URLSearchParams({ kind: "offer", own: "1", real: "1", ...(o.consent ? { consent: "1" } : {}), ...(o.cover ? { cover: "1" } : {}), ...(o.title ? { title: o.title } : {}), ...(o.category ? { category: o.category } : {}) });
    return api<{ url: string; status: "accepted" | "fix" | "review"; warnings: { code: string; kk: string; ru: string }[] }>(`/v1/venue/${vid}/media?${q}`, { method: "POST", body: file, headers: { "Content-Type": file.type } });
  },
  report: (vid: string, period: Period) => api<{ report: VReportData }>(`/v1/venue/${vid}/report?period=${period}`).then((r) => r.report),
  insights: (vid: string, period: Period) => api<{ insights: VInsights }>(`/v1/venue/${vid}/insights?period=${period}`).then((r) => r.insights),
  qr: (branchId: string, offerId: string, units: number, extra: number) => post<{ session: { id: string; code: string; codeExp: string; expiresAt: string; payload: string; exp: number } }>("/v1/venue/qr", { branchId, offerId, units, extra }).then((r) => r.session),
  qrState: (id: string) => api<QrState>(`/v1/venue/qr/${id}`),
  qrCancel: (id: string) => post(`/v1/venue/qr/${id}/cancel`),
  cancelUse: (id: string) => post<{ returned: number }>(`/v1/venue/redemptions/${id}/cancel`),
  /** Шақыру коды: өтініш иесіне барады, ол растағанша status — pending */
  join: (code: string) => post<{ venue: string; role: Role; status: "active" | "pending" }>("/v1/venue/join", { code }),
  suggestCategory: (vid: string, body: { title: string; packName?: string; composition?: string; about?: string }) => post<{ category: string; confidence: number; top: { category: string; p: number }[] }>(`/v1/venue/${vid}/offers/suggest-category`, body),
  staff: (vid: string) => api<{ me: string; staff: StaffRow[] }>(`/v1/venue/${vid}/staff`),
  approve: (vid: string, uid: string) => post(`/v1/venue/${vid}/staff/${uid}/approve`),
  removeStaff: (vid: string, uid: string) => post(`/v1/venue/${vid}/staff/${uid}/remove`),
  moveBranch: (vid: string, uid: string, branchId: string | null) => post(`/v1/venue/${vid}/staff/${uid}/branch`, { branchId }),
  invite: (vid: string) => api<{ invite: { code: string; expiresAt: string; link: string } | null }>(`/v1/venue/${vid}/invite`).then((r) => r.invite),
  newInvite: (vid: string, role: "cashier" | "manager", branchId?: string) => post<{ code: string; expiresAt: string; link: string }>(`/v1/venue/${vid}/invites`, branchId ? { role, branchId } : { role }),
  branches: (vid: string) => api<{ today: number; branches: Branch[] }>(`/v1/venue/${vid}/branches`),
  addBranch: (vid: string, address: string) => post<{ id: string }>(`/v1/venue/${vid}/branches`, { address }),
  /** plans — жаңа уақытта жабық болып қалған жоспарлар саны: клиенттеріне хабар барды */
  saveBranch: (vid: string, id: string, body: object) => put<{ plans?: number }>(`/v1/venue/${vid}/branches/${id}`, body),
  closeBranch: (vid: string, id: string, f: "1h" | "3h" | "today" | "tomorrow", reason: string) => post<{ plans?: number }>(`/v1/venue/${vid}/branches/${id}/close`, { for: f, reason }),
  openBranch: (vid: string, id: string) => post(`/v1/venue/${vid}/branches/${id}/open`),
  removeBranch: (vid: string, id: string) => post<{ plans?: number }>(`/v1/venue/${vid}/branches/${id}/remove`),
  reviews: (vid: string, filter: "all" | "noreply" | "low") => api<{ summary: { avg: number | null; count: number; dist: number[]; noReply: number }; items: Review[] }>(`/v1/venue/${vid}/reviews?filter=${filter}`),
  reply: (vid: string, id: string, text: string) => post(`/v1/venue/${vid}/reviews/${id}/reply`, { text }),
  complaints: (vid: string) => api<{ complaints: Complaint[] }>(`/v1/venue/${vid}/complaints`).then((r) => r.complaints),
  resolve: (vid: string, id: string, action: "refund" | "reject", reply: string) => post<{ returned: number }>(`/v1/venue/${vid}/complaints/${id}/resolve`, { action, reply }),
  profile: (vid: string) => api<{ profile: Profile }>(`/v1/venue/${vid}/profile`).then((r) => r.profile),
  saveProfile: (vid: string, p: Omit<Profile, "name">) => put(`/v1/venue/${vid}/profile`, p),
  prefs: (vid: string) => api<{ prefs: Prefs }>(`/v1/venue/${vid}/prefs`).then((r) => r.prefs),
  savePrefs: (vid: string, p: Prefs) => put(`/v1/venue/${vid}/prefs`, p),
  iiko: (vid: string) => api<IikoState>(`/v1/venue/${vid}/iiko`),
  iikoKey: (vid: string, apiKey: string) => post<{ organizations: { id: string; name: string }[] }>(`/v1/venue/${vid}/iiko/key`, { apiKey }),
  iikoCatalog: (vid: string, org?: string, menu?: string) => api<IikoCatalog>(`/v1/venue/${vid}/iiko/catalog${q({ org, menu })}`),
  iikoSave: (vid: string, body: object) => post(`/v1/venue/${vid}/iiko/settings`, body),
  iikoRetry: (vid: string) => post<{ requeued: number }>(`/v1/venue/${vid}/iiko/retry`),
  iikoDisconnect: (vid: string) => post(`/v1/venue/${vid}/iiko/disconnect`),
  pause: (vid: string, on: boolean) => post<{ paused: boolean; offers: number }>(`/v1/venue/${vid}/pause`, { on }),
};
export const apiBase = API_BASE;
export const hasSession = () => !!session();

// ── Деректі алу: беттер арасында кэш (бұрынғысы бірден көрінеді, жаңасы фонда келеді) ──
const cache = new Map<string, unknown>();
export function useData<T>(key: string | null, fetcher: () => Promise<T>): { data: T | null; error: unknown; loading: boolean; reload: () => Promise<void>; set: (v: T) => void } {
  const [data, setData] = useState<T | null>(() => (key && cache.has(key) ? (cache.get(key) as T) : null));
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const keyRef = useRef(key); keyRef.current = key;
  const fRef = useRef(fetcher); fRef.current = fetcher;
  const reload = useCallback(async () => {
    const k = keyRef.current; if (!k) return;
    setLoading(true);
    try { const v = await fRef.current(); cache.set(k, v); if (keyRef.current === k) { setData(v); setError(null); } }
    catch (e) { if (keyRef.current === k) { if (e instanceof ApiError && e.status === 403) { cache.delete(k); setData(null); } setError(e); } }
    finally { if (keyRef.current === k) setLoading(false); }
  }, []);
  const set = useCallback((v: T) => { if (keyRef.current) cache.set(keyRef.current, v); setData(v); }, []);
  useEffect(() => { if (!key) return; setData(cache.has(key) ? (cache.get(key) as T) : null); setError(null); void reload(); }, [key, reload]);
  return { data, error, loading, reload, set };
}
export const clearCache = () => cache.clear();
onForbidden(() => { clearCache(); void loadStaff().catch(() => null); });

// ── Пішімдеу (Алматы уақыты) ──
const tz = { timeZone: "Asia/Almaty" } as const;
export const money = (n: number) => Math.round(n).toLocaleString("ru-RU").replace(/[ ,]/g, " ") + " ₸";
export const num = (n: number) => Math.round(n).toLocaleString("ru-RU").replace(/[ ,]/g, " ");
export const hm = (d: string) => new Date(d).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", ...tz });
const MON_KK = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
const MON_RU = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const local = (d: string | Date) => new Date(new Date(d).toLocaleString("en-US", tz));
export const dayMonth = (d: string | Date) => { const x = local(d); return `${x.getDate()} ${(getLang() === "ru" ? MON_RU : MON_KK)[x.getMonth()]}`; };
export const dayKey = (d: string | Date) => new Date(d).toLocaleDateString("sv-SE", tz);
export const isToday = (d: string) => dayKey(d) === dayKey(new Date());
export const when = (d: string) => (isToday(d) ? L("Бүгін", "Сегодня") + ", " + hm(d) : dayMonth(d) + ", " + hm(d));
export const pct = (a: number, b: number | null | undefined) => (b ? Math.round(((a - b) / b) * 100) : null);
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join("") || "?";
export const ago = (d: string | null) => {
  if (!d) return "—";
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 2) return L("қазір", "сейчас");
  if (m < 60) return L(`${m} мин бұрын`, `${m} мин назад`);
  const h = Math.round(m / 60); if (h < 24) return L(`${h} сағ бұрын`, `${h} ч назад`);
  return dayMonth(d);
};
