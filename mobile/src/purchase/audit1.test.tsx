// 48-құжат, Санат 1 (AUD-001–AUD-007, AUD-Q01): PayResultScreen қайта алу үнемін есептеу (AUD-007)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PayResultScreen from '@/app/pay/[id]';
import { LangProvider } from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ id: 'pay-1' }),
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));
jest.mock('@/lib/push', () => ({ askPush: jest.fn(() => Promise.resolve()) }));
jest.mock('@/ui/motion/Confetti', () => ({ Confetti: () => null }));
jest.mock('@/ui/motion/Flower', () => ({ Flower: () => null }));
jest.mock('@/ui/motion/Motion', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    ShimmerText: ({ text }: { text: string }) => <Text>{text}</Text>,
    StaggerTitle: ({ text }: { text: string }) => <Text>{text}</Text>,
  };
});
jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ status: 'signedIn', requireAuth: jest.fn() }),
}));
jest.mock('@/catalog/api', () => ({
  useCatalogModel: () => ({
    model: {
      offers: [{ slug: 'latte', name: 'Латте', qty: '10 кофе', units: 10, oldPrice: 12000 }],
    },
  }),
}));

const mockPaymentStatus = jest.fn();
jest.mock('./api', () => ({
  ...jest.requireActual('./api'),
  paymentStatus: (...a: unknown[]) => mockPaymentStatus(...a),
}));

const wrap = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <ThemeProvider>
        <LangProvider initial="kk">
          <PayResultScreen />
        </LangProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  </QueryClientProvider>,
);

beforeEach(() => {
  mockPaymentStatus.mockReset();
});

describe('AUD-007 · PayResultScreen қайта алу үнемі', () => {
  it('receipt.item.saving болса — сервер есептеген нақты үнемді көрсетеді (көшірілген 3 кесені қоспайды)', async () => {
    mockPaymentStatus.mockResolvedValue({
      status: 'paid',
      paymentId: 'pay-1',
      pack: {
        id: 'pk-1',
        offerSlug: 'latte',
        unitsTotal: 13,
        unitsLeft: 13,
        pricePaid: 9000,
        validUntil: '2027-02-01T00:00:00Z',
      },
      receipt: {
        id: 'rc-1',
        no: 'MD-101',
        total: 9000,
        item: { units: 10, carried: 3, saving: 3000 },
      },
    });
    await wrap();
    expect(await screen.findByTestId('pay-success')).toBeTruthy();
    expect(screen.getByText('3 000 ₸')).toBeTruthy();
    expect(screen.queryByText('6 600 ₸')).toBeNull();
  });

  it('receipt.item.saving жоқ болса — carried бірліктерді алып тастап есептейді', async () => {
    mockPaymentStatus.mockResolvedValue({
      status: 'paid',
      paymentId: 'pay-1',
      carried: 3,
      pack: {
        id: 'pk-1',
        offerSlug: 'latte',
        unitsTotal: 13,
        unitsLeft: 13,
        pricePaid: 9000,
        validUntil: '2027-02-01T00:00:00Z',
      },
      receipt: { id: 'rc-1', no: 'MD-101', total: 9000 },
    });
    await wrap();
    expect(await screen.findByTestId('pay-success')).toBeTruthy();
    expect(screen.getByText('3 000 ₸')).toBeTruthy();
    expect(screen.queryByText('6 600 ₸')).toBeNull();
  });
});
