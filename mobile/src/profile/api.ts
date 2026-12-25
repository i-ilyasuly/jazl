// Профиль деректері (Figma 06, 17, 18, 19, 20, 23). Барлығы тек кірген клиентке; бірінші сурет сұрауды күтпейді (кэштен).
// • /v1/me/savings — айлық үнем (+ byOffer — ұсыныс бойынша, жаңа сервер)
// • /v1/bonus — Medeo бонусы (баланс, ең жақын мерзім, тізім)
// • /v1/favorites — таңдаулылар; /v1/me/inbox — хабарламалар; /v1/me/purchases — сатып алу тарихы (жаңа сервер); /v1/gifts — сыйлықтар
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { useFeature } from '@/lib/features';
import { pinHeaders } from '@/packs/api';

type Kind = 'food' | 'coffee' | 'hair';
export type Savings = {
  months: { month: string; total: number; byKind: Record<Kind, number> }[];
  current: { month: string; total: number; units: number; byKind: Record<Kind, number>; activePacks: number; avgPerUnit: number; deltaPrev: number | null; full?: number; paid?: number };
  byOffer?: { slug: string; title: string; venue?: string; kind: Kind; photo: string | null; saving: number; units: number }[];
  /** Medeo-мен барлық уақыттағы үнем; lattePrice — «шамамен N латте» үшін бір латтенің әдеттегі бағасы (Duet 2 · 15) */
  allTime?: number; lattePrice?: number | null;
};
export type BonusItem = { id: string; kind: string; amount: number; left: number; units: number; expiresAt: string; at: string; title: string | null; venue: string | null; onlyAt: string | null; venueSlug?: string | null; photo?: string | null; expired: boolean };
export type Bonus = { balance: number; nextExpiry: string | null; items: BonusItem[] };
export type Favorite = { slug: string; title: string; status: string; price: number; units: number; unitName: string; discountPct: number; photo: string | null; venue: { name: string; slug: string; kind: Kind }; addedAt: string };
export type InboxItem = { id: string; text: string; start: string | null; url: string | null; read: boolean; createdAt: string };
export type Purchase = { id: string; at: string; amount: number; bonus: number; total: number; method: string; label: string; auto: boolean; status: 'paid' | 'refunded' | 'refunding' | 'refund_failed'; refundStatus?: string | null; refunded: number; count: number;
  title: string | null; units: number | null; unitName: string | null; venue: string | null; kind: Kind | null; photo: string | null; packId: string | null };
export type Gift = { id: string; code: string; dir: 'sent' | 'got'; status: string; title: string; venue: string; from: string | null; message: string | null; expiresAt: string; createdAt: string };

function useSigned() { return useAuth().status === 'signedIn'; }

export function useSavings() {
  const on = useSigned();
  const { lang } = useT();
  return useQuery({ queryKey: ['savings', lang], queryFn: () => api.get<Savings>('/v1/me/savings?months=6'), enabled: on, staleTime: 60_000 });
}
// Өшірулі мүмкіндіктің дерегі сұралмайды әрі бұрынғысы да көрінбейді (кілті бөлек)
export function useBonus() {
  const has = useFeature('bonus');
  const on = useSigned() && has;
  return useQuery({ queryKey: ['bonus-full', has], queryFn: () => api.get<Bonus>('/v1/bonus'), enabled: on, staleTime: 60_000 });
}
export function useFavorites() {
  const on = useSigned();
  const { lang } = useT();
  return useQuery({ queryKey: ['favorites', 'full', lang], queryFn: () => api.get<{ count: { offers: number; venues: number }; items: Favorite[] }>('/v1/favorites'), enabled: on, staleTime: 30_000 });
}
export function useInbox() {
  const on = useSigned();
  const { lang } = useT();
  return useInfiniteQuery({
    queryKey: ['inbox', lang], enabled: on, staleTime: 15_000, initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.get<{ items: InboxItem[]; unread: number; next: string | null }>(`/v1/me/inbox?limit=30${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`),
    getNextPageParam: (p) => p.next,
  });
}
/** Оқылмаған хабар саны (профильдегі «Хабарлар» белгісі) — жәшіктің бірінші бетінен */
export function useUnread() {
  const q = useInbox();
  return q.data?.pages[0]?.unread ?? 0;
}
export function usePurchases() {
  const on = useSigned();
  const { lang } = useT();
  return useInfiniteQuery({
    queryKey: ['purchases', lang], enabled: on, staleTime: 30_000, initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.get<{ items: Purchase[]; next: string | null }>(`/v1/me/purchases?limit=30${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`),
    getNextPageParam: (p) => p.next,
  });
}
export function useGifts() {
  const has = useFeature('gifts');
  const on = useSigned() && has;
  return useQuery({ queryKey: ['gifts', has], queryFn: () => api.get<{ gifts: Gift[] }>('/v1/gifts').then((r) => r.gifts), enabled: on, staleTime: 30_000 });
}

export type DeletePreview = {
  ok?: boolean;
  canDelete?: boolean;
  blockers: ('venue_staff' | 'admin' | 'active_orders' | 'pending_refunds')[];
  activePacks: { count: number; units: number; value: number };
  carryPacks: { count: number; units: number; value: number };
  pendingGifts: { count: number; value: number };
  activeOrders: { blocking: number; cancellable: number };
  pendingRefunds: { count: number; amount: number };
  bonus: number;
  totalValue: number;
};

export function useDeletePreview(open: boolean) {
  const on = useSigned();
  return useQuery({ queryKey: ['delete-preview'], queryFn: () => api.get<DeletePreview>('/v1/me/delete-preview'), enabled: on && open, staleTime: 0 });
}

/** Жіберілген, әлі қабылданбаған сыйлықты қайтарып алу: пакет өзіңізге оралады (сервер: /v1/gifts/:code/cancel) */
export const cancelGift = (code: string) => api.post(`/v1/gifts/${encodeURIComponent(code)}/cancel`, {});
export const markRead = (b: { ids: string[] } | { all: true }) => api.post<{ unread: number }>('/v1/me/inbox/read', b);
/** Солға сырғытып «Алып тастау»: серверде жасырылады (барлық құрылғыда), жазба экспортта қалады */
export const hideInbox = (ids: string[]) => api.post<{ unread: number }>('/v1/me/inbox/hide', { ids });
export const setFavorite = (slug: string, on: boolean) => api.post(`/v1/offers/${encodeURIComponent(slug)}/favorite`, { on });
export const removeCard = (id: string) => api.post(`/v1/cards/${encodeURIComponent(id)}/remove`, {});
export const deleteAccount = () => api.del<{ forfeited?: unknown }>('/v1/me', { confirm: 'DELETE' }, { headers: pinHeaders() });
export const setPin = (pin: string, old?: string) => api.post('/v1/me/pin', old ? { pin, old } : { pin });
export const dropPin = (pin: string) => api.del('/v1/me/pin', { pin });
export const dropBioServer = () => api.del('/v1/me/pin/bio');

/** Тіл не қала ауысқанда сервер аударатын деректерді қайта сұрау */
export function useRefetchLocalized() {
  const qc = useQueryClient();
  return () => { for (const k of ['catalog', 'packs', 'favorites', 'inbox', 'purchases', 'savings', 'orders', 'history']) void qc.invalidateQueries({ queryKey: [k] }); };
}
