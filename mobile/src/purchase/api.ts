// Сатып алу (backend/src/routes/purchases.ts, payments.ts). Екі кезең: POST /v1/purchases → «paid» не «action_required» (банк беті),
// содан соң GET /v1/payments/:id (банктен оралғанда не қосымша қайта ашылғанда сұраймыз — medeo:// қайтуына сенбейміз).
// Сынақ провайдерінің 3-D Secure-і («app:/pay/3ds/<id>») — қосымшаның ішінде: POST /v1/payments/:id/test-3ds.
// Бір әрекетке бір idempotencyKey; тек «өтпеді» жауабынан кейін жаңасы.
import * as Crypto from 'expo-crypto';
import { useQuery } from '@tanstack/react-query';

import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useFeature } from '@/lib/features';

export type PayConfig = { live: boolean; /** xPayment қосулы: Kaspi нақты Kaspi арқылы өтеді */ kaspi?: boolean; hosted: { id: string; test: boolean; qr: boolean; installment?: boolean }[] };
/** homebank — «Halyk арқылы төлеу»: Homebank қосымшасында растау (сервер HALYK_QR=on болса, payments/config hosted[].qr) */
export type Method = 'kaspi' | 'card' | 'installment' | 'homebank' | 'test';

export function usePayConfig() {
  const { status } = useAuth();
  return useQuery({ queryKey: ['pay-config'], queryFn: () => api.get<PayConfig>('/v1/payments/config'), enabled: status === 'signedIn', staleTime: 5 * 60_000 });
}

export function useBonus(slug: string) {
  const { status } = useAuth();
  const has = useFeature('bonus');
  return useQuery({
    queryKey: ['bonus', slug, has],
    queryFn: () => api.get<{ balance: number; usable?: number }>(`/v1/bonus?offer=${encodeURIComponent(slug)}`),
    enabled: status === 'signedIn' && has,
    staleTime: 30_000,
  });
}

export type PackOut = { id: string; offerSlug: string; unitsTotal: number; unitsLeft: number; pricePaid: number; valueTotal?: number; validUntil: string; source?: string; offer?: { planOnly?: boolean } };
export type Receipt = { id: string; no: string; total: number; item?: { units?: number; carried?: number; saving?: number } } | null;
export type PayResult =
  | { status: 'paid'; paymentId: string; kind?: string; extend?: { days: number; price: number }; pack: PackOut | null; receipt: Receipt; carried?: number; gift?: { code: string } | null; gifts?: { code: string; expiresAt: string }[] }
  | { status: 'action_required'; paymentId: string; confirmUrl: string | null };

/** Идемпотенттілік кілті — H5 · C3: криптографиялық кездейсоқ (expo-crypto), Math.random емес */
export const newKey = () => `app-${Date.now().toString(36)}-${Crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

export type SavedCard = { id: string; brand: string; last4: string; exp: string };
/** Сақталған карталар (GET /v1/cards): төлем парағында «Visa •• 4417» болып көрінеді */
export function useCards() {
  const { status } = useAuth();
  return useQuery({ queryKey: ['cards'], queryFn: () => api.get<{ cards: SavedCard[] }>('/v1/cards').then((r) => r.cards), enabled: status === 'signedIn', staleTime: 60_000 });
}

export type GiftReq = { message?: string; anonymous: boolean; toPhone?: string; toUsername?: string; count?: number };
export function startPurchase(b: { offerSlug: string; units: number; method: Method; idempotencyKey: string; useBonus: boolean; cardId?: string; save?: boolean; gift?: GiftReq; fromPackId?: string; offPeak?: boolean; kaspiPhone?: string; expectedPrice?: number }) {
  const card = b.method === 'card' && b.cardId ? { id: b.cardId }
    : b.method === 'card' ? { hosted: true, provider: 'halyk' as const, save: Boolean(b.save) }
    : b.method === 'installment' ? { hosted: true, provider: 'halyk' as const, installment: true }
    : b.method === 'homebank' ? { hosted: true, provider: 'halyk' as const, qr: true } : undefined;
  const method = b.method === 'installment' || b.method === 'homebank' ? 'card' : b.method;
  return api.post<PayResult>('/v1/purchases', {
    offerSlug: b.offerSlug, units: b.units, method, idempotencyKey: b.idempotencyKey,
    useBonus: b.useBonus || undefined,
    ...(b.expectedPrice !== undefined ? { expectedPrice: b.expectedPrice } : {}),
    ...(b.kaspiPhone && method === 'kaspi' ? { kaspiPhone: '+' + b.kaspiPhone } : {}),
    ...(card ? { card } : {}),
    ...(b.gift ? { gift: b.gift } : {}),
    ...(b.fromPackId ? { fromPackId: b.fromPackId } : {}),
    ...(b.offPeak ? { offPeak: true } : {}),
  });
}

export const paymentStatus = (id: string) => api.get<PayResult>(`/v1/payments/${encodeURIComponent(id)}`);
export const cancelPayment = (id: string) => api.post<{ cancelled?: boolean } & Partial<PayResult>>(`/v1/payments/${encodeURIComponent(id)}/cancel`, {});
export const testConfirm = (id: string, approve: boolean) => api.post<PayResult>(`/v1/payments/${encodeURIComponent(id)}/test-3ds`, { approve });
export const setWait = (slug: string, on: boolean) => api.post(`/v1/offers/${encodeURIComponent(slug)}/wait`, { on });
/** «Ашылғанда хабарлау» қосылған ұсыныстар (сервер: /v1/waits) */
export function useWaits() {
  const { status } = useAuth();
  return useQuery({ queryKey: ['waits'], enabled: status === 'signedIn', staleTime: 60_000, queryFn: () => api.get<{ slugs: string[] }>('/v1/waits').then((r) => r.slugs) });
}

/** Төлем қатесінің мәтіні (сервер кодтары) */
export function payError(code: string | undefined, reason?: string): string {
  if (code === 'payment_failed') {
    if (reason === 'insufficient_funds') return 'Картада қаражат жеткіліксіз';
    if (reason === 'expired_card') return 'Картаның мерзімі өткен';
    if (reason === 'declined' || reason === '3ds_failed') return 'Банк төлемді қабылдамады';
    if (reason === 'no_kaspi_client') return 'Бұл нөмір Kaspi.kz-те тіркелмеген';
    return 'Төлем өтпеді';
  }
  if (code === 'price_changed') return 'Баға жаңарды — жаңа бағаны тексеріп, қайта басыңыз';
  if (code === 'active_orders') return 'Алдымен белсенді тапсырысты аяқтаңыз не бас тартыңыз';
  if (code === 'off_peak_mismatch') return 'Бос сағат пакеті тек бос сағат пакетіне көшеді';
  if (code === 'payment_in_progress') return 'Алдыңғы төлем әлі тексерілуде. Сәл күтіңіз';
  if (code === 'payment_method_unavailable' || code === 'provider_unavailable') return 'Бұл тәсіл әзірге қолжетімсіз. Басқа тәсілді таңдаңыз';
  if (code === 'feature_off') return 'Бұл мүмкіндік қазір өшірулі';
  if (code === 'bad_phone') return 'Нөмір дұрыс емес';
  if (code === 'sold_out') return 'Осы айға таусылды';
  if (code === 'user_limit') return 'Бір адамға айлық шек толды';
  if (code === 'venue_cap') return 'Мекеме қазір жаңа пакет қабылдамайды';
  if (code === 'bad_size') return 'Бұл көлем әзірге сатылмайды';
  if (code === 'offer_unavailable' || code === 'not_found') return 'Ұсыныс аяқталды';
  return 'Төлем өтпеді';
}
