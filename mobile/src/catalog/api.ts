// Каталогты алу: /v1/catalog (ашық). Соңғы жауап телефонда сақталады — келесі ашылғанда бірден көрінеді, жаңасы фонда келеді
// (Патша, 2026-11-21). Экрандар useOffers/useVenues арқылы тіл мен орналасуға сай дайын деректі алады.
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/api';
import { useT } from '@/i18n';
import { prefs } from '@/lib/prefs';
import { useLocation } from '@/location/LocationProvider';
import { useNow } from '@/packs/time';
import { buildOffers, buildVenues } from './model';
import type { Catalog } from './types';

let memo: Catalog | undefined;
async function readCache(): Promise<Catalog | undefined> {
  if (memo) return memo;
  try { const r = await prefs.get('catalog'); return r ? (JSON.parse(r) as Catalog) : undefined; } catch { return undefined; }
}

/** Іске қосылғанда (splash кезінде) телефондағы соңғы каталогты жадқа оқу: басты бет сервер жауабын күтпей бірден толады,
 *  жаңасы фонда келеді (Патша, 2026-12-03 H11: жылдамдық). Бұрын кэш тек желі қатесінде оқылатын — суық іске қосуда бет бос күтетін. */
export async function primeCatalog(): Promise<void> {
  if (memo) return;
  const c = await readCache();
  if (c && Array.isArray(c.offers) && Array.isArray(c.venues)) memo = c;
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

type Model = { offers: ReturnType<typeof buildOffers>; venues: ReturnType<typeof buildVenues> };
let last: { data: Catalog; lang: string; coords: unknown; bucket: number; model: Model } | null = null;
function modelOf(data: Catalog | undefined, lang: string, coords: Parameters<typeof buildOffers>[2], bucket: number): Model | null {
  if (!data) return null;
  if (last && last.data === data && last.lang === lang && last.coords === coords && last.bucket === bucket) return last.model;
  const now = new Date(bucket * 60_000);
  const offers = buildOffers(data, lang as Parameters<typeof buildOffers>[1], coords, now);
  const model = { offers, venues: buildVenues(data, offers, coords, now) };
  last = { data, lang, coords, bucket, model };
  return model;
}

/** Тіл мен орналасуға сай дайын ұсыныстар және мекемелер */
export function useCatalogModel() {
  const q = useCatalog();
  const { lang } = useT();
  const { coords } = useLocation();
  const now = useNow(60_000);
  const bucket = Math.floor(now / 60_000);
  // Жылдамдық (Патша, 2026-11-30): модель бүкіл қосымшаға бір рет есептеледі. Бұрын әр бет (ұсыныс, пакет, санат) ашылғанда
  // каталогтағы барлық ұсынысты қайта құратын — басқаннан кейінгі «қысқа пауза» осыдан. Енді дерек/тіл/орын/минут өзгермесе — дайыны.
  const model = useMemo(() => modelOf(q.data, lang, coords, bucket), [q.data, lang, coords, bucket]);
  return { ...q, model };
}

// Кэшті алдын ала оқу (қосымша ашылғанда): сақталған каталог бірден экранда
void readCache().then((c) => { if (c && !memo) memo = c; });
