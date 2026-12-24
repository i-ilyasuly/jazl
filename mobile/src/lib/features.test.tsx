// Қосымша мүмкіндіктердің қосқыштары: әдепкіде өшірулі, телефондағы көшірме, ескіруі, байланыс жоқта, сілтемелер, пакет күйлері
import AsyncStorage from '@react-native-async-storage/async-storage';

import { burnedUnits, carryUnits, packState, type Pack } from '@/packs/api';
import { payError } from '@/purchase/api';
import { FEATURES, featureStore, KEEP_MS } from './feature-store';
import { allOff, allOn } from './features.testutil';
import { pathForStart } from './start';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, Redirect: () => null }));

const KEY = 'medeo.features';
const fresh = (): typeof featureStore => { let m!: typeof featureStore; jest.isolateModules(() => { m = jest.requireActual<{ featureStore: typeof featureStore }>('./feature-store').featureStore; }); return m; };
const state = (s: typeof featureStore) => FEATURES.map((k) => s.get(k));
beforeEach(() => AsyncStorage.clear());

describe('қосқыштар қоймасы', () => {
  it('ештеңе келмесе — бесеуі де өшірулі', () => {
    const s = fresh();
    expect(state(s)).toEqual([false, false, false, false, false]);
    expect(s.known()).toBe(false);
  });
  it('серверден тек нақты true ғана қосады, ескі сервердің жауабы (features жоқ) — өшірулі', () => {
    const s = fresh();
    s.set({ gifts: true, bonus: 'true', extendPaid: 1, extendFree: null, installment: 'on' });
    expect(state(s)).toEqual([true, false, false, false, false]);
    s.set(undefined);
    expect(state(s)).toEqual([false, false, false, false, false]);
    expect(s.known()).toBe(true);
  });
  it('соңғы мән телефонда қалады: келесі ашылғанда бірден дұрыс, 24 сағаттан ескі болса — өшірулі', async () => {
    fresh().set({ gifts: true });
    await new Promise((r) => setTimeout(r, 0));
    const next = fresh(); await next.prime();
    expect(next.get('gifts')).toBe(true);
    expect(next.known()).toBe(false); // сервердің жауабын әлі күтеміз
    await AsyncStorage.setItem(KEY, JSON.stringify({ at: Date.now() - KEEP_MS - 1000, v: { gifts: true } }));
    const old = fresh(); await old.prime();
    expect(old.get('gifts')).toBe(false);
    await AsyncStorage.setItem(KEY, '{бұзылған');
    const bad = fresh(); await bad.prime();
    expect(bad.get('gifts')).toBe(false);
  });
  it('байланыс жоқ — өшірулі; кеш оқылған көшірме сервердің жауабын баспайды', async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify({ at: Date.now(), v: { gifts: true } }));
    const s = fresh(); s.off(); await s.prime();
    expect(s.get('gifts')).toBe(false);
  });
});

describe('сілтеме мен хабарлама кілттері', () => {
  it('өшірулі: сыйлық пен бонус кілті — Басты бет, қалғаны бұрынғыдай', () => {
    allOff();
    for (const s of ['gift_ab12cd34ef', 'p_gifts', 'p_bonus']) expect(pathForStart(s)).toBe('/');
    expect(pathForStart('p_savings')).toBe('/savings');
    expect(pathForStart('offer_doner')).toBe('/offer/doner');
  });
  it('қосулы: өз беттері', () => {
    allOn();
    expect(['gift_ab12cd34ef', 'p_gifts', 'p_bonus'].map(pathForStart)).toEqual(['/gift-open/ab12cd34ef', '/gifts', '/bonus']);
  });
  it('сервердің feature_off жауабы түсінікті мәтінге айналады', () => { expect(payError('feature_off')).toBe('Бұл мүмкіндік қазір өшірулі'); });
});

describe('пакет күйі және көшетін бірлік', () => {
  const NOW = Date.parse('2026-12-24T07:00:00Z'), D = 86_400_000;
  const p = (x: Partial<Pack>): Pack => ({ id: 'a', offerSlug: 'toy', unitsTotal: 4, unitsLeft: 2, pricePaid: 6000, validUntil: new Date(NOW + 10 * D).toISOString(), status: 'active', source: 'purchase', createdAt: new Date(NOW - 20 * D).toISOString(), bonusScope: 'none', ...x });
  const ago = (d: number) => new Date(NOW - d * D).toISOString();
  it('мерзімі өтті → 3 күн көшіруге болады → жабылды', () => {
    expect(packState(p({ validUntil: ago(1) }), NOW)).toBe('expired');
    expect(packState(p({ validUntil: ago(3.1) }), NOW)).toBe('closed');
    expect(packState(p({ validUntil: ago(4), status: 'expired', unitsLeft: 0, burned: 2 }), NOW)).toBe('closed');
    expect(packState(p({ validUntil: ago(4), status: 'used', unitsLeft: 0 }), NOW)).toBe('used');
  });
  it('күйген саны: сервер жазғаны; бұрынғы шартпен сатылған пакетте «күйді» деп айтылмайды', () => {
    expect(burnedUnits(p({ unitsLeft: 0, burned: 2 }))).toBe(2);
    expect(burnedUnits(p({ unitsLeft: 2 }))).toBe(2);
    expect(burnedUnits(p({ unitsLeft: 2, bonusScope: 'venue' }))).toBe(0);
    expect(burnedUnits(p({ unitsLeft: 2, bonusScope: undefined }))).toBe(0); // ескі сервер
  });
  it('көшетіні: таңдалған пакет + сол ұсыныстың мерзімі өткеніне 3 күн болмағандары', () => {
    const list = [p({ id: 'on' }), p({ id: 'over1', validUntil: ago(1), unitsLeft: 1 }), p({ id: 'over2', validUntil: ago(2.9), unitsLeft: 3 }), p({ id: 'late', validUntil: ago(3.5), unitsLeft: 4 }), p({ id: 'other', offerSlug: 'latte', validUntil: ago(1) })];
    expect(carryUnits(list, 'toy', undefined, NOW)).toBe(4);
    expect(carryUnits(list, 'toy', 'on', NOW)).toBe(6);
    expect(carryUnits(undefined, 'toy')).toBe(0);
  });
});
