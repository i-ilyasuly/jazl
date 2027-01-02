// E-кезең (47-құжат): №31, №34.5, №34.12 мобиль регрессия тесттері
import fs from 'node:fs';
import { timeUntilText } from './catalog/model';
import { canRefund, type Pack } from './packs/api';

jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-0000000000ee' }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ status: 'signedIn' }) }));
jest.mock('@/api', () => ({ api: { get: jest.fn(), post: jest.fn() }, NetworkError: class extends Error {} }));

const basePack = (over: Partial<Pack> = {}): Pack => ({
  id: 'p-1',
  offerSlug: 'doner',
  unitsTotal: 4,
  unitsLeft: 4,
  pricePaid: 6000,
  validUntil: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  status: 'expired',
  source: 'purchase',
  createdAt: new Date(Date.now() - 5 * 86_400_000).toISOString(),
  ...over,
});

describe('E-кезең: №31, №34.5, №34.12', () => {
  it('№31: favorites.tsx picks қаламен сүзеді, cheap бағамен сұрыптайды, таусылғанға белгі шығарады', () => {
    const src = fs.readFileSync(require.resolve('./app/(tabs)/favorites.tsx'), 'utf8');
    expect(src).toContain('inCity(model?.offers ?? [], city)');
    expect(src).toContain('a.price - b.price || a.order - b.order');
    expect(src).toContain('|| a.order - b.order');
    expect(src).toContain("'Осы айға таусылды'");
  });

  it('№34.5: canRefund 14 күн ішінде мерзімі өткен (expired) және қолданылмаған пакетке рұқсат береді', () => {
    const now = Date.now();
    expect(canRefund(basePack({ status: 'expired', unitsLeft: 4, unitsTotal: 4, createdAt: new Date(now - 5 * 86_400_000).toISOString() }), now)).toBe(true);
    expect(canRefund(basePack({ status: 'active', unitsLeft: 4, unitsTotal: 4, createdAt: new Date(now - 5 * 86_400_000).toISOString() }), now)).toBe(true);
    // 14 күннен өтсе не бірлік жұмсалса — болмайды
    expect(canRefund(basePack({ status: 'expired', createdAt: new Date(now - 15 * 86_400_000).toISOString() }), now)).toBe(false);
    expect(canRefund(basePack({ status: 'expired', unitsLeft: 3 }), now)).toBe(false);
    expect(canRefund(basePack({ status: 'expired', source: 'gift' }), now)).toBe(false);
  });

  it('№34.12: timeUntilText қазақша үндестік жалғауларын дұрыс қояды', () => {
    expect(timeUntilText('19:00', 'kk')).toBe('19:00-ға дейін');
    expect(timeUntilText('23:00', 'kk')).toBe('23:00-ке дейін');
  });
});
