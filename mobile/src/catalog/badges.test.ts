// Карточка белгілерінің ережесі (Figma 03 «3Д · Белгі ережелері»).
import { fmtRating, pickBadges, ratingShown, scarcity } from './badges';
import type { OfferVM } from './model';

const base = {
  promo: null, discount: 0, installment: null, active: 0, left: null, monthly: null, rating: null, reviews: 0,
} as unknown as OfferVM;
const mk = (p: Partial<OfferVM>): OfferVM => ({ ...base, ...p });

describe('рейтинг', () => {
  it('4,7+ және ≥10 пікір ғана көрінеді', () => {
    expect(ratingShown({ rating: 4.8, reviews: 212 })).toBe(true);
    expect(ratingShown({ rating: 4.7, reviews: 10 })).toBe(true);
    expect(ratingShown({ rating: 4.6, reviews: 500 })).toBe(false); // шектен төмен
    expect(ratingShown({ rating: 5.0, reviews: 3 })).toBe(false); // пікір аз — жалған «5,0» көрсетілмейді
    expect(ratingShown({ rating: null, reviews: 0 })).toBe(false);
  });
  it('үтірмен жазылады', () => { expect(fmtRating(4.8)).toBe('4,8'); expect(fmtRating(5)).toBe('5,0'); });
});

describe('«қалды»', () => {
  it('тек ≤30% қалғанда; соңғы 3 немесе ≤10% — қызыл', () => {
    expect(scarcity({ left: 18, monthly: 20 })).toBeNull(); // 90% — көрсетпейміз
    expect(scarcity({ left: 12, monthly: 20 })).toBeNull(); // 60%
    expect(scarcity({ left: 7, monthly: 20 })).toBeNull(); // 35%
    expect(scarcity({ left: 6, monthly: 20 })).toEqual({ left: 6, tone: 'orange' }); // 30%
    expect(scarcity({ left: 3, monthly: 20 })).toEqual({ left: 3, tone: 'red' });
    expect(scarcity({ left: 0, monthly: 20 })).toEqual({ left: 0, tone: 'red' });
  });
  it('лимитсіз (null) — белгі жоқ', () => {
    expect(scarcity({ left: null, monthly: null })).toBeNull();
    expect(scarcity({ left: 0, monthly: 0 })).toBeNull();
  });
});

describe('«👥 N» шегі', () => {
  it('4 адамға дейін — белгі жоқ, 5-тен — бар', () => {
    expect(pickBadges(mk({ active: 1 }), 3).shown).toEqual([]);
    expect(pickBadges(mk({ active: 4 }), 3).shown).toEqual([]);
    expect(pickBadges(mk({ active: 5 }), 3).shown).toEqual(['active']);
  });
});

describe('бюджет және басымдық', () => {
  const full = mk({ promo: 'top', left: 2, monthly: 20, discount: 30, rating: 4.8, reviews: 96, installment: [3, 6], active: 64 });
  it('кішкентай — 3: ТОП, қалды, жеңілдік (+ 0·0·N бюджеттен тыс); қалғаны мәтінге', () => {
    const r = pickBadges(full, 3);
    expect(r.shown).toEqual(['hero', 'scarce', 'discount', 'inst']);
    expect(r.plain).toEqual(['rating', 'active']);
  });
  it('үлкен — 4: рейтинг те көрінеді', () => {
    expect(pickBadges(full, 4).shown).toEqual(['hero', 'scarce', 'discount', 'rating', 'inst']);
  });
  it('қарапайым карточка: белгі жоқ (рейтинг 4,5, пікір аз)', () => {
    const r = pickBadges(mk({ rating: 4.5, reviews: 88 }), 3);
    expect(r.shown).toEqual([]);
    expect(r.plain).toEqual([]);
  });
  it('бөліп төлеу бюджетке кірмейді: жеңілдік + рейтинг + белсенді, сосын 0·0·N', () => {
    const r = pickBadges(mk({ discount: 25, rating: 4.8, reviews: 212, installment: [6], active: 48 }), 3);
    expect(r.shown).toEqual(['discount', 'rating', 'active', 'inst']);
    expect(r.plain).toEqual([]);
  });
  it('Ыстық + аз қалды, рейтингі 7 пікірмен — рейтинг жасырын', () => {
    const r = pickBadges(mk({ promo: 'hot', left: 3, monthly: 20, discount: 18, rating: 4.7, reviews: 7, active: 27 }), 3);
    expect(r.shown).toEqual(['hero', 'scarce', 'discount']);
    expect(r.plain).toEqual(['active']);
  });
});
