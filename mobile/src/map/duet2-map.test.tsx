// Duet 2 · 19 «Карта» (Figma 883:17360 карта, 883:17456 тізім): баға белгілері, санаттар («Қазір ашық» қоса), мекеме карточкалары
// («Бағыт» / «Пакеттер»), «Тізім · N», тізімдегі «N мекеме · X км ішінде» — қазақша да, орысша да.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import MapScreen from '@/app/map';
import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { ThemeProvider } from '@/theme/ThemeProvider';

const mockHours = { daily: ['00:00', '23:59'] };
const mockShut = { days: Array.from({ length: 7 }, () => ({ on: false, open: '09:00', close: '18:00' })) };
const mockVenue = (slug: string, name: string, kind: string, lat: number, hours: unknown) => ({ slug, name, kind, city: 'Астана', rating: 4.8, reviewsCount: 5, acceptsPreorder: true, about: null, trust: null,
  branches: [{ id: `b-${slug}`, address: 'Мәңгілік Ел, 1', lat, lng: 71.43, hours, allowsCourier: false }] });
const mockOffer = (slug: string, venueSlug: string, title: string, kind: string, price: number) => ({ slug, venueSlug, title, titleRu: title, category: null, kind, unitName: 'дана', units: 5, price,
  regularUnitPrice: price / 4, validDays: 30, sizes: null, details: null, rules: null, limit: null, photos: [], promoted: false, status: 'active', stats: { sold: 0, active: 0 }, saleUntil: null, createdAt: '2026-11-01T00:00:00Z' });
const mockCatalog = {
  venues: [mockVenue('damdi', 'Dämdi Doner', 'food', 51.13, mockHours), mockVenue('brew', 'Brew Point', 'coffee', 51.125, mockHours), mockVenue('barber', 'Qala Barber', 'hair', 51.14, mockShut)],
  offers: [mockOffer('doner', 'damdi', 'Тауық донері', 'food', 6000), mockOffer('doner2', 'damdi', 'Ет донері', 'food', 7000), mockOffer('latte', 'brew', 'Латте', 'coffee', 2500), mockOffer('cut', 'barber', 'Шаш қию', 'hair', 8000)],
};

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true }, useFocusEffect: jest.fn() }));
jest.mock('@/location/LocationProvider', () => ({ useLocation: () => ({ perm: 'granted', asked: true, coords: { lat: 51.12, lng: 71.43 } }) }));
jest.mock('@/location/city', () => ({ useCity: () => ['astana', jest.fn()] }));
jest.mock('@/map/SafeMap', () => ({ MapCanvas: jest.requireActual('./MapCanvas.web').MapCanvas, mapAvailable: true }));
jest.mock('@/auth/AuthProvider', () => ({ ...jest.requireActual('@/auth/AuthProvider'), useAuth: () => ({ status: 'guest', user: null, updateMe: jest.fn() }) }));
jest.mock('@/api', () => ({ ...jest.requireActual('@/api'), api: { get: jest.fn(() => Promise.resolve(mockCatalog)), post: jest.fn() } }));

const wrap = (ui: ReactNode, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}><SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
    <GestureHandlerRootView><ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider></GestureHandlerRootView>
  </SafeAreaProvider></QueryClientProvider>,
);

describe('Duet 2 · 19 Карта', () => {
  it('картада: баға белгілері, карточка, «Тізім · N», «Қазір ашық» сүзгісі', async () => {
    await wrap(<MapScreen />);
    expect(await screen.findByText('Тізім · 3')).toBeTruthy();
    expect(screen.getByText('6 000 ₸')).toBeTruthy();
    expect(screen.getByText('2 500 ₸')).toBeTruthy();
    expect(screen.getByPlaceholderText('Мекеме немесе тағам')).toBeTruthy();
    for (const s of ['Барлығы', 'Тағам', 'Кофе', 'Шаштараз', 'Қазір ашық']) expect(screen.getAllByText(s).length).toBeGreaterThan(0);
    expect(screen.getByText('2 пакет · 6 000 ₸-дан')).toBeTruthy();
    expect(screen.getAllByText('Бағыт').length).toBe(3);
    expect(screen.getAllByText('Пакеттер').length).toBe(3);
    expect(screen.getByTestId('map-card')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('map-kind-open'));
    expect(screen.getByText('Тізім · 2')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('map-search'), 'латте');
    expect(screen.getByText('Тізім · 1')).toBeTruthy();
  });

  it('тізімде: қорытынды, ашық/жабық, «Картада»', async () => {
    await wrap(<MapScreen />);
    await fireEvent.press(await screen.findByTestId('map-to-list'));
    expect(screen.getByTestId('map-summary').props.children).toMatch(/^3 мекеме · \d+ км ішінде$/);
    expect(screen.getByText('Жақыннан ▾')).toBeTruthy();
    expect(screen.getAllByText(' · Ашық').length).toBe(2);
    expect(screen.getByText(' · Жабық')).toBeTruthy();
    expect(screen.getByText('Картада')).toBeTruthy();
  });

  it('орысша', async () => {
    await wrap(<MapScreen />, 'ru');
    expect(await screen.findByText('Список · 3')).toBeTruthy();
    expect(screen.getByPlaceholderText('Заведение или блюдо')).toBeTruthy();
    expect(screen.getByText('2 пакета · от 6 000 ₸')).toBeTruthy();
  });
});

describe('Ағылшынша экранда кириллица қалмайды (42-құжат)', () => {
  // Деректің өзі (мекеме/пакет атауы, мекенжай — мекеме береді): ағылшыншасы жоқ болса өзгеріссіз
  const allow: string[] = [];
  it.each([
    ['MapScreen', () => <MapScreen />],
  ])('%s', async (_n, ui) => {
    await wrap(ui(), 'en');
    await screen.findAllByText(/./);
    expect(cyrillicLeft(screen.toJSON(), allow)).toEqual([]);
  });
});
