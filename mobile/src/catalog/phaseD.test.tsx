// D-кезең (47-құжат): №21, №22, №23 мобиль каталог регрессия тесттері
import { branchOpenStatus, buildOffers, buildOfferVM, pickOfferBranch } from './model';
import type { Catalog, SrvBranch, SrvOffer, SrvVenue } from './types';

const branchNoCoords: SrvBranch = {
  id: 'b-nc', address: 'Байқоңыр 5', lat: null, lng: null,
  hours: { days: Array(7).fill({ on: true, open: '09:00', close: '21:00' }) },
  allowsCourier: false,
};
const branchClosedCourier: SrvBranch = {
  id: 'b-1', address: 'Абай 10', lat: 49.80, lng: 73.10,
  hours: { days: Array(7).fill({ on: true, open: '09:00', close: '18:00' }) },
  allowsCourier: true,
};
const branchOpenNoCourier: SrvBranch = {
  id: 'b-2', address: 'Достық 20', lat: 49.85, lng: 73.15,
  hours: null, is247: true,
  allowsCourier: false,
};
const branchNoSchedule: SrvBranch = {
  id: 'b-unk', address: 'Кестесіз 3', lat: 49.81, lng: 73.11,
  hours: null, is247: false, allowsCourier: false,
};

const venue: SrvVenue = {
  slug: 'v-d', name: 'D Cafe', kind: 'coffee', city: 'karaganda',
  rating: 4.8, reviewsCount: 30, acceptsPreorder: true, about: null, trust: null,
  branches: [branchClosedCourier, branchOpenNoCourier],
};

const baseOffer: SrvOffer = {
  slug: 'o-d', venueSlug: 'v-d', title: 'Латте · 4 кесе', titleRu: 'Латте · 4 чашки',
  category: null, kind: 'coffee', unitName: 'кесе', units: 4, price: 3200, regularUnitPrice: 1200,
  validDays: 30, sizes: null, details: null, rules: null,
  limit: null, photos: [], promoted: false, status: 'active',
  stats: { sold: 5, active: 2 }, saleUntil: null, createdAt: '2026-12-01T00:00:00Z',
};

describe('D-кезең: #21, #22, #23', () => {
  it('#21: көпкүндік түнгі мереке және кестесіз филиал', () => {
    const hol: SrvBranch = {
      id: 'b-h', address: 'Наурыз 1', lat: null, lng: null, hours: null, allowsCourier: false,
      holidays: [{ name: 'Наурыз', from: '2026-03-21', to: '2026-03-23', closed: false, open: '18:00', close: '02:00' }],
    };
    const night = new Date('2026-03-21T20:00:00Z'); // 2026-03-22 01:00 Almaty
    expect(branchOpenStatus(hol, night)).toMatchObject({ open: true, reason: 'holiday', closes: '02:00' });
    expect(branchOpenStatus(branchNoSchedule, night)).toEqual({ open: false, reason: 'unknown' });
  });

  it('#22: buildOfferVM open/courier өрістерін тек рұқсат етілген филиалдардан санайды, km == null қашықтыққа өтпейді', () => {
    const evening = new Date('2026-12-26T15:00:00Z'); // 20:00 Almaty (b-1 жабық, b-2 ашық)
    const onlyClosed: SrvOffer = { ...baseOffer, slug: 'o-closed', rules: { branches: ['b-1'] } };
    const onlyOpen: SrvOffer = { ...baseOffer, slug: 'o-open', rules: { branches: ['b-2'] } };
    const cat: Catalog = { venues: [venue], offers: [onlyClosed, onlyOpen] };
    const vms = buildOffers(cat, 'kk', { lat: 49.80, lng: 73.10 }, evening);
    const vmC = vms.find((x) => x.slug === 'o-closed')!;
    const vmO = vms.find((x) => x.slug === 'o-open')!;
    expect(vmC.open).toBe(false);
    expect(vmC.courier).toBe(true);
    expect(vmO.open).toBe(true);
    expect(vmO.courier).toBe(false);

    // Координатасыз филиалда km === null (500м сүзгісіне ілінбеуі тиіс: o.km != null && o.km <= dist)
    const vmNC = buildOfferVM(baseOffer, { ...venue, branches: [branchNoCoords] }, 'kk', { lat: 49.8, lng: 73.1 }, 0, evening);
    expect(vmNC.km).toBeNull();
    expect(vmNC.km != null && vmNC.km <= 0.5).toBe(false);
  });

  it('#23: pickOfferBranch координата болса ең жақын, болмаса ашық филиалды таңдайды', () => {
    const evening = new Date('2026-12-26T15:00:00Z'); // 20:00 Almaty
    const nearB2 = pickOfferBranch([branchClosedCourier, branchOpenNoCourier], { lat: 49.85, lng: 73.15 }, evening);
    expect(nearB2.branch?.id).toBe('b-2');
    expect(nearB2.km).toBe(0);

    const noLoc = pickOfferBranch([branchClosedCourier, branchOpenNoCourier], null, evening);
    expect(noLoc.branch?.id).toBe('b-2'); // b-1 жабық, b-2 ашық
  });
});
