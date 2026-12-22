// Сәлемдесу (Қара сахна): сәлем → алты кофе → бір кофе алынды → қала мен келісім; тіл бірінші бетте; келісімсіз өтпейді
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OnboardingSetup from '@/app/(onboarding)/setup';
import Welcome from '@/app/(onboarding)/welcome';
import { LangProvider } from '@/i18n';
import { prefs } from '@/lib/prefs';
import { DarkScope, ThemeProvider } from '@/theme/ThemeProvider';

const mockPush = jest.fn(), mockReplace = jest.fn(), mockFinish = jest.fn(async () => undefined), mockHide = jest.fn(), mockLegal = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return { router: { push: (...a: unknown[]) => mockPush(...a), replace: (...a: unknown[]) => mockReplace(...a) }, useFocusEffect: (f: () => void) => useEffect(f, [f]) };
});
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ finishOnboarding: mockFinish }) }));
jest.mock('@/lib/splash', () => ({ hideSplash: () => mockHide() }));
jest.mock('@/lib/links', () => ({ openLegal: (...a: unknown[]) => mockLegal(...a) }));

const open = (el: React.ReactElement) => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 54, left: 0, right: 0, bottom: 34 } }}>
    <ThemeProvider><LangProvider initial="kk"><DarkScope>{el}</DarkScope></LangProvider></ThemeProvider>
  </SafeAreaProvider>,
);
const hidden = (id: string) => screen.queryByTestId(id, { includeHiddenElements: true });
beforeEach(() => jest.clearAllMocks());

describe('Сәлемдесу', () => {
  it('үш қадам: сәлем → алты желек → бір желек кофеге айналды → қала', async () => {
    await open(<Welcome />);
    expect(screen.getByText('Сәлем!')).toBeTruthy();
    expect(hidden('flower-scene-first')).toBeTruthy();
    await waitFor(() => expect(mockHide).toHaveBeenCalled(), { timeout: 2000 });
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen.getByText('Бір пакет —\nалты кофе')).toBeTruthy();
    expect(hidden('pack-flower-6')).toBeTruthy();
    expect(screen.queryByText('1 кофе алынды')).toBeNull();
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen.getByText('1 кофе алынды')).toBeTruthy();
    expect(screen.getByText('Тағы бес\nкофе қалды')).toBeTruthy();
    expect(hidden('pack-flower-5')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(mockPush).toHaveBeenCalledWith('/setup');
  });

  it('тіл бірінші бетте ауысады', async () => {
    await open(<Welcome />);
    await fireEvent.press(screen.getByTestId('welcome-lang-ru'));
    expect(screen.getByText('Привет!')).toBeTruthy();
    expect(screen.getByText('Начать')).toBeTruthy();
    expect(await prefs.get('lang')).toBe('ru');
  });

  it('Android «артқа» — алдыңғы қадамға, бірінші қадамда қосымшадан шығады', async () => {
    const on = jest.spyOn(BackHandler, 'addEventListener');
    await open(<Welcome />);
    const back = () => (on.mock.calls.at(-1)![1] as () => boolean)();
    expect(back()).toBe(false);
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(back()).toBe(true);
    await waitFor(() => expect(screen.getByText('Сәлем!')).toBeTruthy());
    on.mockRestore();
  });

  it('келісім белгісі бос тұрады, белгісіз өтпейді; белгілеген соң қала сақталып, Басты бет ашылады', async () => {
    await open(<OnboardingSetup />);
    const box = () => screen.getByTestId('terms-agree');
    expect(box().props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent.press(screen.getByTestId('terms-start'));
    expect(screen.getByText('Жалғастыру үшін шарттармен келісіңіз')).toBeTruthy();
    expect(mockFinish).not.toHaveBeenCalled();
    await fireEvent.press(box());
    expect(box().props.accessibilityState).toMatchObject({ checked: true });
    expect(hidden('flower-scene-daily')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('terms-start'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockFinish).toHaveBeenCalledTimes(1);
    expect(await prefs.get('city')).toBe('karaganda');
  });

  it('үш құжат та өз бетін ашады, келісімді өзгертпейді', async () => {
    await open(<OnboardingSetup />);
    for (const d of ['terms', 'privacy', 'refund']) await fireEvent.press(screen.getByTestId(`terms-doc-${d}`));
    expect(mockLegal.mock.calls.map((x) => x[1])).toEqual(['terms', 'privacy', 'refund']);
    expect(screen.getByTestId('terms-agree').props.accessibilityState).toMatchObject({ checked: false });
  });
});
