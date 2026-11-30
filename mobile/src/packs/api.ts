// Клиенттің пакеттері: GET /v1/packs (кіру керек). Басты беттегі сақиналар (Figma 02-1) — белсенді, бірлігі бар, мерзімі өтпегендер;
// мерзімі жақындағаны (≤ 3 күн — mini app packState «soon») алдымен, қызылмен.
import { useQuery } from '@tanstack/react-query';

import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';

export type Pack = {
  id: string; offerSlug: string; unitsTotal: number; unitsLeft: number; pricePaid: number; validUntil: string;
  status: 'active' | 'used' | 'expired'; source: string; createdAt: string;
};

export function usePacks() {
  const { status } = useAuth();
  return useQuery({
    queryKey: ['packs'],
    queryFn: () => api.get<{ packs: Pack[] }>('/v1/packs').then((r) => r.packs),
    enabled: status === 'signedIn',
    staleTime: 30_000,
  });
}

export const daysLeft = (validUntil: string, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(validUntil) - now) / 86_400_000));
export const SOON_DAYS = 3;

export function activePacks(list: Pack[] | undefined, now = Date.now()) {
  return (list ?? [])
    .filter((p) => p.status === 'active' && p.unitsLeft > 0 && Date.parse(p.validUntil) > now)
    .sort((a, b) => Date.parse(a.validUntil) - Date.parse(b.validUntil));
}
