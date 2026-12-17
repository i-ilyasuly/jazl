// Duet 2 · 03 v2-b: интродағы хабарландыру беті — мысалдар, үш ауыстырғыш, «Қосу» таңдауды сақтап, рұқсат сұрайды.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import NotifyIntro from '@/app/(onboarding)/notify';
import { LangProvider } from '@/i18n';
import { applyNotifyIntro } from '@/lib/notifyIntro';
import { prefs } from '@/lib/prefs';
import { ThemeProvider } from '@/theme/ThemeProvider';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
const mockAsk = jest.fn(async () => true);
jest.mock('@/lib/push', () => ({ askPush: () => mockAsk() }));

const wrap = (ui: ReactNode, lang: 'kk' | 'ru' = 'kk') => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
    <ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider>
  </SafeAreaProvider>,
);

beforeEach(() => { mockPush.mockClear(); mockAsk.mockClear(); });

test('мәтін, ауыстырғыштар, «Қосу» → сақтайды және рұқсат сұрайды', async () => {
  await wrap(<NotifyIntro />);
  expect(screen.getByText('Маңызды сәтті жіберіп алмаңыз')).toBeTruthy();
  expect(screen.getByTestId('intro-notify-expiry').props.value).toBe(true);
  expect(screen.getByTestId('intro-notify-gift').props.value).toBe(true);
  expect(screen.getByTestId('intro-notify-offers').props.value).toBe(false);
  await fireEvent(screen.getByTestId('intro-notify-offers'), 'valueChange', true);
  await fireEvent.press(screen.getByTestId('intro-notify-on'));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/setup'));
  expect(mockAsk).toHaveBeenCalled();
  expect(JSON.parse((await prefs.get('notifyIntro')) ?? '{}')).toEqual({ expiry: true, offers: true });
  const upd = jest.fn(async () => undefined);
  await applyNotifyIntro(upd);
  expect(upd).toHaveBeenCalledWith({ notify: { expiry: true, offers: true } });
  expect(await prefs.get('notifyIntro')).toBeNull();
});

test('«Кейінірек» рұқсат сұрамайды', async () => {
  await wrap(<NotifyIntro />);
  await fireEvent.press(screen.getByTestId('intro-notify-later'));
  expect(mockPush).toHaveBeenCalledWith('/setup');
  expect(mockAsk).not.toHaveBeenCalled();
});

test('орысша', async () => {
  await wrap(<NotifyIntro />, 'ru');
  expect(screen.getByText('Не пропустите важное')).toBeTruthy();
  expect(screen.getByText('Включить уведомления')).toBeTruthy();
  expect(screen.getByText('Позже')).toBeTruthy();
});
