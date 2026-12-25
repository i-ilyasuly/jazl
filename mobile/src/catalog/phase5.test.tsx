// 5-кезең мобильді каталог регрессия тесттері (#30, #31, #32.1)
import { sizesOf } from '@/offer/sizes';
import { almaty, allowedBranches, branchOpenStatus, buildOffers, buildOfferVM, buildVenues, closedText, untilText } from './model';
import type { Catalog, SrvBranch, SrvOffer, SrvVenue } from './types';

const branchA: SrvBranch = {
  id: 'b-a', address: 'Абай 10', lat: 43.238, lng: 76.945,
  hours: { daily: ['09:00', '21:00'] }, allowsCourier: true,
};
const branchB: SrvBranch = {
  id: 'b-b', address: 'Достық 20', lat: 43.26, lng: 76.96,
  hours: null, is247: true, allowsCourier: false,
};
const venue: SrvVenue = {
  slug: 'v1', name: 'Test Café', kind: 'coffee', city: 'almaty',
  rating: 4.9, reviewsCount: 25, acceptsPreorder: true, about: null, trust: null,
  branches: [branchA, branchB],
};
const baseOffer: SrvOffer = {
  slug: 'o1', venueSlug: 'v1', title: 'Американо · 5 кесе', titleRu: 'Американо · 5 чашек',
  category: null, kind: 'coffee', unitName: 'кесе', units: 5, price: 3000, regularUnitPrice: 1000,
  validDays: 30, sizes: null, details: null, rules: null,
  limit: null, photos: [], promoted: false, status: 'active',
  stats: { sold: 10, active: 3 }, saleUntil: null, createdAt: '2026-12-01T00:00:00Z',
};

describe('5-кезең: каталог, уақыт және филиал шектеуі', () => {
  it('#30: sizesOf(raw, false) демо көлем қоспайды', () => {
    expect(sizesOf(baseOffer, false)).toHaveLength(1);
    expect(sizesOf(baseOffer, false)[0]).toMatchObject({ units: 5, price: 3000 });
  });

  it('#30: buildOffers мерзімі өткен saleUntil мен таусылған лимитті жасырады', () => {
    const now = new Date('2026-12-25T10:00:00Z');
    const cat: Catalog = {
      venues: [venue],
      offers: [
        baseOffer,
        { ...baseOffer, slug: 'expired', saleUntil: '2026-12-24' },
        { ...baseOffer, slug: 'soldout', limit: { monthly: 10, left: 0, perUser: null } },
      ],
    };
    const res = buildOffers(cat, 'kk', null, now);
    expect(res.map((x) => x.slug)).toEqual(['o1']);
  });

  it('#31: almaty UTC+5, is247, closedUntil және holidays дұрыс жұмыс істейді', () => {
    const night = new Date('2026-12-25T20:00:00Z'); // 2026-12-26 01:00 Almaty
    expect(almaty(night)).toEqual({ date: '2026-12-26', min: 60, dow: 5 });

    expect(branchOpenStatus(branchB, night)).toMatchObject({ open: true, reason: '247' });
    expect(untilText(branchB, 'kk', night)).toBe('24/7');

    const closedTemp: SrvBranch = { ...branchB, closedUntil: '2026-12-26T07:00:00Z' }; // 12:00 Almaty
    expect(branchOpenStatus(closedTemp, night)).toMatchObject({ open: false, reason: 'closed_until' });
    expect(closedText(closedTemp, 'kk', night)).toContain('12:00');

    const hol: SrvBranch = { ...branchB, holidays: [{ name: 'Жаңа жыл', from: '2026-12-26', to: '2026-12-26', closed: true }] };
    expect(branchOpenStatus(hol, night)).toMatchObject({ open: false, reason: 'holiday' });

    const vms = buildVenues({ venues: [venue], offers: [baseOffer] }, buildOffers({ venues: [venue], offers: [baseOffer] }, 'kk', null, night), null, night);
    expect(vms[0].open).toBe(true); // branchB 24/7 ашық
    expect(vms[0].branch?.id).toBe('b-b');
  });

  it('#32.1: allowedBranches және km тек рұқсат етілген филиалдардан саналады', () => {
    const limited: SrvOffer = { ...baseOffer, rules: { branches: ['b-b'] } };
    expect(allowedBranches(venue, limited).map((b) => b.id)).toEqual(['b-b']);
    const here = { lat: 43.238, lng: 76.945 }; // дәл branchA үстінде
    const vmAll = buildOfferVM(baseOffer, venue, 'kk', here);
    const vmLim = buildOfferVM(limited, venue, 'kk', here);
    expect(vmAll.km).toBe(0);
    expect(vmLim.km).toBeGreaterThan(2);
    expect(vmLim.branches).toEqual(['b-b']);
  });
});
