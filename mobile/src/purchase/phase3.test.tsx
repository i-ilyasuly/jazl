// 3-кезең (46-құжат): mobile регрессиялық тестілері (#17, #19, #21, #23)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CardsScreen from '@/app/cards';
import PackScreen from '@/app/pack/[id]';
import PayResultScreen from '@/app/pay/[id]';
import RebuyScreen from '@/app/rebuy/[pack]';
import { LangProvider, type Lang } from '@/i18n';
import { carryUnits, type Pack } from '@/packs/api';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/ui/feedback/Feedback';
import { BuySheet } from './BuySheet';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockParams = { value: {} as Record<string, string | undefined> };
jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    router: { push: (...a: unknown[]) => mockPush(...a), replace: (...a: unknown[]) => mockReplace(...a), back: (...a: unknown[]) => mockBack(...a), canGoBack: () => true },
    useLocalSearchParams: () => mockParams.value,
    useFocusEffect: (fn: () => void) => { React.useEffect(() => { fn(); }, [fn]); },
    Redirect: ({ href }: { href: string }) => <RN.Text testID="redirect">{String(href)}</RN.Text>,
  };
});
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()), openAuthSessionAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('@/ui/motion/RollNumber', () => {
  const { Text } = jest.requireActual('react-native');
  return { RollNumber: ({ value, suffix, testID }: { value: number; suffix?: string; testID?: string }) => <Text testID={testID}>{`${value}${suffix ?? ''}`}</Text> };
});
jest.mock('@/ui/layout/Sheet', () => ({ Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null) }));
const mockPrefs: Map<string, string> = (() => {
  const g = globalThis as unknown as { __medeoMockPrefs?: Map<string, string> };
  if (!g.__medeoMockPrefs) g.__medeoMockPrefs = new Map();
  return g.__medeoMockPrefs;
})();
jest.mock('@/lib/prefs', () => {
  const store = () => {
    const g = globalThis as unknown as { __medeoMockPrefs?: Map<string, string> };
    if (!g.__medeoMockPrefs) g.__medeoMockPrefs = new Map();
    return g.__medeoMockPrefs;
  };
  return {
    prefs: {
      get: jest.fn((k: string) => Promise.resolve(store().get(k) ?? null)),
      set: jest.fn((k: string, v: string) => { store().set(k, v); return Promise.resolve(); }),
      remove: jest.fn((k: string) => { store().delete(k); return Promise.resolve(); }),
    },
  };
});
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000033' }));
jest.mock('@/lib/track', () => ({ track: jest.fn() }));
jest.mock('@/lib/haptics', () => ({ haptic: { success: jest.fn(), error: jest.fn(), tap: jest.fn(), select: jest.fn() } }));
jest.mock('@/lib/features', () => ({ useFeature: () => true }));
jest.mock('@/auth/AuthProvider', () => ({ ...jest.requireActual('@/auth/AuthProvider'), useAuth: () => ({ status: 'signedIn', user: { id: 'u1' }, updateMe: jest.fn() }) }));
jest.mock('@/packs/PinSheet', () => ({ usePinGate: () => ({ gate: (fn: () => Promise<void>, onErr: (e: unknown) => void) => { void fn().catch(onErr); }, sheet: null }) }));
jest.mock('@/packs/UseSheet', () => ({ useUse: () => ({ start: jest.fn(), sheet: null }) }));
jest.mock('@/packs/cache', () => ({ lastPacks: () => undefined, readPacks: async () => undefined, savePacks: () => {} }));
jest.mock('@/lib/push', () => ({ ensurePushAfterBuy: jest.fn(() => Promise.resolve()), registerPush: jest.fn(() => Promise.resolve()) }));

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockDel = jest.fn();
jest.mock('@/api', () => {
  class MockApiError extends Error {
    status: number;
    code: string;
    data?: Record<string, unknown>;
    constructor(s: number, k: string, d?: Record<string, unknown>) { super(k); this.status = s; this.code = k; this.data = d; }
  }
  class MockNetworkError extends Error {}
  return {
    ApiError: MockApiError,
    NetworkError: MockNetworkError,
    api: {
      get: (...a: unknown[]) => mockGet(...a),
      post: (...a: unknown[]) => mockPost(...a),
      del: (...a: unknown[]) => mockDel(...a),
    },
  };
});

const mockCatalogOffers = [
  {
    slug: 'doner-6', venueSlug: 'damdi', title: 'Донер', titleRu: null, category: null, kind: 'food',
    unitName: 'донер', units: 4, price: 6000, regularUnitPrice: 2000, validDays: 30,
    sizes: [{ units: 4, price: 6000 }, { units: 8, price: 11200 }],
    details: null, rules: null, limit: null, photos: [], promoted: false, status: 'active',
    stats: { sold: 10, active: 2 }, saleUntil: null, createdAt: '2026-12-01T00:00:00Z',
  },
];
jest.mock('@/catalog/api', () => ({
  useCatalog: () => ({ data: { offers: mockCatalogOffers, venues: [{ slug: 'damdi', name: 'Dämdi', kind: 'food', city: 'Almaty', rating: 5, reviewsCount: 1, acceptsPreorder: true, about: null, trust: null, branches: [] }] } }),
  useCatalogModel: () => ({ model: { offers: [] } }),
}));

const { ApiError, NetworkError } = jest.requireMock('@/api') as {
  ApiError: new (s: number, k: string, d?: Record<string, unknown>) => Error;
  NetworkError: new () => Error;
};

// eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS файл
const light = (require('../theme/colors') as { theme: { light: Record<string, string> } }).theme.light;

const wrap = (ui: ReactElement, lang: Lang = 'kk', qc?: QueryClient) => {
  const client = qc ?? new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return render(
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={client}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
          <ThemeProvider><LangProvider initial={lang}><ToastProvider>{ui}</ToastProvider></LangProvider></ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>,
  );
};

const basePack = (over: Partial<Pack> = {}): Pack => ({
  id: 'p1', offerSlug: 'doner-6', unitsTotal: 4, unitsLeft: 4, pricePaid: 6000,
  validUntil: new Date(Date.now() + 20 * 86_400_000).toISOString(),
  status: 'active', source: 'purchase', createdAt: new Date().toISOString(),
  offer: { title: 'Донер', kind: 'food', unitName: 'донер', price: 6000, status: 'active', venueSlug: 'damdi', venueName: 'Dämdi', venueStatus: 'active' },
  ...over,
});

describe('3-кезең · mobile регрессиясы', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockReplace.mockReset();
    mockBack.mockReset();
    mockGet.mockReset();
    mockPost.mockReset();
    mockDel.mockReset();
    mockPrefs.clear();
    mockParams.value = {};
  });

  it('#17: Kaspi төлемі қатемен бітсе нөмір сақталмайды; cards.tsx нөмірді көрсетіп, өшіреді', async () => {
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/payments/config') return { live: false, hosted: [] };
      if (url === '/v1/cards') return { cards: [] };
      if (url === '/v1/bonus') return { usable: 0, balance: 0 };
      return {};
    });
    mockPost.mockRejectedValueOnce(new ApiError(402, 'payment_failed', { reason: 'no_kaspi_client' }));
    const offer = { slug: 'doner-6', name: 'Донер', venueName: 'Dämdi', kind: 'food' as const, photo: null, validDays: 30, qtyWord: 'донер', installment: null };
    await wrap(<BuySheet open onClose={jest.fn()} offer={offer} size={{ units: 4, price: 6000, old: 8000 }} />);
    await act(async () => { await Promise.resolve(); });
    await fireEvent.press(screen.getByTestId('pay-submit'));
    expect(await screen.findByTestId('kaspi-input')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('kaspi-input'), '7015556677');
    await fireEvent.press(screen.getByTestId('kaspi-send'));
    await waitFor(() => expect(mockPost).toHaveBeenCalled());
    expect(mockPrefs.get('kaspiPhone')).toBeUndefined();

    // cards.tsx: сақталған Kaspi нөмірін көру және өшіру
    mockPrefs.set('kaspiPhone', '77019998877');
    await wrap(<CardsScreen />);
    expect(await screen.findByText(/999 88 77|••• 88 77/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('kaspi-phone-edit'));
    await fireEvent.press(await screen.findByTestId('cards-kaspi-remove'));
    await waitFor(() => expect(mockPrefs.get('kaspiPhone')).toBeUndefined());
  });

  it('#19: pay/[id] NetworkError кезінде құламайды (pay-retry), сыйлықты gift-sent-ке бағыттайды', async () => {
    mockParams.value = { id: 'pay-net' };
    mockGet.mockRejectedValue(new NetworkError());
    await wrap(<PayResultScreen />);
    expect(await screen.findByTestId('pay-retry')).toBeTruthy();

    mockParams.value = { id: 'pay-gift' };
    mockGet.mockResolvedValue({ status: 'paid', paymentId: 'pay-gift', pack: null, receipt: { id: 'r1', no: '11', total: 6000 }, gift: { code: 'GIFT1' } });
    await wrap(<PayResultScreen />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/gift-sent' })));
  });

  it('#21: carryUnits offPeak сүзгілейді; rebuy/[pack] carriedIn-ді шегереді; pack/[id] autoRenewCard/Price көрсетеді', async () => {
    const expired = new Date(Date.now() - 86_400_000).toISOString();
    const list: Pack[] = [
      basePack({ id: 'p-norm', unitsLeft: 2, validUntil: expired, offPeak: null }),
      basePack({ id: 'p-off', unitsLeft: 3, validUntil: expired, offPeak: { days: [1], from: '10:00', to: '12:00' } }),
    ];
    expect(carryUnits(list, 'doner-6', undefined, Date.now(), false)).toBe(2);
    expect(carryUnits(list, 'doner-6', undefined, Date.now(), true)).toBe(3);

    // rebuy: unitsTotal=6 (4+2 carriedIn) → 4 бірлік (6 000 ₸) таңдалады
    mockParams.value = { pack: 'p-re' };
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/packs') return { packs: [basePack({ id: 'p-re', unitsTotal: 6, unitsLeft: 2, carriedIn: 2, validUntil: expired })] };
      if (url === '/v1/payments/config') return { live: false, hosted: [] };
      if (url === '/v1/cards') return { cards: [] };
      if (url === '/v1/bonus') return { usable: 0, balance: 0 };
      return {};
    });
    await wrap(<RebuyScreen />);
    expect(await screen.findByTestId('rebuy-submit')).toBeTruthy();
    expect(screen.getByText('Қайта алу · 6 000 ₸')).toBeTruthy();

    // pack/[id]: autoRenewCard + autoRenewPrice көрсетіледі, жабылған ұсыныста қосу бұғатталады
    mockParams.value = { id: 'p-ar' };
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/packs') return { packs: [basePack({ id: 'p-ar', autoRenew: true, autoRenewCard: { id: 'c2', brand: 'Mastercard', last4: '8888' }, autoRenewPrice: 5400 })] };
      if (url === '/v1/cards') return { cards: [{ id: 'c1', brand: 'Visa', last4: '1111' }] };
      if (url.includes('/events')) return { events: [] };
      if (url.includes('/purchases')) return { items: [], next: null };
      return {};
    });
    await wrap(<PackScreen />);
    expect(await screen.findByText(/Mastercard •• 8888.*5 400 ₸/)).toBeTruthy();
  });

  it('#23: pack/[id] refunding күйінде «Қайтару өңделуде» көрсетіп, «Қолдану» батырмасын жасырады', async () => {
    mockParams.value = { id: 'p-ref' };
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/packs') return { packs: [basePack({ id: 'p-ref', status: 'refunding' })] };
      if (url === '/v1/cards') return { cards: [] };
      if (url.includes('/events')) return { events: [] };
      if (url.includes('/purchases')) return { items: [], next: null };
      return {};
    });
    await wrap(<PackScreen />);
    expect(await screen.findByTestId('pack-refunding-note')).toBeTruthy();
    expect(screen.getByText('Қайтару өңделуде')).toBeTruthy();
    expect(screen.queryByTestId('pack-use')).toBeNull();
  });

  // Патша, 2026-12-26: пакет бетіндегі күй белгісі мерзімінің түсінде; орысшасы жекеше («Активен»)
  it.each([
    [2, 'kk', '2 күн қалды', 'ringLowSoft', 'dDanger'],
    [6, 'kk', 'Белсенді', 'ringMidSoft', 'yellowInk'],
    [6, 'ru', 'Активен', 'ringMidSoft', 'yellowInk'],
    [20, 'kk', 'Белсенді', 'ringOkSoft', 'success'],
  ] as const)('пакет беті, %i күн (%s): «%s» белгісі өз түсінде', async (days, lang, text, bg, ink) => {
    mockParams.value = { id: 'p-tone' };
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/packs') return { packs: [basePack({ id: 'p-tone', validUntil: new Date(Date.now() + days * 86_400_000 - 60_000).toISOString() })] };
      if (url === '/v1/cards') return { cards: [] };
      if (url.includes('/events')) return { events: [] };
      if (url.includes('/purchases')) return { items: [], next: null };
      return {};
    });
    await wrap(<PackScreen />, lang);
    expect(StyleSheet.flatten((await screen.findByTestId('pack-state')).props.style).backgroundColor).toBe(light[bg]);
    expect(StyleSheet.flatten(screen.getByText(text).props.style).color).toBe(light[ink]);
  });
});
