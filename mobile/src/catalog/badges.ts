// Карточка белгілерінің ережесі (Figma 03 «3Д · Белгі ережелері», Патша мақұлдаған 2026-12-06). Таза функциялар — тестіленеді.
// 1) Бюджет: кішкентай (row) карточкада ең көбі 3, үлкенінде (large) 4 түсті белгі; артығы қарапайым мәтінге түседі.
// 2) Басымдық: ТОП/Ыстық › қалды › жеңілдік › рейтинг › белсенді. «0·0·6 / 0·0·12» бюджетке кірмейді: бөліп төлеу бар болса әрқашан
//    көрінеді, жасыл жеңілдік белгісінің сол жағында (Патша, 2026-12-20).
// 3) Рейтинг тек RATING_MIN-нен бастап және кемінде RATING_MIN_REVIEWS пікір болғанда.
// 4) «Қалды» тек айлық лимиттің SCARCE_SHARE бөлігінен аз қалғанда; соңғы SCARCE_LAST немесе 10% — қызыл.
// Шектер (4,7 · 10 пікір · 30%) — ұсыныс; нақты сандарды Патша бекітеді. Ақша ережелеріне (баға, жеңілдік) тиіспейді.
import type { OfferVM } from './model';
import { decimal } from '@/i18n';

export const RATING_MIN = 4.7;
export const RATING_MIN_REVIEWS = 10;
export const SCARCE_SHARE = 0.3;
export const SCARCE_URGENT_SHARE = 0.1;
export const SCARCE_LAST = 3;
/** «👥 N» — кемінде осынша адам алғанда ғана (1–2 адам «ешкім алмайды» деген әсер береді; Патша, 2026-12-20) */
export const ACTIVE_MIN = 5;
export const BUDGET = { row: 3, large: 4 } as const;

export type BadgeKey = 'hero' | 'scarce' | 'discount' | 'rating' | 'inst' | 'active';
export type Scarcity = { left: number; tone: 'red' | 'orange' };

export function ratingShown(o: Pick<OfferVM, 'rating' | 'reviews'>): boolean {
  return o.rating != null && o.rating >= RATING_MIN && o.reviews >= RATING_MIN_REVIEWS;
}

export function scarcity(o: Pick<OfferVM, 'left' | 'monthly'>): Scarcity | null {
  if (o.left == null || !o.monthly || o.monthly <= 0) return null;
  const share = o.left / o.monthly;
  if (share > SCARCE_SHARE) return null;
  return { left: o.left, tone: o.left <= SCARCE_LAST || share <= SCARCE_URGENT_SHARE ? 'red' : 'orange' };
}

export function pickBadges(o: OfferVM, budget: number): { shown: BadgeKey[]; plain: BadgeKey[]; scarcity: Scarcity | null } {
  const sc = scarcity(o);
  const avail: BadgeKey[] = [];
  if (o.promo) avail.push('hero');
  if (sc) avail.push('scarce');
  if (o.discount > 0) avail.push('discount');
  if (ratingShown(o)) avail.push('rating');
  if (o.active >= ACTIVE_MIN) avail.push('active');
  const inst: BadgeKey[] = o.installment?.length ? ['inst'] : [];
  return { shown: [...avail.slice(0, budget), ...inst], plain: avail.slice(budget), scarcity: sc };
}

/** «4,8» — үтірмен */
/** 4,8 (ағылшыншада 4.8) */
export const fmtRating = (r: number) => decimal((Math.round(r * 10) / 10).toFixed(1));
