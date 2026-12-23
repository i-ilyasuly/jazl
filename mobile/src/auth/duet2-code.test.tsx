// Duet 2 · 31 «Кіру коды» (Figma v3-s 916:7559, v3-t 916:7629, v3-u 916:7701): кіруде 6 ұяшық (Патша: кіру/тіркелуде 6 сан),
// жасырылған нөмір, «Хабарламадан қою», қате кодта «Тағы N рет», «Жаңа код жіберу», «Telegram арқылы кіру»; Telegram күту экранының 3 қадамы.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CodeRoute, { maskPhone } from '@/app/(auth)/code';
import TelegramLogin from '@/app/(auth)/telegram';
import { ApiError } from '@/api';
import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { ThemeProvider } from '@/theme/ThemeProvider';

const mockVerify = jest.fn();
const mockReplace = jest.fn();
let mockClip = '482913';
jest.mock('expo-clipboard', () => ({ hasStringAsync: jest.fn(() => Promise.resolve(true)), getStringAsync: jest.fn(() => Promise.resolve(mockClip)) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: (...a: unknown[]) => mockReplace(...a), canGoBack: () => true },
  Redirect: () => null, useLocalSearchParams: () => ({ phone: '7012344512', channel: 'sms', resendIn: '42' }) }));
jest.mock('expo-linking', () => ({ openURL: jest.fn(() => Promise.resolve()), createURL: () => 'medeo://auth/telegram' }));
jest.mock('@/auth/AuthProvider', () => ({ ...jest.requireActual('@/auth/AuthProvider'), useAuth: () => ({ signIn: jest.fn(), updateMe: jest.fn() }) }));
jest.mock('@/auth/api', () => ({
  ...jest.requireActual('@/auth/api'),
  useAppConfig: () => ({ data: { auth: { phone: true, telegram: true, apple: false, google: false, otpChannels: ['sms'] } } }),
  verifyOtp: (...a: unknown[]) => mockVerify(...a),
  startOtp: jest.fn(),
  telegramLinkStart: jest.fn(() => Promise.resolve({ token: 'x'.repeat(24), url: 'https://t.me/bot', app: 'tg://resolve', expiresIn: 300 })),
  telegramLinkPoll: jest.fn(() => Promise.resolve({ ok: false, error: 'pending' })),
}));

const wrap = (ui: ReactNode, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
    <GestureHandlerRootView><ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider></GestureHandlerRootView>
  </SafeAreaProvider></QueryClientProvider>,
);

describe('Duet 2 · 31 Кіру коды', () => {
  beforeEach(() => { mockVerify.mockReset(); mockReplace.mockReset(); mockClip = '482913'; });

  it('нөмір жасырылады', () => {
    expect(maskPhone('7012344512')).toBe('+7 701 ••• 45 12');
  });

  it('код беті: 6 таңба, таймер, «Хабарламадан қою» кодты қойып өзі тексереді, Telegram-ға өту', async () => {
    mockVerify.mockReturnValue(new Promise(() => undefined));
    await wrap(<CodeRoute />);
    expect(screen.getByText('Кодты енгізіңіз')).toBeTruthy();
    expect(screen.getByText('+7 701 ••• 45 12 нөміріне 6 таңбалы код жібердік')).toBeTruthy();
    expect(screen.getByText('Кодты қайта жіберу · 0:42')).toBeTruthy();
    expect(screen.getByTestId('code-input').props.maxLength).toBe(6);
    expect(screen.getByText('Код келмей ме?')).toBeTruthy();
    await fireEvent.press(await screen.findByTestId('code-paste'));
    expect(mockVerify).toHaveBeenCalledWith('+77012344512', '482913');
    await fireEvent.press(screen.getByTestId('code-telegram'));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/telegram', params: {} });
  });

  it('қате код: «Тағы 2 рет», «Жаңа код жіберу»', async () => {
    mockVerify.mockRejectedValue(new ApiError(400, 'bad_code', { left: 2 }));
    await wrap(<CodeRoute />);
    await fireEvent.changeText(screen.getByTestId('code-input'), '482919');
    expect(await screen.findByText('Код қате. Тағы 2 рет енгізуге болады')).toBeTruthy();
    expect(screen.getByText('Жаңа код жіберу · 0:42')).toBeTruthy();
    expect(screen.queryByTestId('code-paste')).toBeNull();
  });

  it('Telegram күту: 3 қадам, таймер, батырмалар', async () => {
    await wrap(<TelegramLogin />);
    expect(screen.getByText('Telegram-да растаңыз')).toBeTruthy();
    expect(await screen.findByText(/^Растауды күтіп тұрмыз · [45]:\d\d$/)).toBeTruthy();
    expect(screen.getByText('Хабарлама жіберілді')).toBeTruthy();
    expect(screen.getByText('«Иә, кіремін» батырмасын басыңыз')).toBeTruthy();
    expect(screen.getByText('Осында өзі кіресіз')).toBeTruthy();
    expect(screen.getByText('Telegram-ды ашу')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('tg-sms'));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/phone', params: {} });
  });

  it('орысша', async () => {
    mockVerify.mockRejectedValue(new ApiError(400, 'bad_code', { left: 2 }));
    await wrap(<CodeRoute />, 'ru');
    expect(screen.getByText('Отправили 6-значный код на номер +7 701 ••• 45 12')).toBeTruthy();
    await act(async () => { fireEvent.changeText(screen.getByTestId('code-input'), '482919'); });
    expect(await screen.findByText('Неверный код. Можно ввести ещё 2 раза')).toBeTruthy();
    expect(screen.getByText('Не приходит код?')).toBeTruthy();
    expect(screen.getByText('Войти через Telegram')).toBeTruthy();
  });
});

describe('Ағылшынша экранда кириллица қалмайды (42-құжат)', () => {
  // Деректің өзі (мекеме/пакет атауы, мекенжай — мекеме береді): ағылшыншасы жоқ болса өзгеріссіз
  const allow: string[] = [];
  it.each([
    ['CodeRoute', () => <CodeRoute />],
    ['TelegramLogin-1', () => <TelegramLogin />],
  ])('%s', async (_n, ui) => {
    await wrap(ui(), 'en');
    await screen.findAllByText(/./);
    expect(cyrillicLeft(screen.toJSON(), allow)).toEqual([]);
  });
});
