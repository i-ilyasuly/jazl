// Duet 2 · 25 «Интернет жоқ» (Figma 900:5169): мәтін, батырмалар, өзі қайта сұрау — қазақша/орысша; пакеттер интернетсіз де ашылады.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { NetworkError } from '@/api';
import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { prefs } from '@/lib/prefs';
import { usePacks } from '@/packs/api';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { OFFLINE_RETRY_MS, OfflineState } from './Offline';

const mockGet = jest.fn();
jest.mock('@/api', () => ({ ...jest.requireActual('@/api'), api: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn() } }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), navigate: jest.fn(), canGoBack: () => true } }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ status: 'signedIn' }) }));

const wrap = (ui: ReactNode, lang: Lang = 'kk') => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 54, left: 0, right: 0, bottom: 34 } }}>
    <ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider>
  </SafeAreaProvider>,
);

describe('Duet 2 · 25 Интернет жоқ', () => {
  it('kk: мәтіндер, «Қайта көру», «Пакеттерімді ашу», 5 с сайын өзі қайта сұрайды', async () => {
    jest.useFakeTimers();
    const retry = jest.fn(); const packs = jest.fn();
    await wrap(<OfflineState onRetry={retry} onPacks={packs} />);
    expect(screen.getByTestId('flower-scene-offline', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('Интернет жоқ')).toBeTruthy();
    expect(screen.getByText('Байланыс оралғанда бет өзі жаңарады. Сатып алған пакеттеріңіз бен QR сканер интернетсіз де ашылады.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Қайта көру'));
    expect(retry).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Пакеттерімді ашу'));
    expect(packs).toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(OFFLINE_RETRY_MS * 2); });
    expect(retry).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });

  it('ru: мәтіндер; пакет батырмасы жоқ болса көрінбейді', async () => {
    await wrap(<OfflineState onRetry={jest.fn()} />, 'ru');
    expect(screen.getByText('Нет интернета')).toBeTruthy();
    expect(screen.getByText('Страница обновится сама, когда связь вернётся. Купленные пакеты и QR-сканер открываются и без интернета.')).toBeTruthy();
    expect(screen.getByText('Попробовать снова')).toBeTruthy();
    expect(screen.queryByTestId('offline-packs')).toBeNull();
  });

  it('пакеттер: сәтті жауап сақталады, желі жоқта сол көрсетіледі', async () => {
    const list = [{ id: 'p1', offerSlug: 'latte', unitsTotal: 10, unitsLeft: 4, pricePaid: 9000, validUntil: '2027-01-01T00:00:00Z', status: 'active', source: 'buy', createdAt: '2026-12-01T00:00:00Z' }];
    const qw = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>{children}</QueryClientProvider>;
    mockGet.mockResolvedValueOnce({ packs: list });
    const a = await renderHook(() => usePacks(), { wrapper: qw });
    await waitFor(() => expect(a.result.current.data).toEqual(list));
    expect(JSON.parse((await prefs.get('packsCache')) ?? '[]')).toEqual(list);
    mockGet.mockRejectedValueOnce(new NetworkError());
    const b = await renderHook(() => usePacks(), { wrapper: qw });
    await waitFor(() => expect(b.result.current.data).toEqual(list));
    await prefs.clearPersonal();
    expect(await prefs.get('packsCache')).toBeNull();
  });
});

describe('Ағылшынша экранда кириллица қалмайды (42-құжат)', () => {
  // Деректің өзі (мекеме/пакет атауы, мекенжай — мекеме береді): ағылшыншасы жоқ болса өзгеріссіз
  const allow: string[] = [];
  it.each([
    ['OfflineState', () => <OfflineState onRetry={jest.fn()} onPacks={jest.fn()} />],
  ])('%s', async (_n, ui) => {
    await wrap(ui(), 'en');
    await screen.findAllByText(/./);
    expect(cyrillicLeft(screen.toJSON(), allow)).toEqual([]);
  });
});
