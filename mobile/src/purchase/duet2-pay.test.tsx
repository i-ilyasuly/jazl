// Duet 2 · 26 «Төлем нәтижесі» (Figma 916:4652 сәтті · 916:4810 Kaspi күту · 916:4965 толық экран қате · 916:5094 сол парақтағы қате):
// төленсе — нәтиже сол парақта; Kaspi күтуінде кері санақ; Kaspi растамаса — толық экран; басқа қате — парақтағы қызыл жолақ.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ApiError } from '@/api';
import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { BuySheet } from './BuySheet';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() } }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()), openAuthSessionAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('@/ui/motion/RollNumber', () => {
  const { Text } = jest.requireActual('react-native');
  return { RollNumber: ({ value, testID }: { value: number; testID?: string }) => <Text testID={testID}>{String(value)}</Text> };
});
// Парақ (Modal + Reanimated) тестте қажет емес — ішіндегісін тікелей саламыз
jest.mock('@/ui/layout/Sheet', () => ({ Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null) }));
jest.mock('@/lib/prefs', () => ({ prefs: { get: jest.fn(() => Promise.resolve('77011234512')), set: jest.fn(() => Promise.resolve()) } }));
let mockN = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockN).padStart(12, '0')}` }));
jest.mock('@/lib/track', () => ({ track: jest.fn() }));
jest.mock('@/auth/AuthProvider', () => ({ ...jest.requireActual('@/auth/AuthProvider'), useAuth: () => ({ status: 'guest', user: null, updateMe: jest.fn() }) }));

const mockStart = jest.fn();
const mockStatus = jest.fn();
jest.mock('./api', () => ({
  ...jest.requireActual('./api'),
  usePayConfig: () => ({ data: { live: false, hosted: [] } }),
  useBonus: () => ({ data: { balance: 0, usable: 0 } }),
  useCards: () => ({ data: [] }),
  startPurchase: (...a: unknown[]) => mockStart(...a),
  paymentStatus: (...a: unknown[]) => mockStatus(...a),
}));

const offer = { slug: 'toy', name: 'Тойымды', venueName: 'Dämdi Doner', kind: 'food' as const, photo: null, validDays: 30, qtyWord: 'донер', installment: null };
const size = { units: 4, price: 5600, old: 8000 };
const paid = { status: 'paid', paymentId: 'pay1', pack: { id: 'p1', unitsTotal: 4, pricePaid: 5600, validUntil: '2027-01-17T00:00:00Z' }, receipt: { id: 'r1', no: '4417', total: 5600 } };

const wrap = (lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <ThemeProvider><LangProvider initial={lang}><BuySheet open onClose={jest.fn()} offer={offer} size={size} /></LangProvider></ThemeProvider>
    </SafeAreaProvider>
  </QueryClientProvider>,
);
const pickCard = async () => {
  await fireEvent.press(screen.getByTestId('pay-method'));
  await fireEvent.press(screen.getByTestId('method-test'));
};

beforeEach(() => { mockPush.mockReset(); mockStart.mockReset(); mockStatus.mockReset(); });

describe('Duet 2 · 26 Төлем нәтижесі', () => {
  it('v3-b: төленсе — «Төленді» сол парақта, чек пен «Кассада қазір қолдану» сканерге апарады', async () => {
    mockStart.mockResolvedValue(paid);
    await wrap();
    await pickCard();
    await fireEvent.press(screen.getByTestId('pay-submit'));
    expect(await screen.findByTestId('pay-paid')).toBeTruthy();
    expect(screen.getByText('Төленді · 5 600 ₸')).toBeTruthy();
    expect(screen.getByText('Тойымды пакеті белсенді · 4 донер')).toBeTruthy();
    expect(screen.getByText('Чек және растау № 4417')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled(); // бұрынғыдай бөлек бетке кетпейді
    await fireEvent.press(screen.getByTestId('pay-paid-use'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/scanner', params: { pack: 'p1' } });
  });

  it('v3-e: банк қабылдамаса — парақтағы қызыл жолақ, тәсіл жолында «Басқа тәсіл» (орысша)', async () => {
    mockStart.mockRejectedValue(new ApiError(402, 'payment_failed', { reason: 'declined' }));
    await wrap('ru');
    await pickCard();
    await fireEvent.press(screen.getByTestId('pay-submit'));
    expect(await screen.findByTestId('pay-error')).toBeTruthy();
    expect(screen.getByText('Банк отклонил оплату')).toBeTruthy();
    expect(screen.getByText('Деньги не списаны. Повторите или выберите другой способ.')).toBeTruthy();
    expect(screen.getByText('Другой способ ›')).toBeTruthy();
  });

  it('v3-c → v3-d: Kaspi күтуде 5 минуттық кері санақ, Kaspi бас тартса — толық экран «Төлем өтпеді»', async () => {
    jest.useFakeTimers();
    try {
      mockStart.mockResolvedValue({ status: 'action_required', paymentId: 'pay2', confirmUrl: null });
      mockStatus.mockResolvedValue({ status: 'action_required', paymentId: 'pay2', confirmUrl: null });
      await wrap();
      await act(async () => { await Promise.resolve(); }); // сақталған Kaspi нөмірі жүктелсін
      await fireEvent.press(screen.getByTestId('pay-submit'));
      expect(await screen.findByTestId('kaspi-wait')).toBeTruthy();
      expect(screen.getByText('Kaspi-де растаңыз')).toBeTruthy();
      expect(screen.getByText('+7 701 ••• 45 12 нөміріне')).toBeTruthy();
      expect(screen.getByText('Сұрау 5:00 ішінде жарамды')).toBeTruthy();
      await act(async () => { jest.advanceTimersByTime(8_000); });
      expect(screen.getByText('Сұрау 4:52 ішінде жарамды')).toBeTruthy();
      mockStatus.mockRejectedValue(new ApiError(402, 'payment_failed', {}));
      await act(async () => { jest.advanceTimersByTime(2_100); });
      expect(await screen.findByTestId('kaspi-fail')).toBeTruthy();
      expect(screen.getByText('Kaspi төлемді растамады. Картаңыздан ақша алынған жоқ.')).toBeTruthy();
      expect(screen.getByText('Қайта төлеу · 5 600 ₸')).toBeTruthy();
      expect(screen.queryByText(/15 минут/)).toBeNull(); // бағаны ұстау серверде жоқ — уәде бермейміз
    } finally { jest.useRealTimers(); }
  });
  it('А нұсқасы: Kaspi-де Halyk/Visa белгілері мен мерзім ескертуі жоқ; картада қысқа Halyk ePay жолы бар; оферта батырма астында', async () => {
    await wrap('kk');
    expect(screen.queryByTestId('pay-halyk-trust')).toBeNull();
    expect(screen.queryByTestId('pay-term')).toBeNull();
    expect(screen.getByTestId('pay-agree')).toBeTruthy();
    await pickCard();
    expect(screen.getByTestId('pay-halyk-trust')).toBeTruthy();
    expect(screen.getByText('Halyk ePay қорғайды')).toBeTruthy();
    expect(screen.queryByTestId('pay-term')).toBeNull();
  });
});

describe('Төлем парағы · ағылшынша', () => {
  it('кириллица тек мекеме берген атауда (Тойымды) және тест дерегінде (донер)', async () => {
    await wrap('en');
    await screen.findAllByText(/./);
    expect(screen.getByText(/5,600 ₸/)).toBeTruthy();
    expect(cyrillicLeft(screen.toJSON(), ['Тойымды', 'донер'])).toEqual([]);
  });
});
