// Duet 2 экрандарының жылдам тексерісі: нақты деректермен (жергілікті бэкендтің жауабынан) экран құлап қалмай салынады,
// Figma-дағы негізгі мәтіндер бар, қазақша да, орысша да. Орналасу мен түс — скриншот/құрылғыда.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Bonus from '@/app/bonus';
import Notifications, { parseInbox } from '@/app/notifications';
import Receipt from '@/app/receipt/[no]';
import Savings from '@/app/savings';
import { LangProvider, type Lang } from '@/i18n';
import { allOn } from '@/lib/features.testutil';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';

const mockDay = 86_400_000;
const mockIso = (d: number) => new Date(Date.now() + d * mockDay).toISOString();
const mockSavings = {
  ok: true, currency: 'KZT', allTime: 6500, lattePrice: 1100,
  byOffer: [
    { slug: 'doner', title: 'Тауық донері', venue: 'Dämdi Doner', kind: 'food', photo: null, saving: 1000, units: 2 },
    { slug: 'latte', title: 'Латте', venue: 'Coffee Lab', kind: 'coffee', photo: null, saving: 900, units: 5 },
  ],
  months: [
    { month: '2026-07', total: 1000, byKind: { food: 0, coffee: 0, hair: 1000 } },
    { month: '2026-08', total: 1000, byKind: { food: 0, coffee: 0, hair: 1000 } },
    { month: '2026-09', total: 500, byKind: { food: 500, coffee: 0, hair: 0 } },
    { month: '2026-10', total: 400, byKind: { food: 0, coffee: 400, hair: 0 } },
    { month: '2026-11', total: 600, byKind: { food: 0, coffee: 600, hair: 0 } },
    { month: '2026-12', total: 3000, byKind: { food: 1000, coffee: 1000, hair: 1000 } },
  ],
  current: { month: '2026-12', total: 3000, units: 8, full: 13500, paid: 10500, byKind: { food: 1000, coffee: 1000, hair: 1000 }, activePacks: 3, avgPerUnit: 375, deltaPrev: 2400 },
};
const mockBonus = {
  ok: true, balance: 3600, nextExpiry: mockIso(12),
  items: [
    { id: 'a', kind: 'breakage', amount: 2000, left: 2000, units: 1, expiresAt: mockIso(70), at: mockIso(-20), title: 'Тауық донері', venue: 'Dämdi Doner', onlyAt: 'Dämdi Doner', venueSlug: 'damdi', photo: null, expired: false },
    { id: 'b', kind: 'manual', amount: 800, left: 0, units: 0, expiresAt: mockIso(40), at: mockIso(-50), title: null, venue: null, onlyAt: null, venueSlug: null, photo: null, expired: false },
    { id: 'c', kind: 'breakage', amount: 2200, left: 1600, units: 2, expiresAt: mockIso(12), at: mockIso(-78), title: 'Латте', venue: 'Coffee Lab', onlyAt: 'Coffee Lab', venueSlug: 'coffee-lab', photo: null, expired: false },
  ],
};

const mockAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const mockToday = (hh: number, mm: number) => { const d = new Date(); d.setHours(hh, mm, 0, 0); return d.toISOString(); };
const mockYesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(18, 0, 0, 0); return d.toISOString(); };
const mockInbox = {
  pages: [{ unread: 3, items: [
    { id: 'u1', text: '✅ Қолданылды: Dämdi Doner · 1 донер. Пакетте 3 донер қалды. Чек MD-100185.', start: null, url: null, read: false, createdAt: mockToday(0, 2) },
    { id: 'u2', text: '🍽 Тапсырыс № 12 дайын — Dämdi Doner. Кассаға кодыңызды айтыңыз: 4417.', start: 'pk_p1', url: null, read: false, createdAt: mockToday(0, 1) },
    { id: 'u3', text: '⏰ «Шаш қию» пакетінің мерзімі 3 күннен кейін бітеді. 1 рет қалды.', start: 'p_packs', url: null, read: false, createdAt: mockToday(0, 0) },
    { id: 'u4', text: '🔔 Coffee Lab: жаңа ұсыныс — «Латте».', start: 'offer_latte', url: null, read: true, createdAt: mockYesterday() },
  ] }],
};
let mockInboxData: typeof mockInbox = mockInbox;
const mockReceipt = { id: 'r1', no: 'MD-100185', kind: 'use', total: 6000, title: 'Бірлік пайдаланылды', status: 'Расталды', dateLocal: '28.11.2026, 13:42', left: 3,
  seller: { name: 'Dämdi Doner', address: 'Нұркен Әбдіров, 24' }, item: { title: 'Тауық донері · 4 дана', units: 1, unitName: 'донер' }, packInfo: { photo: null, unitsTotal: 4 } };
void mockAgo;

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), navigate: jest.fn(), canGoBack: () => true }, useRouter: () => ({ push: jest.fn(), back: jest.fn() }), useLocalSearchParams: () => ({ no: 'MD-100185' }) }));
jest.mock('@/ui/motion/RollNumber', () => {
  const { Text } = jest.requireActual('react-native');
  return { RollNumber: ({ value, testID }: { value: number; testID?: string }) => <Text testID={testID}>{String(value)}</Text> };
});
jest.mock('@/profile/api', () => ({
  ...jest.requireActual('@/profile/api'),
  useSavings: () => ({ data: mockSavings, isLoading: false, isError: false, refetch: jest.fn() }),
  useBonus: () => ({ data: mockBonus, isLoading: false, isError: false, refetch: jest.fn() }),
  useInbox: () => ({ data: mockInboxData, isLoading: false, isError: false, refetch: jest.fn(), hasNextPage: false, isFetchingNextPage: false, fetchNextPage: jest.fn() }),
  markRead: jest.fn(() => Promise.resolve()),
  hideInbox: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/api', () => ({ ...jest.requireActual('@/api'), api: { get: jest.fn(() => Promise.resolve({ receipt: mockReceipt })), post: jest.fn() } }));
jest.mock('@/auth/api', () => ({ ...jest.requireActual('@/auth/api'), useAppConfig: () => ({ data: { support: { telegram: 'https://t.me/Mmedeo_bot?start=support' } } }) }));
jest.mock('@/auth/AuthProvider', () => ({ ...jest.requireActual('@/auth/AuthProvider'), useAuth: () => ({ status: 'signedIn', user: { notify: { expiry: true, offers: false } } }) }));

const wrap = (ui: ReactNode, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}><SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
    <GestureHandlerRootView><ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider></GestureHandlerRootView>
  </SafeAreaProvider></QueryClientProvider>,
);

// Бұл экрандар қосқыштары қосулы кезде бұрынғыдай жұмыс істейді (өшірулі күйі — lib/features.test.tsx, app-walk.test.tsx)
beforeAll(allOn);

describe('Duet 2 · 15', () => {
  it('Үнем: айлық үнем, салыстыру, барлық уақыт', async () => {
        await wrap(<Savings />);
    expect(screen.getByText('Желтоқсанда үнемдедіңіз')).toBeTruthy();
    expect(screen.getByText('Пакетсіз 13 500 ₸ төлер едіңіз, 10 500 ₸ төледіңіз')).toBeTruthy();
    expect(screen.getByText('Тауық донері · Dämdi Doner')).toBeTruthy();
    expect(screen.getByText('Medeo-мен барлығы 6 500 ₸')).toBeTruthy();
    expect(screen.getByText('Бұл шамамен 5 латте')).toBeTruthy();
  });

  it('Үнем: орысша', async () => {
        await wrap(<Savings />, 'ru');
    expect(screen.getByText('В декабре вы сэкономили')).toBeTruthy();
    expect(screen.getByText('Самые выгодные пакеты')).toBeTruthy();
  });

  it('Бонус: әмиян, күйетін бонус, мекемелер, «Толығырақ» парағы', async () => {
        await wrap(<Bonus />);
    expect(screen.getByText('Қолжетімді бонус')).toBeTruthy();
    expect(screen.getByText('2 мекемеде')).toBeTruthy();
    expect(screen.getByTestId('bonus-soon')).toBeTruthy();
    expect(screen.getByText(/1 600 ₸ \d+ .+да күйеді|1 600 ₸ \d+ .+де күйеді/)).toBeTruthy();
    expect(screen.getByText('Coffee Lab · 12 күн қалды')).toBeTruthy();
    expect(screen.getByText('Мекемелер бойынша')).toBeTruthy();
    expect(screen.getByText('толық жұмсалды')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('bonus-how-more'));
    expect(await screen.findByText('Мысал')).toBeTruthy();
  });

  it('Бонус: орысша', async () => {
        await wrap(<Bonus />, 'ru');
    expect(screen.getByText('Доступный бонус')).toBeTruthy();
    expect(screen.getByText(/1 600 ₸ сгорит \d+ [а-я]+/)).toBeTruthy();
  });
});

describe('Duet 2 · 17', () => {
  it('Хабарлама мәтінін талдау: чек нөмірі сілтемеге айналады', () => {
    const p = parseInbox('✅ Қолданылды: Dämdi Doner · 1 донер. Пакетте 3 донер қалды. Чек MD-100185.');
    expect(p.title).toBe('Қолданылды: Dämdi Doner · 1 донер');
    expect(p.body).toBe('Пакетте 3 донер қалды.');
    expect(p.receipt).toBe('MD-100185');
  });

  it('Хабарламалар: сүзгі, күн топтары, әрекеттер', async () => {
    mockInboxData = mockInbox;
    await wrap(<Notifications />);
    expect(screen.getByText('Хабарламалар')).toBeTruthy();
    expect(screen.getByText('Барлығы · 3 жаңа')).toBeTruthy();
    expect(screen.getByText('Тапсырыстар')).toBeTruthy();
    expect(screen.getByText('Бүгін')).toBeTruthy();
    expect(screen.getAllByText('Кеше').length).toBeGreaterThan(0);
    expect(screen.getByText('Бәрін оқылды')).toBeTruthy();
    expect(screen.getByText('Чекті ашу ›')).toBeTruthy();
    expect(screen.getByText('Кодты көру ›')).toBeTruthy();
    expect(screen.getByText('Қайта алу ›')).toBeTruthy();
    expect(screen.getByText('Ұсынысты көру ›')).toBeTruthy();
    expect(screen.getByTestId('inbox-dot-u1')).toBeTruthy();
    expect(screen.queryByTestId('inbox-dot-u4')).toBeNull();
    await fireEvent.press(screen.getByTestId('inbox-f-orders'));
    expect(screen.queryByText('Чекті ашу ›')).toBeNull();
    expect(screen.getByText('Кодты көру ›')).toBeTruthy();
  });

  it('Хабарламалар: бос күй — баптаулар қысқаша', async () => {
    mockInboxData = { pages: [{ unread: 0, items: [] }] };
    try {
      await wrap(<Notifications />);
      expect(screen.getByText('Бәрі оқылды')).toBeTruthy();
      expect(screen.getAllByText('қосулы ›').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText('өшірулі ›')).toBeTruthy();
    } finally {
      mockInboxData = mockInbox;
    }
  });

  it('Хабарламалар: орысша', async () => {
    await wrap(<Notifications />, 'ru');
    expect(screen.getByText('Все · 3 новых')).toBeTruthy();
    expect(screen.getByText('Открыть чек ›')).toBeTruthy();
  });

  it('Чек: пакеттен алынды, қалдық, мәліметтер', async () => {
    await wrap(<Receipt />);
    expect(await screen.findByText('Тауық донері')).toBeTruthy();
    expect(screen.getByText('Dämdi Doner · 4 дана')).toBeTruthy();
    expect(screen.getByText('Пакеттен алынды · ақша төленбеді')).toBeTruthy();
    expect(screen.getByText('3 / 4 донер')).toBeTruthy();
    expect(screen.getByText('28.11.2026 · 13:42')).toBeTruthy();
    expect(screen.getByText('Нұркен Әбдіров, 24')).toBeTruthy();
    expect(screen.getByText('MD-100185')).toBeTruthy();
    expect(screen.getByText('PDF жүктеу')).toBeTruthy();
  });

  it('Чек: орысша', async () => {
    await wrap(<Receipt />, 'ru');
    expect(await screen.findByText('Списано из пакета · без оплаты')).toBeTruthy();
    expect(screen.getByText('Есть проблема? Напишите нам')).toBeTruthy();
  });
});

describe('Ағылшынша (42-құжат)', () => {
  it('Үнем: «Saved in December», ақша 13,500 ₸', async () => {
    await wrap(<Savings />, 'en');
    expect(screen.getByText('Saved in December')).toBeTruthy();
    expect(screen.getByText(/13,500 ₸/)).toBeTruthy();
    expect(screen.getByText('Chicken doner · Dämdi Doner')).toBeTruthy();
  });
  it('Бонус: «1,600 ₸ expires on Dec …»', async () => {
    await wrap(<Bonus />, 'en');
    expect(screen.getByText(/1,600 ₸ expires on [A-Z][a-z]{2} \d+/)).toBeTruthy();
  });
  it('Хабарлама: ағылшынша чек нөмірі де сілтемеге айналады', () => {
    const p = parseInbox('✅ Used: Dämdi Doner · 1 doner. 3 doners left in your pack. Receipt MD-100185.');
    expect(p.receipt).toBe('MD-100185');
    expect(p.body).toBe('3 doners left in your pack.');
  });
  it('Чек: өнім атауы ағылшынша, мекеме атауы өзгермейді', async () => {
    await wrap(<Receipt />, 'en');
    expect(await screen.findByText(/Chicken doner/)).toBeTruthy();
    expect(screen.getAllByText(/Dämdi Doner/).length).toBeGreaterThan(0);
  });
});

describe('Ағылшынша экранда кириллица қалмайды', () => {
  // Деректің өзі (сервер береді): мекеме мекенжайы, күй мәтіні — серверде ағылшыншасы болады (7-кезең)
  const allow = ['Нұркен Әбдіров, 24', 'Расталды', 'Бірлік пайдаланылды'];
  it.each([['Үнем', <Savings key="s" />], ['Бонус', <Bonus key="b" />], ['Чек', <Receipt key="r" />]])('%s', async (_n, ui) => {
    await wrap(ui, 'en');
    await screen.findAllByText(/./);
    expect(cyrillicLeft(screen.toJSON(), allow)).toEqual([]);
  });
});
