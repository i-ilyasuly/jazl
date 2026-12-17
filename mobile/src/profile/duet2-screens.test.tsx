// Duet 2 экрандарының жылдам тексерісі: нақты деректермен (жергілікті бэкендтің жауабынан) экран құлап қалмай салынады,
// Figma-дағы негізгі мәтіндер бар, қазақша да, орысша да. Орналасу мен түс — скриншот/құрылғыда.
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Bonus from '@/app/bonus';
import Savings from '@/app/savings';
import { LangProvider } from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';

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

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), navigate: jest.fn(), canGoBack: () => true }, useRouter: () => ({ push: jest.fn(), back: jest.fn() }), useLocalSearchParams: () => ({}) }));
jest.mock('@/ui/RollNumber', () => {
  const { Text } = jest.requireActual('react-native');
  return { RollNumber: ({ value, testID }: { value: number; testID?: string }) => <Text testID={testID}>{String(value)}</Text> };
});
jest.mock('@/profile/api', () => ({
  ...jest.requireActual('@/profile/api'),
  useSavings: () => ({ data: mockSavings, isLoading: false, isError: false, refetch: jest.fn() }),
  useBonus: () => ({ data: mockBonus, isLoading: false, isError: false, refetch: jest.fn() }),
}));

const wrap = (ui: ReactNode, lang: 'kk' | 'ru' = 'kk') => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
    <GestureHandlerRootView><ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider></GestureHandlerRootView>
  </SafeAreaProvider>,
);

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
