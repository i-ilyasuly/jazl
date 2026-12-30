import { buildOffers, buildVenues, discountOf, distanceKm, fmtKm, isOpen, productLine, score, sortOffers, weekPick } from './model';
import type { Catalog } from './types';

const cat: Catalog = {
  venues: [
    { slug: 'damdi', name: 'Dämdi Doner', kind: 'food', city: 'karaganda', rating: 4.8, reviewsCount: 12, acceptsPreorder: false, about: null, trust: null,
      branches: [{ id: 'b1', address: 'A', lat: 49.808373, lng: 73.085427, hours: { daily: ['09:00', '22:00'] }, allowsCourier: false }] },
    { slug: 'kebab', name: 'Kebab House', kind: 'food', city: 'karaganda', rating: 4.7, reviewsCount: 3, acceptsPreorder: false, about: null, trust: null,
      branches: [{ id: 'b2', address: 'B', lat: 49.802133, lng: 73.100117, hours: null, allowsCourier: false }] },
    { slug: 'qala', name: 'Qala Coffee', kind: 'coffee', city: 'karaganda', rating: 5, reviewsCount: 1, acceptsPreorder: false, about: null, trust: null,
      branches: [{ id: 'b3', address: 'C', lat: 49.799733, lng: 73.09368, hours: null, allowsCourier: false }] },
  ],
  offers: [
    { slug: 'lamb-doner', venueSlug: 'kebab', title: 'Қой етінен донер · 4 дана', titleRu: 'Донер из баранины', category: 'Дөнер', kind: 'food', unitName: 'донер', units: 4,
      price: 7600, regularUnitPrice: 2500, validDays: 30, sizes: null, details: { packName: 'Шопан', promo: 'top', keywords: ['баранина'] }, photos: ['https://x/1.jpg'],
      rules: null, limit: null, promoted: true, status: 'active', stats: { sold: 31, active: 0 }, saleUntil: null, createdAt: '2026-11-01T00:00:00Z' },
    { slug: 'doner', venueSlug: 'damdi', title: 'Тауық донері · 4 дана', titleRu: null, category: 'Дөнер', kind: 'food', unitName: 'донер', units: 4,
      price: 6000, regularUnitPrice: 2000, validDays: 30, sizes: null, details: { packName: 'Тойымды', packNameRu: null, keywords: ['шаурма'] }, photos: [],
      rules: null, limit: null, promoted: false, status: 'active', stats: { sold: 48, active: 1 }, saleUntil: null, createdAt: '2026-11-10T00:00:00Z' },
    { slug: 'americano', venueSlug: 'qala', title: 'Американо · 10 кесе', titleRu: 'Американо', category: 'Кофе', kind: 'coffee', unitName: 'кесе', units: 10,
      price: 10000, regularUnitPrice: 1300, validDays: 30, sizes: null, details: { packName: 'Қара алтын', promo: 'hot' }, photos: [],
      rules: null, limit: null, promoted: true, status: 'active', stats: { sold: 2, active: 0 }, saleUntil: null, createdAt: '2026-11-05T00:00:00Z' },
    { slug: 'old', venueSlug: 'qala', title: 'Латте · 12 стакан', titleRu: null, category: 'Кофе', kind: 'coffee', unitName: 'стакан', units: 12,
      price: 10800, regularUnitPrice: 1100, validDays: 30, sizes: null, details: null, photos: [], rules: null, limit: null, promoted: false, status: 'ended', stats: { sold: 0, active: 0 }, saleUntil: null, createdAt: '2026-10-01T00:00:00Z' },
  ],
};
const here = { lat: 49.8065, lng: 73.0880 };

describe('каталог моделі', () => {
  it('карточка өрістері: пакет атауы, өнім, ескі баға, жеңілдік, бір бірлік бағасы', () => {
    const [o] = buildOffers(cat, 'kk', null);
    expect(o).toMatchObject({ name: 'Шопан', product: 'Қой етінен донер · 4 дана', oldPrice: 10000, discount: 24, unitPrice: 1900, unitWord: 'донер', promo: 'top', sold: 31, km: null });
  });
  it('аяқталған ұсыныс көрсетілмейді', () => {
    expect(buildOffers(cat, 'kk', null).map((o) => o.slug)).toEqual(['lamb-doner', 'doner', 'americano']);
  });
  it('орысша: titleRu не өнім сөздігі, орысша бірлік, пакет атауының орысшасы жоқ болса қазақшасы', () => {
    const ru = buildOffers(cat, 'ru', null);
    expect(ru[0].product).toBe('Донер из баранины · 4 шт.');
    expect(ru[1].product).toBe('Куриный донер · 4 шт.');
    expect(ru[1].name).toBe('Тойымды');
    expect(ru[2].unitWord).toBe('чашка');
    expect(productLine({ title: 'Латте · 12 стакан', titleRu: null }, 'ru')).toBe('Латте · 12 стаканов');
  });
  it('қашықтық — ең жақын филиалға дейін, 0,1 км дәлдікпен', () => {
    const o = buildOffers(cat, 'kk', here);
    expect(o.find((x) => x.slug === 'doner')!.km).toBeCloseTo(distanceKm(here, { lat: 49.808373, lng: 73.085427 }), 1);
    expect(fmtKm(1.25)).toBe('1,3 км');
    expect(fmtKm(0.9)).toBe('0,9 км');
  });
  it('жеңілдік: теріс болмайды', () => { expect(discountOf(12000, 10000)).toBe(0); expect(discountOf(7600, 10000)).toBe(24); });
  it('іздеу: пакет атауы (регистр, қазақ әріптері), кілт сөз, мекеме; табылмаса — 0', () => {
    const o = buildOffers(cat, 'kk', null);
    const doner = o.find((x) => x.slug === 'doner')!;
    expect(score(doner, 'ТОЙЫМДЫ')).toBeGreaterThan(1000);
    expect(score(o.find((x) => x.slug === 'americano')!, 'кара алтын')).toBeGreaterThan(1000);
    expect(score(doner, 'шаурма')).toBeGreaterThan(0);
    expect(score(doner, 'dämdi')).toBeGreaterThan(0);
    expect(score(doner, 'кофе')).toBe(0);
    expect(score(o.find((x) => x.slug === 'lamb-doner')!, 'донер из баранины')).toBeGreaterThan(0);
    expect(score(o.find((x) => x.slug === 'americano')!, 'кофе')).toBeGreaterThan(0);
  });
  it('сұрыптау: жақын, арзан, тиімді, жаңа, сәйкестігі', () => {
    const o = buildOffers(cat, 'kk', here);
    expect(sortOffers(o, 'cheap').map((x) => x.slug)).toEqual(['doner', 'lamb-doner', 'americano']);
    expect(sortOffers(o, 'best')[0].slug).toBe('doner');
    expect(sortOffers(o, 'new')[0].slug).toBe('doner');
    expect(sortOffers(o, 'near')[0].slug).toBe('doner');
    expect(sortOffers(o, 'relevance', 'шопан')[0].slug).toBe('lamb-doner');
    // Орналасусыз «жақын» — каталог реті (сервер: жарнама алдымен)
    expect(sortOffers(buildOffers(cat, 'kk', null), 'near').map((x) => x.slug)).toEqual(['lamb-doner', 'doner', 'americano']);
  });
  it('апта ұсынысы: ТОП-тың ең көп сатылғаны', () => { expect(weekPick(buildOffers(cat, 'kk', null))!.slug).toBe('lamb-doner'); });
  it('мекемелер: ұсыныс саны, ең төмен баға, ашық/жабық (Алматы уақыты)', () => {
    const o = buildOffers(cat, 'kk', null);
    const noon = new Date('2026-11-30T07:00:00Z'); // Алматы 12:00
    const v = buildVenues(cat, o, null, noon);
    expect(v.find((x) => x.slug === 'qala')).toMatchObject({ offers: 1, fromPrice: 10000, open: false });
    expect(v.find((x) => x.slug === 'damdi')!.open).toBe(true);
    expect(isOpen({ daily: ['09:00', '22:00'] }, new Date('2026-11-30T18:00:00Z'))).toBe(false); // 23:00
    expect(isOpen({ days: Array(7).fill({ on: true, open: '22:00', close: '02:00' }) }, new Date('2026-11-30T19:30:00Z'))).toBe(true); // 00:30
  });
});
