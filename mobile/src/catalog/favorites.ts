// ♥ Таңдаулылар: GET /v1/favorites, POST /v1/offers/:slug/favorite {on}. Қонақ басса — кіру беті (кірген соң қайтып келеді).
// Басқанда бірден боялады (оптимистік), сервер қате берсе — қайтарылады және хабар шығады.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { useToast } from '@/ui/feedback/Feedback';

const KEY = ['favorites'];

export function useFavorites() {
  const { status } = useAuth();
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<{ items: { slug: string }[] }>('/v1/favorites').then((r) => new Set(r.items.map((x) => x.slug))),
    enabled: status === 'signedIn',
    staleTime: 60_000,
  });
  return status === 'signedIn' ? q.data ?? new Set<string>() : new Set<string>();
}

export function useToggleFavorite() {
  const qc = useQueryClient();
  const { requireAuth } = useAuth();
  const toast = useToast();
  const { t } = useT();
  const m = useMutation({
    mutationFn: ({ slug, on }: { slug: string; on: boolean }) => api.post(`/v1/offers/${encodeURIComponent(slug)}/favorite`, { on }),
    onMutate: async ({ slug, on }) => {
      await qc.cancelQueries({ queryKey: KEY });
      const prev = qc.getQueryData<Set<string>>(KEY);
      const next = new Set(prev ?? []); if (on) next.add(slug); else next.delete(slug);
      qc.setQueryData(KEY, next);
      return { prev };
    },
    onError: (_e, _v, ctx) => { qc.setQueryData(KEY, ctx?.prev); toast(t('Сақталмады. Қайталап көріңіз'), 'error'); },
    onSettled: () => { void qc.invalidateQueries({ queryKey: KEY }); },
  });
  // Қонақ: кіру беті ашылады, кірген соң осы бетке оралады (next берілмейді — әйтпесе бет екі рет ашылады)
  return (slug: string, on: boolean) => { if (!requireAuth()) return; m.mutate({ slug, on }); };
}
