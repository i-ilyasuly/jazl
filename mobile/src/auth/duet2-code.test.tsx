// Telegram бот растауы (iOS/fallback): 3 қадам, таймер, SMS батырмасы жоқ, onboarding аяқтау, inFlight lock және ағылшыншада кириллица жоқ.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import TelegramLogin from '@/app/(auth)/telegram';
import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { ThemeProvider } from '@/theme/ThemeProvider';

const mockReplace = jest.fn();
const mockPoll = jest.fn();
const mockSignIn = jest.fn(async () => undefined);
const mockFinishOnboarding = jest.fn(async () => undefined);
let mockOnboarded = true;
let mockParams: Record<string, string> = {};

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: (...a: unknown[]) => mockReplace(...a), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('expo-linking', () => ({ openURL: jest.fn(() => Promise.resolve()), createURL: () => 'medeo://auth/telegram' }));
jest.mock('@/auth/AuthProvider', () => ({
  ...jest.requireActual('@/auth/AuthProvider'),
  useAuth: () => ({ onboarded: mockOnboarded, signIn: mockSignIn, finishOnboarding: mockFinishOnboarding, updateMe: jest.fn() }),
}));
jest.mock('@/auth/api', () => ({
  ...jest.requireActual('@/auth/api'),
  telegramLinkStart: jest.fn(() => Promise.resolve({ token: 'x'.repeat(24), url: 'https://t.me/bot', app: 'tg://resolve', expiresIn: 300 })),
  telegramLinkPoll: (...a: unknown[]) => mockPoll(...a),
}));

const wrap = (ui: ReactNode, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
    <GestureHandlerRootView><ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider></GestureHandlerRootView>
  </SafeAreaProvider></QueryClientProvider>,
);

describe('Telegram бот растауы (iOS/fallback)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOnboarded = true;
    mockParams = {};
    mockPoll.mockResolvedValue({ ok: false, error: 'pending' });
  });

  it('3 қадам, таймер, «Telegram-ды ашу» бар; «SMS арқылы кіру» батырмасы жоқ', async () => {
    await wrap(<TelegramLogin />);
    expect(screen.getByText('Telegram-да растаңыз')).toBeTruthy();
    expect(await screen.findByText(/^Растауды күтіп тұрмыз · [45]:\d\d$/)).toBeTruthy();
    expect(screen.getByText('Хабарлама жіберілді')).toBeTruthy();
    expect(screen.getByText('«Иә, кіремін» батырмасын басыңыз')).toBeTruthy();
    expect(screen.getByText('Осында өзі кіресіз')).toBeTruthy();
    expect(screen.getByText('Telegram-ды ашу')).toBeTruthy();
    expect(screen.queryByTestId('tg-sms')).toBeNull();
  });

  it('сәлемдесуден кіргенде (onboarded=false) finishOnboarding шақырып Басты бетке ауыстырады', async () => {
    mockOnboarded = false;
    mockPoll.mockResolvedValueOnce({ session: { accessToken: 'a', refreshToken: 'r' }, user: { id: 'u1' }, isNew: true });
    jest.useFakeTimers();
    try {
      await wrap(<TelegramLogin />);
      await act(async () => { await jest.advanceTimersByTimeAsync(2100); });
      await waitFor(() => expect(mockFinishOnboarding).toHaveBeenCalledTimes(1));
      expect(mockSignIn).toHaveBeenCalled();
      expect(mockReplace).toHaveBeenCalledWith('/');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('Ағылшынша экранда кириллица қалмайды (42-құжат)', () => {
  it('TelegramLogin-1', async () => {
    await wrap(<TelegramLogin />, 'en');
    await screen.findAllByText(/./);
    expect(cyrillicLeft(screen.toJSON(), [])).toEqual([]);
  });
});
