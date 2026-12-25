// Клиенттің пакеттері және оларды қолдану (backend: purchases.ts, usage.ts, b4.ts, me-extra.ts).
// • GET /v1/packs — пакеттер (белсенді / біткен / мерзімі өткен), бағалау күйі (rated, usedAt), ұзарту қоры (extendLeft)
// • GET /v1/packs/:id/events — пакет тарихы (Figma 11 «Пайдалану тарихы»)
// • GET /v1/orders — тапсырыстар мен жоспарлар (Figma 05 «Тапсырыстар», 16)
// • GET /v1/me/history — қолданулар тарихы (Figma 05 «Тарих»)
// • POST /v1/qr/resolve → /v1/redeem (кассадағы QR), /v1/qr/code (4 таңбалы код), /v1/orders (қазір / жоспар), /v1/orders/:id/cancel
// • POST /v1/ratings, /v1/packs/:id/refund, /v1/packs/:id/extend
// PIN: PIN қойған клиентте жұмсау әрекеттері X-Pin-Token сұрайды (pin_required) — PinSheet арқылы /v1/me/pin/verify.
// Мерзімі жақын (≤ 3 күн) — «soon».
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api, NetworkError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useFeature } from '@/lib/features';

import type { OfferChoice } from '@/catalog/types';

import { lastPacks, readPacks, savePacks } from './cache';
import type { Holiday, OffPeak } from './hours';

export type PackOfferMeta = {
  title: string; titleRu?: string | null; titleEn?: string | null;
  packName?: string | null; packNameRu?: string | null; packNameEn?: string | null;
  choices?: OfferChoice[] | null; portion?: { value?: number; unit?: string } | null;
  kind: 'food' | 'coffee' | 'hair'; unitName: string; photo?: string | null; price: number; regularUnitPrice?: number;
  status: string; planOnly?: boolean; preorder?: boolean; extend?: boolean;
  venueSlug: string; venueName: string; venueCity?: string; venueStatus?: string;
};
export type Pack = {
  id: string; offerSlug: string; unitsTotal: number; unitsLeft: number; pricePaid: number; valueTotal?: number; validUntil: string;
  status: 'active' | 'used' | 'expired' | 'refunding'; source: string; createdAt: string;
  freeExtendUsed?: boolean; autoRenew?: boolean; extendLeft?: number;
  carriedIn?: number; autoRenewCard?: { id: string; brand: string; last4: string } | null; autoRenewPrice?: number | null;
  receipt?: { id: string; no: string } | null; rated?: number | null; usedAt?: string | null;
  /** Мерзімі өткен бірлік не болады: none — күйеді, venue / any — Medeo бонусына айналады (сатып алғандағы шарт) */
  bonusScope?: 'none' | 'venue' | 'any'; /** күйген бірлік саны */ burned?: number; /** қайта алу дәл қазір жабық (ұсыныс жабылған, шегі толған) */ rebuyClosed?: boolean;
  /** Бос сағатпен алынған пакет: тек осы терезеде, тек жоспармен (сатып алғандағы шарт) */ offPeak?: OffPeak | null;
  /** Пакеттің өз ұсыныс/мекеме дерегі (паузадағы не жабылған ұсыныстар үшін) */ offer?: PackOfferMeta;
};
export type PackEvent = { id: string; type: string; units: number; at: string; price: number | null; days: number | null; orderNo: number | null; scheduledAt: string | null; via: string | null };
export type Order = {
  id: string; no: number; type: 'now' | 'plan'; packId: string; branchId: string; scheduledAt: string | null; code: string; courier: boolean;
  status: 'sent' | 'accepted' | 'ready' | 'done' | 'missed' | 'cancelled' | 'failed'; createdAt: string;
  title?: string; titleRu?: string | null; titleEn?: string | null; offerSlug?: string; venue?: string; venueSlug?: string; kind?: string; address?: string; choice?: Record<string, string> | null;
  /** Мекеме жоспарланған уақытты жауып тастады: 2 сағат ережесінсіз тегін ауыстыруға не бас тартуға болады */ closed?: boolean;
};
export type HistoryItem = { id: string; type: 'qr' | 'order'; at: string; units: number; title: string; venue: string; kind: string; address: string; saved: number; cancelled: boolean; receiptNo: string | null; packId?: string; offerSlug?: string };
export type Branch = { id: string; address: string; lat: number | null; lng: number | null; phone: string | null; open: boolean; orderOpen?: boolean; durationMin?: number; kind: string; until: string | null; today: string | null; hours: unknown;
  /** Жоспарлауға: мереке күндері, уақытша жабық болса — қашанға дейін, орын қалмаған уақыттар (ISO) */ holidays?: Holiday[] | null; closedUntil?: string | null; busy?: string[] | null };

export const SOON_DAYS = 3;
/** Басты беттегі сақина мен «Пакеттерім» шкаласының түсі қалған уақытына қарай ауысады (Патша, 2026-12-25). Шектері — біздің әдепкі ұсыныс:
 *  7 күннен көп — жасыл, 4–7 күн — сары, 3 күн не аз — қызыл */
export const MID_DAYS = 7;
export const ringTone = (days: number): 'ringOk' | 'ringMid' | 'ringLow' => (days <= SOON_DAYS ? 'ringLow' : days <= MID_DAYS ? 'ringMid' : 'ringOk');
/** Басты беттегі пакет карточкасы мен «Пакеттерімдегі» күн белгісі мерзімінің түсіне боялады: ашық фон + сол түстің қою жазуы (Патша, 2026-12-26) */
export const RING_CARD = {
  ringOk: { bg: 'ringOkSoft', ink: 'success' },
  ringMid: { bg: 'ringMidSoft', ink: 'yellowInk' },
  ringLow: { bg: 'ringLowSoft', ink: 'dDanger' },
} as const;
export const daysLeft = (validUntil: string, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(validUntil) - now) / 86_400_000));

/** expired — мерзімі өтті, қалдығын көшіруге әлі болады; closed — көшіру мерзімі де өтті, пакет жабылды; refunding — банк қайтаруы өңделуде */
export type PackState = 'active' | 'soon' | 'used' | 'expired' | 'closed' | 'refunding';
export function packState(p: Pack, now = Date.now()): PackState {
  if (p.status === 'refunding') return 'refunding';
  if (p.status === 'expired' || Date.parse(p.validUntil) <= now) {
    if (p.unitsLeft > 0) return carryOpen(p, now) ? 'expired' : 'closed';
    return p.status === 'expired' ? 'closed' : 'used'; // толық қолданылған пакет — «used» күйінде
  }
  if (p.unitsLeft < 1 || p.status === 'used') return 'used';
  return daysLeft(p.validUntil, now) <= SOON_DAYS ? 'soon' : 'active';
}
/** Ақшаны қайтару (Figma 11 К4): бірде-бір бірлік жұмсалмаса, сатып алғаннан 14 күн ішінде */
export const canRefund = (p: Pack, now = Date.now()) => p.status === 'active' && p.unitsLeft === p.unitsTotal && p.source !== 'gift' && now - Date.parse(p.createdAt) < 14 * 86_400_000;
/** Мерзімі өткен пакеттің қалдығы 3 күн ішінде қайта алғанда жаңасына көшеді (CARRY_DAYS) */
export const carryOpen = (p: Pack, now = Date.now()) => p.status !== 'refunding' && p.unitsLeft > 0 && now - Date.parse(p.validUntil) <= 3 * 86_400_000;
/** Қайта алса, жаңа пакетке көшетін бірлік (сервердің ережесі): тек бірдей бос-сағат режимінде (#22c) */
export const carryUnits = (list: Pack[] | undefined, offerSlug: string, fromPackId?: string, now = Date.now(), targetOffPeak = false) => (list ?? [])
  .filter((p) => p.offerSlug === offerSlug && carryOpen(p, now) && Boolean(p.offPeak) === Boolean(targetOffPeak) && (p.id === fromPackId || Date.parse(p.validUntil) <= now))
  .reduce((a, p) => a + p.unitsLeft, 0);
/** Күйген бірлік: сервер жазғаны не жабылған, бірақ серверде әлі есептелмеген қалдық (шарты «күйеді» болса) */
export const burnedUnits = (p: Pack) => p.burned || (p.bonusScope === 'none' ? p.unitsLeft : 0);

export function usePacks() {
  const { status } = useAuth();
  return useQuery({
    queryKey: ['packs'],
    // Duet 2 · 25 «Интернет жоқ»: «Сатып алған пакеттеріңіз … интернетсіз де ашылады» — соңғы тізім телефонда сақталады
    // (шыққанда өшеді: prefs.clearPersonal), желі жоқ болса сол көрсетіледі.
    queryFn: async () => {
      try {
        const r = await api.get<{ packs: Pack[] }>('/v1/packs');
        savePacks(r.packs);
        return r.packs;
      } catch (e) {
        const l = e instanceof NetworkError ? await readPacks() : undefined;
        if (l) return l;
        throw e;
      }
    },
    enabled: status === 'signedIn',
    staleTime: 30_000,
    placeholderData: () => (status === 'signedIn' ? lastPacks() : undefined), // ашылғанда бірден соңғы тізім, жаңасы фонда
  });
}

export function activePacks(list: Pack[] | undefined, now = Date.now()) {
  return (list ?? [])
    .filter((p) => p.status === 'active' && p.unitsLeft > 0 && Date.parse(p.validUntil) > now)
    .sort((a, b) => Date.parse(a.validUntil) - Date.parse(b.validUntil));
}

export function usePackEvents(id: string | undefined) {
  const { status } = useAuth();
  return useQuery({ queryKey: ['pack-events', id], queryFn: () => api.get<{ events: PackEvent[] }>(`/v1/packs/${encodeURIComponent(id!)}/events`).then((r) => r.events), enabled: status === 'signedIn' && Boolean(id), staleTime: 15_000 });
}

/** Тапсырыстар: белсенді тапсырыс бар кезде 5 с сайын жаңарады (мекеме «Қабылдады» / «Дайын» басқанда). activeId — ашық билет беті */
export function useOrders(activeId?: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: ['orders'],
    queryFn: () => api.get<{ orders: Order[] }>('/v1/orders').then((r) => r.orders),
    enabled: status === 'signedIn',
    staleTime: 10_000,
    refetchInterval: (q) => {
      const list = q.state.data;
      if (!list) return false;
      const now = Date.now();
      const hasLiveNow = list.some((o) => o.type === 'now' && ['sent', 'accepted', 'ready'].includes(o.status) && now - Date.parse(o.createdAt) < 6 * 3600_000);
      const hasActive = Boolean(activeId && list.some((o) => o.id === activeId && ['sent', 'accepted', 'ready'].includes(o.status)));
      return hasLiveNow || hasActive ? 5000 : false;
    },
  });
}
export const liveOrder = (o: Order, now = Date.now()) =>
  (o.type === 'now' && ['sent', 'accepted', 'ready'].includes(o.status) && now - Date.parse(o.createdAt) < 6 * 3600_000)
  || (o.type === 'plan' && ['sent', 'accepted', 'ready'].includes(o.status) && o.scheduledAt !== null && Date.parse(o.scheduledAt) > now - 2 * 3600_000);

export function useHistory() {
  const { status } = useAuth();
  return useQuery({ queryKey: ['history'], queryFn: () => api.get<{ items: HistoryItem[] }>('/v1/me/history?limit=30').then((r) => r.items), enabled: status === 'signedIn', staleTime: 30_000 });
}

export function useBonusBalance() {
  const { status } = useAuth();
  const has = useFeature('bonus');
  return useQuery({ queryKey: ['bonus', 'balance', has], queryFn: () => api.get<{ balance: number }>('/v1/bonus').then((r) => r.balance), enabled: status === 'signedIn' && has, staleTime: 60_000 });
}

/** move — ауыстырылып жатқан жоспар: оның өз орны «бос емес» болып көрінбейді */
export function usePackBranches(id: string | undefined, move?: string) {
  const { status } = useAuth();
  return useQuery({ queryKey: ['pack-branches', id, move ?? ''], queryFn: () => api.get<{ branches: Branch[] }>(`/v1/packs/${encodeURIComponent(id!)}/branches${move ? `?move=${encodeURIComponent(move)}` : ''}`).then((r) => r.branches), enabled: status === 'signedIn' && Boolean(id), staleTime: 60_000 });
}

// ── PIN токені ──
let pinToken: { v: string; at: number } | null = null;
export const setPinToken = (v: string) => { pinToken = { v, at: Date.now() }; };
export const clearPinToken = () => { pinToken = null; };
export const pinHeaders = (): Record<string, string> => (pinToken && Date.now() - pinToken.at < 150_000 /* сервер 3 мин (H5 · A7) */ ? { 'X-Pin-Token': pinToken.v } : {});
export const verifyPin = (pin: string) => api.post<{ pinToken: string }>('/v1/me/pin/verify', { pin }).then((r) => { setPinToken(r.pinToken); return true; });

export const newKey = () => `app-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export type QrInfo = { kind: 'dynamic' | 'static' | 'amount'; sticker: boolean; venue: { slug: string; name: string }; branch: { id: string; address: string }; units: number | null; offer: { slug: string; title: string } | null; amount: number | null; valid: boolean; expired: boolean };
export const resolveQr = (qr: string) => api.post<QrInfo>('/v1/qr/resolve', { qr });
export const qrByCode = (code: string) => api.post<{ qr: string }>('/v1/qr/code', { code }).then((r) => r.qr);
export type RedeemConfirm = { at: string; until: string; venue: string; address: string };
export type RedeemOut = { repeated: boolean; left: number; units: number; at?: string; address?: string | null; confirm?: RedeemConfirm; receipt: { id: string; no: string } | null };
export const redeem = (b: { packId: string; qr: string; units: number; idempotencyKey: string }) => api.post<RedeemOut>('/v1/redeem', b, { headers: pinHeaders() });
export type OrderOut = { order: Order; left: number; receipt: { id: string; no: string } };
/** moveFrom — ауыстырылатын жоспар: сервер ескісін жауып, жаңасын сол бірлікпен бір әрекетте жасайды (соңғы бірлікпен де болады) */
export const placeOrder = (b: { packId: string; type: 'now' | 'plan'; branchId?: string; scheduledAt?: string; moveFrom?: string; idempotencyKey: string; choice?: Record<string, string> }) => api.post<OrderOut>('/v1/orders', b, { headers: pinHeaders() });
export const cancelOrder = (id: string) => api.post<{ returned: number }>(`/v1/orders/${encodeURIComponent(id)}/cancel`, {}, { headers: pinHeaders() });
export const ratePack = (packId: string, stars: number, tags: string[] = [], text?: string) => api.post('/v1/ratings', { packId, stars, tags, ...(text?.trim() ? { text: text.trim() } : {}) });
export const refundPack = (id: string) => api.post<{ refunded?: number; refundStatus?: 'done' | 'pending' | 'failed' }>(`/v1/packs/${encodeURIComponent(id)}/refund`, {}, { headers: pinHeaders() });
export type ExtendCard = { id?: string; hosted?: boolean; provider?: 'halyk'; save?: boolean };
export type ExtendResult = { ok?: boolean; status?: 'paid' | 'action_required'; paymentId?: string; confirmUrl?: string | null; validUntil?: string; repeated?: boolean; receipt?: { id: string; no: string } | null };
export const extendPack = (id: string, days: 7 | 14 | 30, opts?: { card?: ExtendCard; idempotencyKey?: string }) =>
  api.post<ExtendResult>(`/v1/packs/${encodeURIComponent(id)}/extend`, { days, idempotencyKey: opts?.idempotencyKey ?? newKey(), ...(opts?.card ? { card: opts.card } : {}) });

/** Жұмсау не тапсырыстан кейін: пакеттер, тапсырыстар, тарих, басты бет сақиналары және каталог бірге жаңарады */
export function useRefreshPacks() {
  const qc = useQueryClient();
  return () => Promise.all(['packs', 'orders', 'history', 'pack-events', 'bonus', 'pack-branches', 'catalog'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

/** Қолдану / тапсырыс қателерінің мәтіні (сервер кодтары) */
export function actionError(code: string | undefined): string {
  switch (code) {
    case 'qr_expired': return 'QR-дың мерзімі өтті. Кассирден жаңасын сұраңыз';
    case 'qr_used': return 'Бұл QR бұрын қолданылған. Кассирден жаңасын сұраңыз';
    case 'qr_cancelled': return 'Кассир бұл QR-ды болдырмады';
    case 'not_medeo_qr': case 'bad_qr': return 'Бұл Medeo QR-ы емес';
    case 'code_not_found': return 'Код табылмады не мерзімі өтті';
    case 'branch_closed': return 'Мекеме қазір жабық';
    case 'branch_not_found': return 'Мекеме табылмады';
    case 'static_qr_disabled': return 'Бұл мекемеде жапсырма QR өшірулі. Кассирден экрандағы QR-ды сұраңыз';
    case 'plan_only': return 'Бұл пакет тек алдын ала жоспар бойынша қолданылады';
    case 'other_offer': return 'Кассир басқа пакетке QR шығарды';
    case 'bad_choice': return 'Мәзірдегі таңдау өзгерген. Қайта таңдап көріңіз';
    case 'units_mismatch': return 'Пакетте бірлік жеткіліксіз';
    case 'no_units': case 'pack_empty': return 'Пакетте бірлік қалмады';
    case 'pack_expired': return 'Пакеттің мерзімі өтті';
    case 'no_preorder': return 'Мекеме алдын ала тапсырыс қабылдамайды. Кассада QR-ды сканерлеңіз';
    case 'bad_slot': return 'Уақыт тым жақын. Кемінде 15 минуттан кейінгі уақытты таңдаңыз';
    case 'slot_full': return 'Бұл уақытқа орын қалмады. Басқа уақытты таңдаңыз';
    case 'slot_after_expiry': return 'Уақыт пакет мерзімінен кейін';
    case 'too_late': return 'Тегін бас тарту уақыты өтті';
    case 'order_cancelled': return 'Бұл тапсырыстан бас тартылған';
    case 'order_done': return 'Бұл тапсырыс берілген';
    case 'order_missed': return 'Мекеме бұл тапсырысты «келмеді» деп белгіледі';
    case 'order_ready': return 'Тапсырыс дайын — енді өзгерту мүмкін емес';
    case 'other_branch': return 'Бұл пакет мекеменің басқа филиалында ғана жарамды';
    case 'off_peak_slot': return 'Бұл пакет тек мекеменің бос сағаттарында жарамды';
    case 'amount_mismatch': return 'Терминалдағы сома бір бірлік бағасына сай емес';
    case 'units_used': return 'Пакеттен бірлік жұмсалған — ақша қайтарылмайды';
    case 'refund_min_amount': return 'Банк арқылы 10 ₸-ден аз сома қайтарылмайды. Қолдауға жазыңыз';
    case 'refund_failed': return 'Банк қайтаруды қабылдамады. Кейінірек қайталап көріңіз';
    case 'pack_refunding': return 'Қайтару өңделуде — банк жауабын күтіңіз';
    case 'offer_unavailable': return 'Бұл ұсыныс қазір қолжетімсіз';
    case 'card_unavailable': return 'Бұл картамен автожаңарту қосылмайды. Басқа картаны таңдаңыз';
    case 'pin_required': return 'PIN-кодпен растаңыз';
    default: return 'Әрекет орындалмады. Қайталап көріңіз';
  }
}
