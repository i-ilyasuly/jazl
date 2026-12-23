// Duet 2 · 30 «Орналасу» (Figma 916:6828 рұқсат экраны, 916:7050 қала таңдау): мәтіндер, «Жуырда», «Рұқсат беру» → сұрау,
// «Қаланы өзім таңдаймын» → қала парағы — қазақша да, орысша да.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import LocationScreen from '@/app/location';
import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { CityBody } from '@/location/CityPick';
import { ThemeProvider } from '@/theme/ThemeProvider';

const mockVenue = (slug: string, name: string, kind: string) => ({ slug, name, kind, city: 'karaganda', rating: 4.8, reviewsCount: 5, acceptsPreorder: true, about: null, trust: null,
  branches: [{ id: `b-${slug}`, address: 'Бұқар жырау, 1', lat: 49.8, lng: 73.1, hours: null, allowsCourier: false }] });
const mockOffer = (slug: string, venueSlug: string, kind: string, price: number) => ({ slug, venueSlug, title: slug, titleRu: slug, category: null, kind, unitName: 'дана', units: 5, price,
  regularUnitPrice: price / 4, validDays: 30, sizes: null, details: null, rules: null, limit: null, photos: [], promoted: false, status: 'active', stats: { sold: 0, active: 0 }, saleUntil: null, createdAt: '2026-11-01T00:00:00Z' });
const mockCatalog = { venues: [mockVenue('damdi', 'Dämdi Doner', 'food'), mockVenue('brew', 'Brew Point', 'coffee')], offers: [mockOffer('doner', 'damdi', 'food', 6000), mockOffer('latte', 'brew', 'coffee', 2500)] };
const mockRequest = jest.fn(() => Promise.resolve('granted'));

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), navigate: jest.fn(), canGoBack: () => true }, useFocusEffect: jest.fn() }));
jest.mock('@/location/LocationProvider', () => ({ useLocation: () => ({ perm: 'unknown', asked: false, coords: null, request: mockRequest, markAsked: jest.fn() }) }));
jest.mock('@/auth/AuthProvider', () => ({ ...jest.requireActual('@/auth/AuthProvider'), useAuth: () => ({ status: 'guest', user: null, updateMe: jest.fn() }) }));
jest.mock('@/api', () => ({ ...jest.requireActual('@/api'), api: { get: jest.fn(() => Promise.resolve(mockCatalog)), post: jest.fn() } }));

const wrap = (ui: ReactNode, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}><SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
    <GestureHandlerRootView><ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider></GestureHandlerRootView>
  </SafeAreaProvider></QueryClientProvider>,
);

describe('Duet 2 · 30 Орналасу', () => {
  it('қала парағы: мекеме саны, ашылмаған қала «Жуырда», «Дайын» таңдалғанды қайтарады', async () => {
    const onDone = jest.fn();
    await wrap(<CityBody value="karaganda" onDone={onDone} />);
    expect(screen.getByText('Қаланы таңдаңыз')).toBeTruthy();
    expect(await screen.findByText('2 мекеме')).toBeTruthy();
    expect(screen.getAllByText('Жуырда').length).toBe(2);
    expect(screen.getByPlaceholderText('Қала іздеу')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('city-pick-astana'));
    await fireEvent.press(screen.getByTestId('city-done'));
    expect(onDone).toHaveBeenCalledWith('karaganda');
    await fireEvent.changeText(screen.getByTestId('city-search'), 'алм');
    expect(screen.queryByText('Қарағанды')).toBeNull();
    expect(screen.getByText('Алматы')).toBeTruthy();
  });

  it('рұқсат экраны: мәтін, «Рұқсат беру» сұрайды, «Қаланы өзім таңдаймын» парақты ашады', async () => {
    await wrap(<LocationScreen />);
    expect(screen.getByText('Жаныңыздағы ұсыныстарды көрсетейік')).toBeTruthy();
    expect(screen.getByText('Кейін баптаулардан өшіре аласыз')).toBeTruthy();
    expect(await screen.findByText('Dämdi Doner', { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('location-allow'));
    expect(mockRequest).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('location-city'));
    expect(screen.getByText('Қаланы таңдаңыз')).toBeTruthy();
  });

  it('орысша', async () => {
    await wrap(<CityBody value="karaganda" onDone={jest.fn()} />, 'ru');
    expect(screen.getByText('Выберите город')).toBeTruthy();
    expect(screen.getAllByText('Скоро').length).toBe(2);
  });
});

describe('Ағылшынша экранда кириллица қалмайды (42-құжат)', () => {
  // Деректің өзі (мекеме/пакет атауы, мекенжай — мекеме береді): ағылшыншасы жоқ болса өзгеріссіз
  const allow: string[] = [];
  it.each([
    ['CityBody', () => <CityBody value="karaganda" onDone={jest.fn()} />],
    ['LocationScreen-1', () => <LocationScreen />],
  ])('%s', async (_n, ui) => {
    await wrap(ui(), 'en');
    await screen.findAllByText(/./);
    expect(cyrillicLeft(screen.toJSON(), allow)).toEqual([]);
  });
});
