// Басқару API: әр бөлімнің жауап пішіні (backend/src/routes/admin.ts) және шақырулар.
import { A, post, put } from "./api";

export type Period = "today" | "7" | "30" | "all";
export interface Attention { apps: number; oldest: string | null; offers_new: number; offers_changed: number; complaints: number; photos: number; due_today: number; failed: number; grace: number; sold: number; refund_failed: number; app_errors: number; fiscal_problems: number; tickAt: string | null; fiscalAlert: string | null }
export interface FeedItem { kind: "buy" | "use" | "plan" | "order" | "gift" | "complaint"; at: string; who: string; title: string; venue: string; amount: number; units: number }
export interface Pulse { sales: number; salesGrowth: number | null; fee: number; feeGrowth: number | null; packs: number; packsDelta: number; units: number; unitsGrowth: number | null; clients: number; clientsDelta: number; venuesActive: number; venuesTotal: number; venuesPaused: number; week: { d: string; sales: number }[]; weekTotal: number; feed: FeedItem[] }
export interface Funnel { days: number; funnel: { opened: number; viewed: number; started: number; bought: number; used: number; repeat: number }; top: { slug: string; title: string; viewers: number; buyers: number; check?: boolean }[]; lines?: { maxConv: number; minViews: number } }
export interface Retention { firstUseHours: number | null; firstUseShare: number | null; repeatShare: number | null; buyers: number; ltv: number | null; renewOff: { reason: string; n: number }[] }
export interface VenueRow { id: string; name: string; kind: string; kindName: string; city: string; status: "active" | "paused" | "closed"; rating: number | null; reviews: number; created_at: string; branches: number; sales30: number }
export interface AppRow { id: string; name: string; kind: string; kindName: string; bin: string | null; submitted_at: string }
export interface VenueFull {
  id: string; name: string; kind: string; kindName: string; city: string; status: "active" | "paused" | "closed"; statusNote: string | null; createdAt: string; rating: number | null; reviews: number;
  feePct: number; autoFeePct?: number | null; feeCustom: boolean; sales30: number; salesGrowth: number | null; fee30: number; complaintShare: number; branches: number; offers: number; team: number; complaints: number; notes: number; activePacks: number;
  burnShare: number; burnAvg: number; refused30: number; eligible8: boolean; outstanding: number; liabilityCap: number | null; monthlyRevenue: number | null; capCustom: boolean;
}
export interface Note { id: string; text: string; at: string; author: string }
export interface Payee { id: string; legalName: string; bin: string | null; iban: string | null; bank: string | null; contractNo: string | null; isMain: boolean }
export interface PayoutRow { id: string; amount: number; from: string; to: string; paidAt: string; ref: string | null; note: string | null; payeeId: string | null }
export interface Suggest { from: string | null; to: string; amount: number }
export interface Balance { earned: number; paid: number; due: number; paidThrough: string | null }
export interface PayGroup { payee: Payee | null; branches: { id: string; address: string }[]; earned: number; paid: number; due: number; paidThrough: string | null; suggest: Suggest | null; remainder?: Suggest | null }
export interface Sticker { id: string; address: string; active: boolean; code: string; scans30: number; uses30: number; url: string }
export interface Application { id: string; status: string; name: string; kind: string; kindName: string; legal_name: string | null; submitted_at: string | null; decided_at: string | null; note: string | null; form: string }
export interface AppFull { id: string; status: string; note: string | null; submittedAt: string | null; venueId: string | null; data: Record<string, unknown> & { name?: string; kindName: string; bank: string | null; posName: string | null }; docs: { id: string; kind: string; file_name: string; mime: string; size: number }[]; admission: { ok: boolean; checks: { key: string; label: string; ok: boolean; value?: unknown }[] } }
export interface OfferRow { id: string; title: string; units: number; unitName: string; price: number; regular: number; discount: number; unitPrice: number; status: string; venue: string; venueId: string; kind: string; sold: number; isNew: boolean; reviewNote: { text: string; field: string } | null; photos: number; validDays: number; createdAt: string }
export interface OfferFull extends OfferRow {
  about: string; photosList: string[] | null; regularUnitPrice: number; kindName: string;
  sizes?: { units: number; price: number }[] | null;
  venueBranches?: { id: string; address: string; active: boolean }[];
  client?: {
    title: string; titleRu: string | null; titleEn: string | null;
    details: Record<string, unknown> | null;
    rules: Record<string, unknown> | null;
    sizes: { units: number; price: number }[] | null;
    limit: { monthly: number | null; left?: number | null; perUser: number | null } | null;
    saleUntil: string | null;
  };
  checks: { t: string; sub: string; s: "ok" | "check" | "fail" }[];
}
export interface PackRow { id: string; ref: string; title: string; kind: string; left: number; total: number; validUntil: string; status: string; customer: string; venue: string; daysLeft: number }
export interface PackFull { id: string; ref: string; title: string; unitName: string; units: number; left: number; total: number; validUntil: string; status: string; userId?: string; hasPin?: boolean; customer: string; venue: string; venueId: string; unitPrice: number; pricePaid: number; createdAt: string; method: string | null;
  timeline: { type: string; at: string; units: number; redemptionId: string | null; cancelled: boolean; address: string | null; cashier: string | null; venueAmount: number | null; fee: number | null; days: number | null }[] }
export interface MoneyOv { sales: number; salesGrowth: number | null; fee: number; feeGrowth: number | null; venue: number; uses: number; balance: number; payments: number; refunds: number; expired: number; burned?: number; testMode?: boolean }
export interface Payment { id: string; amount: number; status: string; method: string | null; at: string; customer: string; title: string }
export interface Settlement { id: string; name: string; status: string; fee: number; uses: number; amount: number; gross: number }
export interface Refund { id: string; units: number; at: string; customer: string; title: string; venue: string; amount: number; why: string; platform: boolean }
export interface FailedRefund { id: string; amount: number; status: string; reason: string | null; at: string | null; hasPendingPack?: boolean; customer: string }
export interface ComplaintRow { id: string; no: number; status: string; reason: string; at: string; customer: string; offer: string; venue: string; hoursLeft: number }
export interface ComplaintFull { id: string; no: number; status: string; reason: string; text: string | null; reply: string | null; byAdmin: boolean; at: string; decidedAt: string | null; customer: string; userId: string; clientPacks: number; firstComplaint: boolean; packId: string; offer: string; venue: string; venueId: string; usedAt: string | null; units: number; cashier: string | null; amount: number }
/** Қосымша мүмкіндіктер (settings.features): бес қосқыш, PIN-мен ауысады. Мән келмесе — өшірулі */
export type FeatureKey = "gifts" | "bonus" | "extendPaid" | "extendFree" | "installment";
export interface Settings { features?: Record<FeatureKey, boolean>; maintenance: boolean; maintenanceText: string; moderation: boolean; graceDays: number; complaintHours: number; maxDiscount: number; offPeakMaxDiscount?: number; refusedPauseAt: number; [k: string]: unknown }
export type Prefs = Record<"complaint" | "payFail" | "pos" | "priceDrop" | "application" | "moderation" | "daily" | "weekly" | "quiet", boolean>;
export interface LogRow { id: string; action: string; target: string; at: string; author: string; venueId?: string | null }
export interface FinEntry { id: string; kind: "marketing" | "cost" | "cash"; category: string; amount: number; day: string; note: string | null; at: string }
export interface AppError { msg: string; n: number; users: number; last_at: string; route: string | null; ver: string | null; platform: string | null }

export interface PhotoReview { id: string; url: string; status: string; at: string; decidedAt: string | null; venueId: string | null; venue: string | null; kind: string | null; offer: string | null; reasons: { code: string; kk: string; ru: string }[] }
export const Adm = {
  pulse: (p: Period) => A<{ pulse: Pulse; attention: Attention }>(`/pulse?period=${p}`),
  attention: () => A<{ attention: Attention }>("/attention").then((r) => r.attention),
  funnel: (days: number) => A<Funnel>(`/funnel?days=${days}`),
  retention: () => A<{ retention: Retention }>("/retention").then((r) => r.retention),
  metrics: (days: number) => A<{ metrics: Record<string, unknown> }>(`/metrics?days=${days}`).then((r) => r.metrics),
  pilot: (days: number) => A<{ pilot: Record<string, unknown> }>(`/pilot?days=${days}`).then((r) => r.pilot),
  errors: () => A<{ day: number; dayUsers: number; items: AppError[] }>("/errors"),
  posStats: () => A<{ total: number; items: { pos: string; name: string; n: number }[] }>("/pos-stats"),
  finance: () => A<{ entries: FinEntry[] }>("/finance").then((r) => r.entries),
  addFinance: (b: { kind: string; category: string; amount: number; day: string; note?: string }) => post("/finance", b),
  delFinance: (id: string, pin: string) => post(`/finance/${id}/delete`, { pin }),

  venues: (q = "") => A<{ venues: VenueRow[]; applications: AppRow[] }>(`/venues?q=${encodeURIComponent(q)}`),
  venue: (id: string) => A<{ venue: VenueFull }>(`/venues/${id}`).then((r) => r.venue),
  setFee: (id: string, feePct: 8 | 10 | null, pin: string) => post(`/venues/${id}/fee`, { feePct, pin }),
  setStatus: (id: string, status: "active" | "paused" | "closed", reason: string, pin: string) => post(`/venues/${id}/status`, { status, reason, pin }),
  setRisk: (id: string, monthlyRevenue: number | null, liabilityCap: number | null, pin: string) => post(`/venues/${id}/risk`, { monthlyRevenue, liabilityCap, pin }),
  message: (id: string, text: string) => post<{ ok: true; sent: number }>(`/venues/${id}/message`, { text }),
  notes: (id: string) => A<{ notes: Note[] }>(`/venues/${id}/notes`).then((r) => r.notes),
  addNote: (id: string, text: string) => post(`/venues/${id}/notes`, { text }),
  payouts: (id: string) => A<{ balance: Balance; payouts: PayoutRow[]; suggest: Suggest | null; groups: PayGroup[] }>(`/venues/${id}/payouts`),
  addPayout: (id: string, b: { amount: number; from: string; to: string; paidAt: string; ref?: string; note?: string; payeeId?: string; remainder?: boolean; pin: string }) => post(`/venues/${id}/payouts`, b),
  delPayout: (id: string, pid: string, pin: string) => post(`/venues/${id}/payouts/${pid}/delete`, { pin }),
  payees: (id: string) => A<{ payees: Payee[]; branches: { id: string; address: string; payeeId: string | null; active: boolean }[] }>(`/venues/${id}/payees`),
  savePayee: (id: string, b: { id?: string; legalName: string; bin?: string; iban?: string; contractNo?: string; isMain?: boolean; branchIds: string[]; pin: string }) => post(`/venues/${id}/payees`, b),
  delPayee: (id: string, pid: string, pin: string) => post(`/venues/${id}/payees/${pid}/delete`, { pin }),
  branches: (id: string) => A<{ branches: { id: string; address: string; active: boolean; is_247: boolean; closed_until: string | null }[] }>(`/venues/${id}/branches`).then((r) => r.branches),
  team: (id: string) => A<{ team: { first_name: string; last_name: string | null; username: string | null; role: string; status: string }[] }>(`/venues/${id}/team`).then((r) => r.team),
  stickers: (id: string) => A<{ venue: { id: string; name: string; enabled: boolean }; branches: Sticker[] }>(`/venues/${id}/stickers`),
  setStickers: (id: string, enabled: boolean) => post(`/venues/${id}/stickers`, { enabled }),

  applications: (status: string) => A<{ counts: { review: number; need_info: number; rejected: number }; applications: Application[] }>(`/applications?status=${status}`),
  application: (id: string) => A<{ application: AppFull }>(`/applications/${id}`).then((r) => r.application),
  approve: (id: string, override?: string) => post<{ ok: true; venueId: string }>(`/applications/${id}/approve`, override ? { override: true, reason: override } : {}),
  returnApp: (id: string, status: "need_info" | "rejected", reason: string, note: string) => post(`/applications/${id}/return`, { status, reason, note }),
  docLink: (id: string) => A<{ url: string }>(`/docs/${id}/link`).then((r) => r.url),

  offers: (tab: string, q = "", venue = "") => A<{ counts: { queue: number; active: number; stopped: number }; offers: OfferRow[] }>(`/offers?tab=${tab}&q=${encodeURIComponent(q)}&venue=${venue}`),
  offer: (id: string) => A<{ offer: OfferFull }>(`/offers/${id}`).then((r) => r.offer),
  approveOffer: (id: string) => post(`/offers/${id}/approve`),
  fixOffer: (id: string, field: string, text: string, reject?: boolean) => post(`/offers/${id}/fix`, { field, text, reject }),
  stopOffer: (id: string, reason: string, pin: string) => post(`/offers/${id}/stop`, { reason, pin }),
  resumeOffer: (id: string, pin: string) => post(`/offers/${id}/resume`, { pin }),

  packs: (tab: string, q = "") => A<{ counts: { active: number; expiring: number; grace: number }; packs: PackRow[] }>(`/packs?tab=${tab}&q=${encodeURIComponent(q)}`),
  pack: (id: string) => A<{ pack: PackFull }>(`/packs/${id}`).then((r) => r.pack),
  extend: (id: string, days: number, reason: string, pin: string) => post(`/packs/${id}/extend`, { days, reason, pin }),
  bonus: (id: string, amount: number, reason: string, pin: string) => post(`/packs/${id}/bonus`, { amount, reason, pin }),
  refundUse: (id: string, reason: string, pin: string, redemptionId?: string) => post<{ ok: true; returned: number }>(`/packs/${id}/refund-use`, { reason, pin, ...(redemptionId ? { redemptionId } : {}) }),
  resetUserPin: (userId: string, reason: string, pin: string) => post<{ ok: true }>(`/users/${userId}/reset-pin`, { reason, pin }),

  money: (p: Period) => A<{ money: MoneyOv }>(`/money?period=${p}`).then((r) => r.money),
  payments: (tab: string) => A<{ counts: { failed: number }; payments: Payment[] }>(`/payments?tab=${tab}`),
  settlements: (month: string) => A<{ month: string; venues: Settlement[] }>(`/settlements?month=${month}`),
  refunds: () => A<{ refunds: Refund[] }>("/refunds").then((r) => r.refunds),
  failedRefunds: () => A<{ refunds: FailedRefund[] }>("/refunds/failed").then((r) => r.refunds),
  retryRefund: (id: string, pin: string) => post<{ ok: boolean; refundStatus: string }>(`/payments/${id}/refund-retry`, { pin }),
  rollbackRefund: (id: string, pin: string) => post<{ ok: true }>(`/payments/${id}/refund-rollback`, { pin }),

  photoReviews: (tab: string) => A<{ counts: { pending: number }; photos: PhotoReview[] }>(`/photo-reviews?tab=${tab}`),
  decidePhoto: (id: string, action: "approve" | "remove") => post<{ ok: true }>(`/photo-reviews/${id}/decide`, { action }),
  complaints: (tab: string, venue = "") => A<{ counts: { new: number; review: number; avgMin: number | null; repeat: number }; complaintHours?: number; complaints: ComplaintRow[] }>(`/complaints?tab=${tab}&venue=${venue}`),
  complaint: (id: string) => A<{ complaint: ComplaintFull }>(`/complaints/${id}`).then((r) => r.complaint),
  decide: (id: string, side: "client" | "venue" | "partial", reply: string) => post<{ ok: true; returned: number }>(`/complaints/${id}/decide`, { side, reply }),

  settings: () => A<{ settings: Settings; defaults: Settings; feePct: number; paymentsMode: string }>("/settings"),
  setSetting: (key: string, value: boolean | number | string, pin: string) => post("/settings", { key, value, pin }),
  setFeature: (key: FeatureKey, on: boolean, pin: string) => post<{ ok: true; features: Record<FeatureKey, boolean> }>("/features", { key, on, pin }),
  prefs: () => A<{ prefs: Prefs }>("/prefs").then((r) => r.prefs),
  savePrefs: (p: Prefs) => put("/prefs", p),
  log: (venue = "") => A<{ log: LogRow[] }>(venue ? `/log?venue=${encodeURIComponent(venue)}` : "/log").then((r) => r.log),
  pinChange: (pin: string, oldPin?: string) => post<{ ok: true; token?: string; webToken?: string }>("/pin/change", oldPin ? { pin, oldPin } : { pin }),
};
