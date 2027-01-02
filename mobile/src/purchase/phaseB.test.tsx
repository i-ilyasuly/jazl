// B-кезең (47-құжат): №6, №13, №15, №16 mobile регрессиялық тестілері
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Text as RNText } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LangProvider } from '@/i18n';
import type { Pack } from '@/packs/api';
import { useOfferChoices } from '@/packs/Choice';
import { EmptyBody } from '@/packs/ScanSheets';
import { usePackVMs } from '@/packs/view';
import { useDeleteAccount } from '@/profile/useDeleteAccount';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/ui/feedback/Feedback';
import RebuyDone from '@/app/rebuy-done';
import { BuySheet } from './BuySheet';

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), replace: (...a: unknown[]) => mockReplace(...a), back: jest.fn(), navigate: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()), openAuthSessionAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('@/ui/motion/RollNumber', () => {
  const { Text } = jest.requireActual('react-native');
  return { RollNumber: ({ value, suffix, testID }: { value: number; suffix?: string; testID?: string }) => <Text testID={testID}>{`${value}${suffix ?? ''}`}</Text> };
});
jest.mock('@/ui/layout/Sheet', () => ({ Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null) }));
jest.mock('@/ui/motion/Confetti', () => ({ Confetti: () => null }));
jest.mock('@/lib/prefs', () => ({
  prefs: {
    get: jest.fn(() => Promise.resolve('77011234567')),
    set: jest.fn(() => Promise.resolve()),
    remove: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-0000000000bb' }));
jest.mock('@/lib/track', () => ({ track: jest.fn() }));
jest.mock('@/lib/haptics', () => ({ haptic: { success: jest.fn(), error: jest.fn(), tap: jest.fn(), select: jest.fn(), warning: jest.fn() } }));
jest.mock('@/lib/features', () => ({ useFeature: () => false }));
jest.mock('@/auth/AuthProvider', () => ({
  ...jest.requireActual('@/auth/AuthProvider'),
  useAuth: () => ({ status: 'signedIn', user: { id: 'u1' }, updateMe: jest.fn(), forget: jest.fn() }),
}));
jest.mock('@/packs/PinSheet', () => ({
  usePinGate: () => ({ gate: (fn: () => void) => fn(), sheet: null }),
}));
jest.mock('@/profile/sheets', () => {
  const { Text } = jest.requireActual('react-native');
  return { DeleteSheet: ({ open, lines }: { open: boolean; lines: string[] }) => (open ? <>{lines.map((l, i) => <Text key={i} testID={`del-line-${i}`}>{l}</Text>)}</> : null) };
});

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
    ApiError: MockApiError,
    NetworkError: MockNetworkError,
    api: {
      get: (...a: unknown[]) => mockGet(...a),
      post: (...a: unknown[]) => mockPost(...a),
      del: jest.fn(() => Promise.resolve({})),
    },
  };
});

const liveCatalog = {
  venues: [{ slug: 'damdi', name: 'Dämdi', kind: 'food', city: 'Алматы', rating: 4.8, reviewsCount: 20, branches: [] }],
  offers: [{
    slug: 'doner',
    venueSlug: 'damdi',
    kind: 'food',
    title: 'Донер',
    unitName: 'литр',
    price: 10800,
    units: 12,
    regularUnitPrice: 1200,
    validDays: 30,
    status: 'active',
    sizes: [{ units: 12, price: 10800 }, { units: 15, price: 13000 }],
    rules: { planOnly: true, preorder: true },
    details: { choices: [{ key: 'sauce', title: 'Соус', items: ['Ащы'] }] },
    photos: [],
  }],
};

jest.mock('@/catalog/api', () => ({
  useCatalog: () => ({ data: liveCatalog }),
  useCatalogModel: () => ({ model: { offers: [] } }),
}));

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={qc}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
          <ThemeProvider><LangProvider initial="kk"><ToastProvider>{children}</ToastProvider></LangProvider></ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
  return { qc, Wrapper };
}

describe('B-кезең (47-құжат) mobile регрессиялық тестілері', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockReplace.mockClear();
    mockGet.mockReset();
    mockPost.mockReset();
    mockParams = {};
  });

  it('№6: useDeleteAccount [object Object] шығармай activePacks.value, carryCount, giftCount көрсетеді', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/v1/me/delete-preview') {
        return Promise.resolve({
          ok: true,
          canDelete: true,
          blockers: [],
          activePacks: { count: 2, units: 5, value: 4000 },
          carryPacks: { count: 1, units: 1, value: 1000 },
          pendingGifts: { count: 1, value: 4000 },
          activeOrders: { blocking: 0, cancellable: 0 },
          pendingRefunds: { count: 0, amount: 0 },
          bonus: 0,
          totalValue: 9000,
        });
      }
      if (url === '/v1/packs') return Promise.resolve({ packs: [] });
      return Promise.resolve({});
    });

    const { qc, Wrapper } = makeWrapper();
    function Host() {
      const del = useDeleteAccount();
      return (
        <>
          <RNText testID="open-del" onPress={del.open}>open</RNText>
          {del.sheet}
        </>
      );
    }
    const view = await render(<Host />, { wrapper: Wrapper });
    try {
      fireEvent.press(screen.getByTestId('open-del'));
      await waitFor(() => expect(screen.getByTestId('del-line-0').props.children).toBe('2 белсенді пакет (4 000 ₸) жабылады'));
      expect(screen.getByTestId('del-line-1').props.children).toContain('1');
      expect(screen.getByTestId('del-line-2').props.children).toContain('1');
      expect(screen.queryByText(/\[object Object\]/)).toBeNull();
    } finally {
      await qc.cancelQueries();
      await view.unmount();
      qc.clear();
    }
  });

  it('№13: usePackVMs және useOfferChoices тірі каталогтан offer_snapshot-ты басым етеді', async () => {
    const { qc, Wrapper } = makeWrapper();
    const pack: Pack = {
      id: 'pk-13',
      offerSlug: 'doner',
      unitsTotal: 4,
      unitsLeft: 4,
      pricePaid: 4000,
      valueTotal: 4000,
      validUntil: '2027-01-25T00:00:00Z',
      status: 'active',
      source: 'purchase',
      createdAt: '2026-12-25T00:00:00Z',
      offer: {
        title: 'Донер',
        kind: 'food',
        unitName: 'кесе',
        price: 4000,
        status: 'active',
        planOnly: false,
        preorder: false,
        choices: [],
        venueSlug: 'damdi',
        venueName: 'Dämdi',
      },
    };
    const vmHook = await renderHook(() => usePackVMs([pack]), { wrapper: Wrapper });
    expect(vmHook.result.current[0].planOnly).toBe(false);
    expect(vmHook.result.current[0].preorder).toBe(false);
    expect(vmHook.result.current[0].unitWord(1)).toBe('кесе');
    await vmHook.unmount();

    const chHook = await renderHook(() => useOfferChoices('doner', undefined, []), { wrapper: Wrapper });
    expect(chHook.result.current.list).toEqual([]);
    await chHook.unmount();
    await qc.cancelQueries();
    qc.clear();
  });

  it('№15: carriedIn бар пакетте unitPrice=900 және EmptyBody қайта алу өлшемі 12 (15 емес), үнем valueTotal бойынша', async () => {
    const { qc, Wrapper } = makeWrapper();
    const pack: Pack = {
      id: 'pk-15',
      offerSlug: 'doner',
      unitsTotal: 15,
      unitsLeft: 0,
      carriedIn: 3,
      pricePaid: 10800,
      valueTotal: 13500,
      validUntil: '2027-01-25T00:00:00Z',
      status: 'used',
      source: 'rebuy',
      createdAt: '2026-12-25T00:00:00Z',
      offer: {
        title: 'Донер',
        kind: 'food',
        unitName: 'донер',
        price: 10800,
        status: 'active',
        planOnly: false,
        preorder: true,
        venueSlug: 'damdi',
        venueName: 'Dämdi',
      },
    };
    const vmHook = await renderHook(() => usePackVMs([pack]), { wrapper: Wrapper });
    const vm = vmHook.result.current[0];
    expect(vm.unitPrice).toBe(900);
    await vmHook.unmount();

    const onBuy = jest.fn();
    const view = await render(<EmptyBody vm={vm} onBuy={onBuy} onSkip={jest.fn()} />, { wrapper: Wrapper });
    try {
      // 15 * 1200 - 13500 = 4 500 ₸ (pricePaid 10800 болса 7 200 ₸ болып қате есептелер еді)
      expect(screen.getByText(/4 500 ₸/)).toBeTruthy();
      fireEvent.press(screen.getByTestId('empty-buy'));
      expect(onBuy).toHaveBeenCalledWith({ units: 12, price: 10800, old: 14400 }, 30);
    } finally {
      await qc.cancelQueries();
      await view.unmount();
      qc.clear();
    }
  });

  it('№16: BuySheet planOnly пакет төленгенде «Жазылу» көрсетіп /plan/[pack]-ке апарады; rebuy-done planOnly=1 мәтінін көрсетеді', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/v1/payments/config') return Promise.resolve({ live: false, kaspi: false, hosted: [] });
      if (url === '/v1/cards') return Promise.resolve({ cards: [] });
      return Promise.resolve({});
    });
    mockPost.mockImplementation((url: string) => {
      if (url === '/v1/purchases') {
        return Promise.resolve({
          status: 'paid',
          paymentId: 'pay-p16',
          pack: { id: 'pk-p16', offerSlug: 'hair', unitsTotal: 4, unitsLeft: 4, pricePaid: 8000, validUntil: '2027-01-25T00:00:00Z', offer: { planOnly: true } },
          receipt: { id: 'rc-16', no: 'MD-100016', total: 8000 },
        });
      }
      return Promise.resolve({});
    });

    const { qc, Wrapper } = makeWrapper();
    const offer = {
      slug: 'hair',
      name: 'Шаш қию',
      venueName: 'Barbershop',
      kind: 'hair' as const,
      photo: null,
      validDays: 30,
      qtyWord: 'рет',
      installment: null,
      planOnly: true,
    };
    const view = await render(<BuySheet open onClose={jest.fn()} offer={offer} size={{ units: 4, price: 8000, old: 10000 }} />, { wrapper: Wrapper });
    try {
      const submitBtn = await view.findByTestId('pay-submit', {}, { timeout: 3000 });
      fireEvent.press(submitBtn);
      const useBtn = await view.findByTestId('pay-paid-use', {}, { timeout: 5000 });
      expect(view.getByText('Жазылу')).toBeTruthy();
      expect(view.getByText(/Тек алдын ала жоспар бойынша/)).toBeTruthy();
      fireEvent.press(useBtn);
      expect(mockPush).toHaveBeenCalledWith({ pathname: '/plan/[pack]', params: { pack: 'pk-p16' } });
    } finally {
      await qc.cancelQueries();
      await view.unmount();
    }

    mockParams = { id: 'pk-r16', total: '4', until: '2027-01-25T00:00:00Z', paid: '8000', word: 'рет', planOnly: '1' };
    const view2 = await render(<RebuyDone />, { wrapper: Wrapper });
    try {
      expect(view2.getByText(/Тек алдын ала жоспар бойынша/)).toBeTruthy();
    } finally {
      await qc.cancelQueries();
      await view2.unmount();
      qc.clear();
    }
  });
});
