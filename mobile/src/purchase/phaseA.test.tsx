// A-кезең (47-құжат №2): BuySheet /cancel жауабы status='paid' болса қызыл қате көрсетпей сәтті экранға өтеді
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LangProvider } from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/ui/feedback/Feedback';
import { BuySheet } from './BuySheet';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
}));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()), openAuthSessionAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('@/ui/motion/RollNumber', () => {
  const { Text } = jest.requireActual('react-native');
  return { RollNumber: ({ value, suffix, testID }: { value: number; suffix?: string; testID?: string }) => <Text testID={testID}>{`${value}${suffix ?? ''}`}</Text> };
});
jest.mock('@/ui/layout/Sheet', () => ({ Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null) }));
jest.mock('@/lib/prefs', () => ({
  prefs: {
    get: jest.fn(() => Promise.resolve('77011234567')),
    set: jest.fn(() => Promise.resolve()),
    remove: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-0000000000aa' }));
jest.mock('@/lib/track', () => ({ track: jest.fn() }));
jest.mock('@/lib/haptics', () => ({ haptic: { success: jest.fn(), error: jest.fn(), tap: jest.fn(), select: jest.fn() } }));
jest.mock('@/lib/features', () => ({ useFeature: () => false }));
jest.mock('@/auth/AuthProvider', () => ({ ...jest.requireActual('@/auth/AuthProvider'), useAuth: () => ({ status: 'signedIn', user: { id: 'u1' }, updateMe: jest.fn() }) }));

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
    },
  };
});

const offer = {
  slug: 'doner', venueSlug: 'damdi', venue: 'Dämdi', name: 'Донер', title: 'Донер',
  kind: 'food' as const, qtyWord: 'донер', unitPrice: 1500, regularPrice: 2000, discount: 25,
  validDays: 30, size: { units: 4, price: 6000 }, sizes: [{ units: 4, price: 6000 }],
  open: true, preorder: true, planOnly: false,
} as unknown as Parameters<typeof BuySheet>[0]['offer'];

it('№2: Kaspi күту кезінде «Басқа тәсіл» басқанда /cancel paid қайтарса сәтті экран ашылады', async () => {
  mockGet.mockImplementation((url: string) => {
    if (url === '/v1/payments/config') return Promise.resolve({ live: true, kaspi: true, hosted: [{ id: 'halyk', test: false, qr: true }] });
    if (url === '/v1/cards') return Promise.resolve({ cards: [] });
    if (url.startsWith('/v1/payments/pay-1')) return Promise.resolve({ status: 'action_required', paymentId: 'pay-1', confirmUrl: null });
    return Promise.resolve({});
  });
  mockPost.mockImplementation((url: string) => {
    if (url === '/v1/purchases') return Promise.resolve({ status: 'action_required', paymentId: 'pay-1', confirmUrl: null });
    if (url === '/v1/payments/pay-1/cancel') {
      return Promise.resolve({
        status: 'paid',
        paymentId: 'pay-1',
        pack: { id: 'pk-1', offerSlug: 'doner', unitsTotal: 4, unitsLeft: 4, pricePaid: 6000, validUntil: '2027-01-25T00:00:00Z' },
        receipt: { id: 'rc-1', no: 'MD-100001', total: 6000 },
      });
    }
    return Promise.resolve({});
  });

  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = await render(
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={qc}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
          <ThemeProvider><LangProvider initial="kk"><ToastProvider><BuySheet open offer={offer} size={{ units: 4, price: 6000, old: 8000 }} onClose={jest.fn()} /></ToastProvider></LangProvider></ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>,
  );

  try {
    await waitFor(() => expect(screen.getByText(/6 000 ₸/)).toBeTruthy());
    const payBtn = screen.getByTestId('pay-submit');
    fireEvent.press(payBtn);

    await waitFor(() => expect(screen.getByText(/Басқа тәсіл/)).toBeTruthy());
    fireEvent.press(screen.getByText(/Басқа тәсіл/));

    await waitFor(() => expect(mockPost).toHaveBeenCalledWith('/v1/payments/pay-1/cancel', {}));
    await waitFor(() => expect(screen.getByText(/Дайын|Сатып алынды|Төленді|Пакетіңіз дайын/)).toBeTruthy());
    expect(screen.queryByText(/Төлем өтпеді/)).toBeNull();
  } finally {
    await view.unmount();
    qc.clear();
  }
});
