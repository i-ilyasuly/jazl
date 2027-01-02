// 6-кезең (46-құжат): mobile регрессиялық тестілері (#34 A, #35, #36, #37 A)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OfferScreen from '@/app/offer/[slug]';
import PackScreen from '@/app/pack/[id]';
import PurchasesScreen from '@/app/purchases';
import { LangProvider, type Lang } from '@/i18n';
import type { Pack } from '@/packs/api';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/ui/feedback/Feedback';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockParams = { value: {} as Record<string, string | undefined> };
const mockNav = { addListener: () => () => undefined };
const mockFeatures: Record<string, boolean> = { gifts: true, bonus: true, extendFree: true, extendPaid: true, installment: true };

jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), replace: (...a: unknown[]) => mockReplace(...a), back: (...a: unknown[]) => mockBack(...a), canGoBack: () => true },
  useLocalSearchParams: () => mockParams.value,
  useNavigation: () => mockNav,
  useFocusEffect: jest.fn(),
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text testID="redirect">{String(href)}</Text>;
  },
}));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000066' }));
jest.mock('@/ui/motion/RollNumber', () => {
  const { Text } = jest.requireActual('react-native');
  return { RollNumber: ({ value, suffix, testID }: { value: number; suffix?: string; testID?: string }) => <Text testID={testID}>{`${value}${suffix ?? ''}`}</Text> };
});
jest.mock('@/ui/motion/FlowMoney', () => {
  const { Text } = jest.requireActual('react-native');
  return { FlowMoney: ({ value, testID }: { value: number; testID?: string }) => <Text testID={testID}>{String(value)}</Text> };
});
jest.mock('@/ui/layout/Sheet', () => ({
  Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null),
}));
jest.mock('@/lib/features', () => ({
  useFeature: (k: string) => mockFeatures[k] ?? false,
}));
jest.mock('@/lib/track', () => ({ track: jest.fn() }));
jest.mock('@/lib/haptics', () => ({ haptic: { success: jest.fn(), error: jest.fn(), tap: jest.fn(), selection: jest.fn() } }));
jest.mock('@/auth/AuthProvider', () => ({
  ...jest.requireActual('@/auth/AuthProvider'),
  useAuth: () => ({ status: 'signedIn', user: { id: 'u1', firstName: 'Test', city: 'karaganda' }, requireAuth: () => true, updateMe: jest.fn() }),
}));
jest.mock('@/location/LocationProvider', () => ({ useLocation: () => ({ coords: null, perm: 'denied', asked: true, request: jest.fn() }) }));
jest.mock('@/packs/PinSheet', () => ({ usePinGate: () => ({ gate: (fn: () => Promise<void>) => { void fn(); }, sheet: null }) }));
jest.mock('@/packs/UseSheet', () => ({ useUse: () => ({ start: jest.fn(), sheet: null }) }));
jest.mock('@/packs/cache', () => ({ lastPacks: () => undefined, readPacks: async () => undefined, savePacks: () => {} }));
jest.mock('@/lib/prefs', () => ({ prefs: { get: jest.fn(() => Promise.resolve(null)), set: jest.fn(() => Promise.resolve()), remove: jest.fn(() => Promise.resolve()) } }));

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('@/api', () => {
  class MockApiError extends Error {
    status: number;
    code: string;
    constructor(s: number, k: string) { super(k); this.status = s; this.code = k; }
  }
  class MockNetworkError extends Error {}
  return {
    API_BASE: 'https://medeo.test',
    ApiError: MockApiError,
    NetworkError: MockNetworkError,
    api: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), del: jest.fn(() => Promise.resolve({})) },
  };
});

const dayMs = 86_400_000;
const isoIn = (days: number) => new Date(Date.now() + days * dayMs).toISOString();

const baseOffer = (over: object = {}) => ({
  slug: 'doner-p6', venueSlug: 'damdi', title: 'Донер · 4 дана', titleRu: null, titleEn: null, category: null,
  kind: 'food' as const, unitName: 'донер', units: 4, price: 6000, regularUnitPrice: 2000, validDays: 30,
  sizes: [{ units: 4, price: 6000 }], details: null, rules: { installment: [3, 6] }, limit: null,
  photos: [], promoted: false, status: 'active' as const, stats: { sold: 1, active: 1 }, saleUntil: null, createdAt: isoIn(-10),
  ...over,
});
const baseVenue = { slug: 'damdi', name: 'Dämdi', kind: 'food' as const, city: 'Қарағанды', rating: 4.8, reviewsCount: 5, acceptsPreorder: true, about: null, trust: null, branches: [] };
let mockOffers = [baseOffer()];
jest.mock('@/catalog/api', () => ({
  useCatalog: () => ({ data: { venues: [baseVenue], offers: mockOffers }, isLoading: false, isError: false }),
  useCatalogModel: () => ({ model: { offers: [], venues: [] } }),
}));

const basePack = (over: Partial<Pack> = {}): Pack => ({
  id: 'pk-p6', offerSlug: 'doner-p6', unitsTotal: 4, unitsLeft: 2, pricePaid: 6000,
  validUntil: isoIn(4.5), status: 'active', source: 'purchase', createdAt: isoIn(-20),
  freeExtendUsed: false, extendLeft: 60,
  offer: { title: 'Донер', kind: 'food', unitName: 'донер', price: 6000, status: 'active', venueSlug: 'damdi', venueName: 'Dämdi', venueStatus: 'active', extend: true },
  ...over,
});

const wrap = (ui: ReactElement, lang: Lang = 'kk') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return render(
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={qc}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
          <ThemeProvider><LangProvider initial={lang}><ToastProvider>{ui}</ToastProvider></LangProvider></ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>,
  );
};

describe('6-кезең · mobile регрессиясы', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockReplace.mockReset();
    mockBack.mockReset();
    mockGet.mockReset();
    mockPost.mockReset();
    mockParams.value = {};
    mockOffers = [baseOffer()];
    Object.assign(mockFeatures, { gifts: true, bonus: true, extendFree: true, extendPaid: true, installment: true });
  });

  it('#34 A: ≤ 5 күн қалғанда тегін ұзарту көрінеді; 6+ күнде және offer.extend=false кезде көрінбейді', async () => {
    Object.assign(mockFeatures, { extendFree: true, extendPaid: false });
    mockParams.value = { id: 'pk-p6' };
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/packs') return { packs: [basePack({ validUntil: isoIn(4.5) })] };
      if (url === '/v1/payments/config') return { live: false, hosted: [] };
      if (url === '/v1/cards') return { cards: [] };
      if (url.startsWith('/v1/me/purchases')) return { items: [], next: null };
      if (url.includes('/events')) return { events: [] };
      return {};
    });
    const r1 = await wrap(<PackScreen />);
    expect(await screen.findByTestId('pack-extend')).toBeTruthy();
    await r1.unmount();

    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/packs') return { packs: [basePack({ validUntil: isoIn(10) })] };
      if (url === '/v1/payments/config') return { live: false, hosted: [] };
      if (url === '/v1/cards') return { cards: [] };
      if (url.startsWith('/v1/me/purchases')) return { items: [], next: null };
      if (url.includes('/events')) return { events: [] };
      return {};
    });
    const r2 = await wrap(<PackScreen />);
    await waitFor(() => expect(screen.getByTestId('pack')).toBeTruthy());
    expect(screen.queryByTestId('pack-extend')).toBeNull();
    await r2.unmount();

    Object.assign(mockFeatures, { extendFree: true, extendPaid: true });
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/packs') return { packs: [basePack({ validUntil: isoIn(2), offer: { title: 'Донер', kind: 'food', unitName: 'донер', price: 6000, status: 'active', venueSlug: 'damdi', venueName: 'Dämdi', venueStatus: 'active', extend: false } })] };
      if (url === '/v1/payments/config') return { live: false, hosted: [] };
      if (url === '/v1/cards') return { cards: [] };
      if (url.startsWith('/v1/me/purchases')) return { items: [], next: null };
      if (url.includes('/events')) return { events: [] };
      return {};
    });
    await wrap(<PackScreen />);
    await waitFor(() => expect(screen.getByTestId('pack')).toBeTruthy());
    expect(screen.queryByTestId('pack-extend')).toBeNull();
  });

  it('#35: 14 күн (1 000 ₸) / 30 күн (2 000 ₸) ақылы ұзарту UI жұмыс істейді', async () => {
    mockParams.value = { id: 'pk-p6' };
    mockPost.mockResolvedValueOnce({ ok: true, validUntil: isoIn(18) });
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/packs') return { packs: [basePack({ validUntil: isoIn(4), freeExtendUsed: false })] };
      if (url === '/v1/payments/config') return { live: false, hosted: [] };
      if (url === '/v1/cards') return { cards: [] };
      if (url.startsWith('/v1/me/purchases')) return { items: [], next: null };
      if (url.includes('/events')) return { events: [] };
      return {};
    });
    await wrap(<PackScreen />);
    await fireEvent.press(await screen.findByTestId('pack-extend'));
    expect(screen.getByTestId('extend-opt-7')).toBeTruthy();
    expect(screen.getByTestId('extend-opt-14')).toBeTruthy();
    expect(screen.getByTestId('extend-opt-30')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('extend-opt-14'));
    await fireEvent.press(screen.getByTestId('extend-yes'));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith('/v1/packs/pk-p6/extend', expect.objectContaining({ days: 14 })));
  });

  it('#36: HALYK_INSTALLMENT=off болса offer-installment жасырылады; қосулыда BuySheet installment-ты алдын ала таңдайды', async () => {
    mockParams.value = { slug: 'doner-p6' };
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/payments/config') return { live: false, hosted: [{ id: 'halyk', test: true, qr: true, installment: false }] };
      if (url === '/v1/packs') return { packs: [] };
      if (url === '/v1/cards') return { cards: [] };
      if (url === '/v1/waits') return { slugs: [] };
      if (url === '/v1/favorites') return { count: { offers: 0, venues: 0 }, items: [] };
      if (url.startsWith('/v1/catalog/reviews')) return { count: 0, avg: null, reviews: [] };
      if (url.startsWith('/v1/bonus')) return { usable: 0, balance: 0 };
      return {};
    });
    const r1 = await wrap(<OfferScreen />);
    await act(async () => { await new Promise((res) => setTimeout(res, 220)); });
    expect(screen.queryByTestId('offer-installment')).toBeNull();
    await r1.unmount();

    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/payments/config') return { live: false, hosted: [{ id: 'halyk', test: true, qr: true, installment: true }] };
      if (url === '/v1/packs') return { packs: [] };
      if (url === '/v1/cards') return { cards: [] };
      if (url === '/v1/waits') return { slugs: [] };
      if (url === '/v1/favorites') return { count: { offers: 0, venues: 0 }, items: [] };
      if (url.startsWith('/v1/catalog/reviews')) return { count: 0, avg: null, reviews: [] };
      if (url.startsWith('/v1/bonus')) return { usable: 0, balance: 0 };
      return {};
    });
    await wrap(<OfferScreen />);
    await act(async () => { await new Promise((res) => setTimeout(res, 220)); });
    await fireEvent.press(screen.getByTestId('offer-installment'));
    await waitFor(() => expect(screen.getByTestId('buy-sheet')).toBeTruthy());
    mockPost.mockResolvedValueOnce({ status: 'action_required', paymentId: 'pay-inst', confirmUrl: null });
    await fireEvent.press(screen.getByTestId('pay-submit'));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith('/v1/purchases', expect.objectContaining({
      offerSlug: 'doner-p6',
      method: 'card',
      card: { hosted: true, provider: 'halyk', installment: true },
    })));
  });

  it('#37 A: features.bonus=false кезде сатып алу тарихында «−X ₸ бонус» белгісі көрсетілмейді', async () => {
    mockFeatures.bonus = false;
    mockGet.mockImplementation(async (url: string) => {
      if (url.startsWith('/v1/me/purchases')) return {
        next: null,
        items: [{ id: 'pay1', at: isoIn(-2), amount: 5500, bonus: 500, total: 6000, method: 'card', label: 'Visa •• 4417', auto: false, status: 'paid', refunded: 0, count: 1, title: 'Донер', units: 4, unitName: 'донер', venue: 'Dämdi', kind: 'food', photo: null, packId: 'pk-p6' }],
      };
      if (url === '/v1/packs') return { packs: [] };
      if (url.startsWith('/v1/me/history')) return { items: [] };
      return {};
    });
    await wrap(<PurchasesScreen />);
    expect(await screen.findByTestId('purchase-pay1')).toBeTruthy();
    expect(screen.queryByText(/бонус/)).toBeNull();
  });
});
