// Duet 2 · 18 «Сыйлық» экрандарының жылдам тексерісі (Figma 883:16658 сыйлау, 883:16728 «Сыйлық дайын», 883:16843 алушы беті,
// 883:16787 «Қайта алу»): экран құлап қалмай салынады, Figma-дағы негізгі мәтіндер бар — қазақша да, орысша да.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Gift from '@/app/gift';
import GiftOpen from '@/app/gift-open/[code]';
import GiftSent from '@/app/gift-sent';
import Rebuy, { cells } from '@/app/rebuy/[pack]';
import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { allOn } from '@/lib/features.testutil';
import { ThemeProvider } from '@/theme/ThemeProvider';

const mockDay = 86_400_000;
const mockIso = (d: number) => new Date(Date.now() + d * mockDay).toISOString();
const mockCatalog = {
  venues: [{ slug: 'coffee-lab', name: 'Coffee Lab', kind: 'coffee', city: 'Астана', rating: 4.8, reviewsCount: 10, acceptsPreorder: true, about: null, trust: null,
    branches: [{ id: 'b1', address: 'Мәңгілік Ел, 1', lat: null, lng: null, hours: null, allowsCourier: false }] }],
  offers: [{ slug: 'latte', venueSlug: 'coffee-lab', title: 'Латте', titleRu: 'Латте', category: null, kind: 'coffee', unitName: 'кофе', units: 10, price: 9000,
    regularUnitPrice: 1100, validDays: 30, sizes: [{ units: 10, price: 9000 }, { units: 20, price: 16000 }], details: null, rules: null, limit: null,
    photos: [], promoted: false, status: 'active', stats: { sold: 0, active: 0 }, saleUntil: null, createdAt: mockIso(-40) }],
};
let mockGift = { code: 'G1', status: 'sent', title: 'Латте · 10 кофе', titleRu: null, offerSlug: 'latte', venue: 'Coffee Lab', units: 10, validDays: 30, photo: null,
  from: 'Ерлан', message: 'Туған күніңмен!', expiresAt: mockIso(7), createdAt: mockIso(0), mine: true, openedAt: null as string | null, thanked: false,
  toName: 'Әсем', anonymous: false, toUsername: null, forMe: false };
const mockPack = { id: 'p1', offerSlug: 'latte', unitsTotal: 10, unitsLeft: 3, pricePaid: 9000, validUntil: mockIso(2), status: 'active', source: 'buy', createdAt: mockIso(-28) };
let mockParams: Record<string, string> = {};

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), navigate: jest.fn(), replace: jest.fn(), setParams: jest.fn(), canGoBack: () => true },
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  Redirect: () => null,
}));
jest.mock('@/ui/motion/RollNumber', () => {
  const { Text } = jest.requireActual('react-native');
  return { RollNumber: ({ value, testID }: { value: number; testID?: string }) => <Text testID={testID}>{String(value)}</Text> };
});
jest.mock('@/purchase/BuySheet', () => ({ BuySheet: () => null }));
jest.mock('@/location/LocationProvider', () => ({ useLocation: () => ({ coords: null }) }));
jest.mock('@/api', () => ({
  ...jest.requireActual('@/api'),
  api: {
    get: jest.fn((path: string) => Promise.resolve(path.startsWith('/v1/catalog') ? mockCatalog : path.startsWith('/v1/packs') ? { packs: [mockPack] } : { gift: mockGift })),
    post: jest.fn(() => Promise.resolve({ found: true, name: 'Әсем', phone: '+77011234567' })),
  },
}));
jest.mock('@/auth/AuthProvider', () => ({ ...jest.requireActual('@/auth/AuthProvider'), useAuth: () => ({ status: 'signedIn', user: { firstName: 'Әсем' }, requireAuth: jest.fn() }) }));

const wrap = (ui: ReactNode, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}><SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
    <GestureHandlerRootView><ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider></GestureHandlerRootView>
  </SafeAreaProvider></QueryClientProvider>,
);

// Бұл экрандар қосқыштары қосулы кезде бұрынғыдай жұмыс істейді (өшірулі күйі — lib/features.test.tsx, app-walk.test.tsx)
beforeAll(allOn);

describe('Duet 2 · 18 Сыйлық', () => {
  it('сыйлау беті: тақырып, қойындылар, құттықтау, табылған алушы, барыс септігімен батырма', async () => {
    mockParams = { slug: 'latte', units: '10' };
    await wrap(<Gift />);
    expect(await screen.findByText('Латте · 10 кофе')).toBeTruthy();
    expect(screen.getAllByText('Сыйлық жасау').length).toBeGreaterThan(0);
    for (const s of ['Кімге', 'Нөмір', 'Telegram', 'Сілтеме', 'Құттықтау', 'Атымды жасыру', 'Бірнеше адамға сыйлау']) expect(screen.getAllByText(s).length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByTestId('gift-preset-0'));
    expect(screen.getByTestId('gift-msg-count').props.children).toBe('15 / 120');
    await fireEvent.changeText(screen.getByTestId('gift-phone'), '7011234567');
    expect(await screen.findByTestId('gift-found')).toBeTruthy();
    expect(screen.getByText('Medeo-да бар · хабарлама барады')).toBeTruthy();
    expect(await screen.findByText(/^Әсемге сыйлау/)).toBeTruthy();
    expect(screen.getByTestId('gift-note').props.children).toMatch(/^Әсем \d+ [а-яәғқңөұүһі]+ дейін қабылдамаса, пакет сізге қайтады$/);
  });

  it('сыйлау беті орысша', async () => {
    mockParams = { slug: 'latte', units: '10' };
    await wrap(<Gift />, 'ru');
    expect(await screen.findByText('Кому')).toBeTruthy();
    for (const s of ['Номер', 'Ссылка', 'Поздравление', 'Подарить нескольким']) expect(screen.getAllByText(s).length).toBeGreaterThan(0);
  });

  it('«Сыйлық дайын»: мәртебе қадамдары серверге сай (Жіберілді → Ашылды → Қабылданды)', async () => {
    mockParams = { codes: 'G1', title: 'Латте · 10 кофе' };
    mockGift = { ...mockGift, openedAt: mockIso(0), status: 'sent' };
    await wrap(<GiftSent />);
    expect(await screen.findByText('Сыйлық дайын')).toBeTruthy();
    expect(await screen.findByText('Әсемге · сізден')).toBeTruthy();
    expect(screen.getByTestId('gift-step-0-done')).toBeTruthy();
    expect(screen.getByTestId('gift-step-1-done')).toBeTruthy();
    expect(screen.getByTestId('gift-step-2')).toBeTruthy();
    for (const s of ['Жіберілді', 'Ашылды', 'Қабылданды', 'Дайын', 'Сыйлықтарым']) expect(screen.getAllByText(s).length).toBeGreaterThan(0);
  });

  it('«Сыйлық дайын» орысша', async () => {
    mockParams = { codes: 'G1', title: 'Латте · 10 кофе' };
    await wrap(<GiftSent />, 'ru');
    expect(await screen.findByText('Подарок готов')).toBeTruthy();
    expect(await screen.findByText('Для Әсем · от вас')).toBeTruthy();
  });

  it('алушы беті: кімнен, нұсқаулық, қабылдау және рақмет', async () => {
    mockParams = { code: 'G1' };
    mockGift = { ...mockGift, mine: false, forMe: true, openedAt: null };
    await wrap(<GiftOpen />);
    expect(await screen.findByText('Ерлан сізге сыйлық жіберді')).toBeTruthy();
    expect(screen.getByText('Әсем, сізге арналған')).toBeTruthy();
    expect(screen.getByText('Сізге · Coffee Lab')).toBeTruthy();
    expect(screen.getByText('Кассада QR көрсетіңіз')).toBeTruthy();
    expect(screen.getByText('30 күн ішінде 10 рет қолданыңыз')).toBeTruthy();
    expect(screen.getByText('Сыйлықты қабылдау')).toBeTruthy();
    expect(screen.getByText('Рақмет айту')).toBeTruthy();
  });

  it('алушы беті орысша', async () => {
    mockParams = { code: 'G1' };
    await wrap(<GiftOpen />, 'ru');
    expect(await screen.findByText('Ерлан отправил(а) вам подарок')).toBeTruthy();
    expect(screen.getByText('Используйте 10 раз за 30 дней')).toBeTruthy();
    expect(screen.getByText('Принять подарок')).toBeTruthy();
  });

  it('«Қайта алу»: қалдық жоғалмайды, екі нұсқа, үнем', async () => {
    mockParams = { pack: 'p1' };
    await wrap(<Rebuy />);
    expect(await screen.findByText('Қалған кофе жоғалмайды')).toBeTruthy();
    expect(screen.getByText('Сол пакет')).toBeTruthy();
    expect(screen.getByText('Үлкенірек')).toBeTruthy();
    expect(screen.getByText(/2[  ]000 ₸ үнем/)).toBeTruthy();
    expect(screen.getByText('Пакетті таңдаңыз')).toBeTruthy();
    expect(screen.getByText('2 күнде бітеді')).toBeTruthy();
  });

  it('«Қайта алу» орысша', async () => {
    mockParams = { pack: 'p1' };
    await wrap(<Rebuy />, 'ru');
    expect(await screen.findByText('Тот же пакет')).toBeTruthy();
    expect(screen.getByText('Закончится через 2 дня')).toBeTruthy();
    expect(screen.getByText('Остаток не пропадёт')).toBeTruthy();
  });

  it('ұяшықтар: қалдық + жаңа 10-нан аспайды', () => {
    expect(cells(3, 10).length).toBe(10);
    expect(cells(3, 10).filter((x) => x === 'left').length).toBeGreaterThanOrEqual(1);
    expect(cells(2, 2)).toEqual(['left', 'left', 'new', 'new']);
  });
});

describe('Ағылшынша экранда кириллица қалмайды (42-құжат)', () => {
  // Деректің өзі (мекеме/пакет атауы, мекенжай — мекеме береді): ағылшыншасы жоқ болса өзгеріссіз
  const allow: string[] = [];
  it.each([
    ['Gift', () => <Gift />],
    ['GiftOpen-1', () => <GiftOpen />],
    ['GiftSent-2', () => <GiftSent />],
    ['Rebuy-3', () => <Rebuy />],
  ])('%s', async (_n, ui) => {
    await wrap(ui(), 'en');
    await screen.findAllByText(/./);
    expect(cyrillicLeft(screen.toJSON(), allow)).toEqual([]);
  });
});
