// Сәлемдесу: түймедақ → үш сурет → кідіріс → қайта түймедақ; кіру батырмалары барлық суретте бірдей; қонақ болып кіру; тіл осы бетте.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Welcome, { REST, SHOW } from '@/app/(onboarding)/welcome';
import { LangProvider } from '@/i18n';
import { prefs } from '@/lib/prefs';
import { DarkScope, ThemeProvider } from '@/theme/ThemeProvider';

const mockPush = jest.fn(), mockReplace = jest.fn(), mockFinish = jest.fn(async () => undefined), mockHide = jest.fn(), mockLegal = jest.fn(), mockGoogle = jest.fn();
const mockState = { status: 'guest', google: true, auth: { apple: true, telegram: true } };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return { router: { push: (...a: unknown[]) => mockPush(...a), replace: (...a: unknown[]) => mockReplace(...a) }, useFocusEffect: (f: () => void) => useEffect(f, [f]) };
});
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ status: mockState.status, finishOnboarding: mockFinish }) }));
jest.mock('@/auth/api', () => ({ useAppConfig: () => ({ data: { auth: mockState.auth } }) }));
jest.mock('@/auth/google', () => ({ useGoogle: () => ({ ready: mockState.google, busy: false, login: (...a: unknown[]) => mockGoogle(...a) }) }));
jest.mock('@/lib/splash', () => ({ hideSplash: () => mockHide() }));
jest.mock('@/lib/links', () => ({ openLegal: (...a: unknown[]) => mockLegal(...a) }));
jest.mock('@/ui/Feedback', () => ({ useToast: () => jest.fn() }));

jest.setTimeout(30_000); // толық айналым (≈40 с жалған уақыт) жүктелген машинада 5 секундтан ұзаққа созылады
const open = () => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 54, left: 0, right: 0, bottom: 34 } }}>
    <ThemeProvider><LangProvider initial="kk"><DarkScope><Welcome /></DarkScope></LangProvider></ThemeProvider>
  </SafeAreaProvider>,
);
const hidden = (id: string) => screen.queryByTestId(id, { includeHiddenElements: true });
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
beforeEach(async () => { jest.useFakeTimers(); jest.clearAllMocks(); Object.assign(mockState, { status: 'guest', google: true, auth: { apple: true, telegram: true } }); await prefs.remove('city'); });
afterEach(() => { jest.useRealTimers(); });

describe('Сәлемдесу', () => {
  it('түймедақ сәлем береді, үш сурет өзі ауысады, соңында кідіріп, қайта түймедақтан басталады', async () => {
    await open();
    expect(screen.getByLabelText('Сәлем!')).toBeTruthy();
    expect(hidden('flower-scene-first')).toBeTruthy();
    await wait(800); // гүл орнына барды
    expect(mockHide).toHaveBeenCalled();
    await wait(SHOW[0] - 200); expect(hidden('welcome-0')).toBeTruthy();
    await wait(300); expect(screen.getByText('Бір рет төлеп,\nалты кофе алыңыз')).toBeTruthy();
    expect(hidden('welcome-pack-1')).toBeTruthy();
    await wait(4500); expect(hidden('welcome-pack-flower')).toBeTruthy();
    await wait(SHOW[1] - 4500 + 100); expect(screen.getByText('Кассада сканерлеп,\nкофеңізді алыңыз')).toBeTruthy();
    expect(hidden('welcome-till-6')).toBeTruthy(); expect(hidden('flower-scene-first')).toBeNull();
    await wait(3000); expect(hidden('welcome-till-5')).toBeTruthy();
    await wait(SHOW[2] - 3000 + 100); expect(screen.getByText('Сүйікті орындарыңыз\n30%-ға дейін арзан')).toBeTruthy();
    await wait(SHOW[3] + REST - 500); expect(hidden('welcome-3')).toBeTruthy();
    await wait(700); await wait(50); expect(screen.getByLabelText('Сәлем!')).toBeTruthy(); expect(hidden('flower-scene-first')).toBeTruthy();
  });

  it('кіру батырмалары барлық суретте тұрады: Google үлкен, Apple мен Telegram қатар', async () => {
    await open(); await wait(800);
    for (let i = 0; i < SHOW.length; i++) {
      expect(screen.getByText('Google арқылы кіру')).toBeTruthy();
      for (const id of ['welcome-google', 'welcome-apple', 'welcome-telegram', 'welcome-guest']) expect(screen.getByTestId(id)).toBeTruthy();
      await fireEvent.press(screen.getByTestId('welcome-next'));
    }
    expect(hidden('welcome-0')).toBeTruthy(); // айналып келді
    await fireEvent.press(screen.getByTestId('welcome-prev')); expect(hidden('welcome-3')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('welcome-telegram')); expect(mockPush).toHaveBeenCalledWith('/telegram');
    await fireEvent.press(screen.getByTestId('welcome-google')); await act(async () => { mockGoogle.mock.calls[0][0](); });
    expect(mockFinish).toHaveBeenCalledTimes(1); expect(mockReplace).toHaveBeenCalledWith('/');
  });

  it('Google мен Apple қосылмаған телефонда — тек Telegram, үлкен батырма', async () => {
    Object.assign(mockState, { google: false, auth: { apple: false, telegram: true } });
    await open();
    expect(screen.getByText('Telegram арқылы кіру')).toBeTruthy();
    expect(hidden('welcome-google')).toBeNull(); expect(hidden('welcome-apple')).toBeNull();
  });

  it('қонақ болып кіреді: ашық қала сақталады, Басты бет бір рет ашылады', async () => {
    await open(); await wait(10);
    await fireEvent.press(screen.getByTestId('welcome-guest')); await fireEvent.press(screen.getByTestId('welcome-guest'));
    expect(mockFinish).toHaveBeenCalledTimes(1); expect(mockReplace).toHaveBeenCalledWith('/');
    expect(await prefs.get('city')).toBe('karaganda');
  });

  it('Telegram-мен кіріп оралған адам бірден Басты бетке өтеді', async () => {
    mockState.status = 'signedIn';
    await open(); await wait(10);
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  it('тіл осы бетте ауысады, құжаттар ашылады', async () => {
    await open();
    await fireEvent.press(screen.getByTestId('welcome-lang-ru'));
    expect(screen.getByLabelText('Привет!')).toBeTruthy(); expect(screen.getByText('Войти через Google')).toBeTruthy();
    for (const d of ['terms', 'privacy']) await fireEvent.press(screen.getByTestId(`welcome-${d}`));
    expect(mockLegal.mock.calls.map((x) => x[1])).toEqual(['terms', 'privacy']);
  });
});
