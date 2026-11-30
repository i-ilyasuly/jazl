// Каталогты алу: /v1/catalog (ашық). Соңғы жауап телефонда сақталады — келесі ашылғанда бірден көрінеді, жаңасы фонда келеді
// (mini app-тағыдай, Патша 2026-11-21). Экрандар useOffers/useVenues арқылы тіл мен орналасуға сай дайын деректі алады.
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/api';
import { useT } from '@/i18n';
import { prefs } from '@/lib/prefs';
import { useLocation } from '@/location/LocationProvider';
import { buildOffers, buildVenues } from './model';
import type { Catalog } from './types';

let memo: Catalog | undefined;
async function readCache(): Promise<Catalog | undefined> {
  if (memo) return memo;
  try { const r = await prefs.get('catalog'); return r ? (JSON.parse(r) as Catalog) : undefined; } catch { return undefined; }
}

export function useCatalog() {
  return useQuery({
    queryKey: ['catalog'],
    queryFn: async () => {
      try {
        const j = await api.get<Catalog>('/v1/catalog', { auth: false });
        const c: Catalog = { venues: j.venues, offers: j.offers };
        memo = c;
        void prefs.set('catalog', JSON.stringify(c));
        return c;
      } catch (e) {
        const cached = await readCache(); // желі жоқ — сақталғанымен ашамыз
        if (cached) return cached;
        throw e;
      }
    },
    staleTime: 30_000,
    placeholderData: () => memo,
  });
}

/** Тіл мен орналасуға сай дайын ұсыныстар және мекемелер */
export function useCatalogModel() {
  const q = useCatalog();
  const { lang } = useT();
  const { coords } = useLocation();
  const model = useMemo(() => {
    if (!q.data) return null;
    const offers = buildOffers(q.data, lang, coords);
    return { offers, venues: buildVenues(q.data, offers, coords) };
  }, [q.data, lang, coords]);
  return { ...q, model };
}

// Кэшті алдын ала оқу (қосымша ашылғанда): сақталған каталог бірден экранда
void readCache().then((c) => { if (c && !memo) memo = c; });
