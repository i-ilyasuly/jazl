// Кіру беті: батырмалар сәлемдесу бетіндегідей — үлкен Google, астында Telegram (Apple тек сервер қосса); телефонмен кіру жоқ.
import { fireEvent, render, screen } from '@testing-library/react-native';

import Login from '@/app/(auth)/login';

let mockAuth: Record<string, unknown> = {}, mockReady = true;
const mockGoogle = jest.fn(), mockTelegram = jest.fn(), mockAfter = jest.fn();
jest.mock('expo-router', () => ({ router: { push: jest.fn(), canGoBack: () => true }, useLocalSearchParams: () => ({ next: '/packs' }) }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/auth/api', () => ({ useAppConfig: () => ({ data: { auth: mockAuth } }) }));
jest.mock('@/auth/google', () => ({ useGoogle: () => ({ ready: mockReady, busy: false, login: mockGoogle }) }));
jest.mock('@/auth/telegramLogin', () => ({ useTelegram: () => ({ busy: false, login: mockTelegram }) }));
jest.mock('@/auth/flow', () => ({ afterSignIn: (...a: unknown[]) => mockAfter(...a) }));
jest.mock('@/i18n', () => ({ useT: () => ({ t: (s: string) => s, lang: 'kk' }) }));
jest.mock('@/lib/links', () => ({ openLegal: jest.fn() }));
jest.mock('@/lib/nav', () => ({ goBack: jest.fn() }));
jest.mock('@/ui/Feedback', () => ({ useToast: () => jest.fn() }));
jest.mock('@/theme/ThemeProvider', () => ({ useTheme: () => ({ c: new Proxy({}, { get: () => 'transparent' }), scheme: 'light' }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const ids = () => ['google', 'apple', 'telegram', 'phone-field'].filter((x) => screen.queryByTestId(`login-${x}`));
beforeEach(() => { jest.clearAllMocks(); mockReady = true; mockAuth = { phone: false, google: true, telegram: true, apple: false }; });

it('үлкен Google, астында Telegram; телефон да, ескі түсініктеме де жоқ', async () => {
  await render(<Login />); expect(ids()).toEqual(['google', 'telegram']);
  expect(screen.getByText('Google арқылы кіру')).toBeTruthy(); expect(screen.getByText('Telegram')).toBeTruthy(); expect(screen.queryByText(/бір басумен/)).toBeNull();
  await fireEvent.press(screen.getByTestId('login-telegram')); expect(mockTelegram).toHaveBeenCalledWith('/packs');
  await fireEvent.press(screen.getByTestId('login-google')); mockGoogle.mock.calls[0][0](); expect(mockAfter).toHaveBeenCalledWith('/packs');
});

it('Apple қосылса — Telegram-ның қасында; Google жоқ телефонда үлкені Telegram', async () => {
  mockAuth.apple = true; const v = await render(<Login />); expect(ids()).toEqual(['google', 'apple', 'telegram']);
  mockReady = false; mockAuth = { ...mockAuth, apple: false }; await v.rerender(<Login />); expect(ids()).toEqual(['telegram']); expect(screen.getByText('Telegram арқылы кіру')).toBeTruthy();
});
