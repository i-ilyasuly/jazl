// Пакет + каталог: атауы (пакет аты), өнімі, мекемесі, түрі, суреті, бірлік сөзі, бағасы, «тек жоспар» ережесі.
// Каталог жергілікті кэштен бірден келеді (catalog/api.ts) — пакеттер тізімі күтусіз салынады.
import { useMemo } from 'react';

import { useCatalog, useCatalogModel } from '@/catalog/api';
import { productLine, unitWord as unitWordOf } from '@/catalog/model';
import type { Kind } from '@/catalog/types';
import { content, useT } from '@/i18n';
import type { Pack } from './api';

export type PackVM = {
  pack: Pack; name: string; product: string; venueName: string; venueSlug: string | null; kind: Kind; photo: string | null;
  unitWord: (n: number) => string; unitPrice: number; price: number; planOnly: boolean; /** жоспар мен «қазір» тапсырысы ашық па */ preorder: boolean; offerActive: boolean;
};

export function usePackVMs(list: Pack[] | undefined): PackVM[] {
  const cat = useCatalog();
  const { model } = useCatalogModel();
  const { lang, t } = useT();
  return useMemo(() => (list ?? []).map((p) => {
    const raw = cat.data?.offers.find((o) => o.slug === p.offerSlug);
    const vm = model?.offers.find((o) => o.slug === p.offerSlug);
    const venue = cat.data?.venues.find((v) => v.slug === raw?.venueSlug);
    const meta = p.offer;
    const w = meta?.unitName ?? raw?.unitName ?? 'бірлік';
    const metaProduct = meta ? productLine({ title: meta.title, titleRu: meta.titleRu ?? null, titleEn: meta.titleEn ?? null }, lang).split(' · ')[0] : '';
    const metaName = meta ? (content(lang, meta.packName ?? '', meta.packNameRu ?? '', meta.packNameEn ?? '') || metaProduct) : '';
    return {
      pack: p,
      name: vm?.name ?? (metaName || t('Пакет')),
      product: vm?.base ?? metaProduct,
      venueName: vm?.venueName ?? venue?.name ?? meta?.venueName ?? '',
      venueSlug: raw?.venueSlug ?? meta?.venueSlug ?? null,
      kind: (raw?.kind ?? meta?.kind ?? 'food') as Kind,
      photo: vm?.photo ?? meta?.photo ?? null,
      unitWord: (n: number) => unitWordOf(w, n, lang),
      unitPrice: p.unitsTotal ? Math.round((p.valueTotal ?? p.pricePaid) / p.unitsTotal) : 0,
      price: raw?.price ?? meta?.price ?? p.pricePaid,
      planOnly: Boolean((meta?.planOnly !== undefined ? meta.planOnly : raw?.rules?.planOnly) || p.offPeak), // бос сағатпен алынған пакет — әрқашан тек жоспармен (сервер де солай)
      preorder: meta?.preorder !== undefined ? meta.preorder !== false : (raw ? raw.rules?.preorder !== false : true),
      offerActive: Boolean(raw && raw.status === 'active'),
    };
  }), [list, cat.data, model, lang, t]);
}

/** Қайта алуға бола ма: «Қайта алу» батырмасы мен «қайта алсаңыз, көшеді» деген сөз тек осы шындық болса шығады */
export const canRebuy = (vm: PackVM) => vm.offerActive && !vm.pack.rebuyClosed;

export const usePackVM = (p: Pack | undefined) => usePackVMs(p ? [p] : undefined)[0] as PackVM | undefined;
