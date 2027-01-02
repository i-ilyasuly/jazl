// Ашылу беті: анимация қосымшаны күттірмейді, қосымша дайын болса — бірден ашылады; жылы ашылуда мүлде шықпайды
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as RN from 'react-native';

import { prefs } from '@/lib/prefs';
import { Opening, resetOpening } from './Opening';
import { opening } from './openingStore';

const mockHide = jest.fn();
jest.mock('@/lib/splash', () => ({ hideSplash: () => mockHide() }));
jest.mock('@/ui/motion/FlowerPlayer', () => {
  const React = jest.requireActual('react'); const { View } = jest.requireActual('react-native');
  return { FlowerPlayer: ({ id, onReady }: { id: string; onReady?: () => void }) => { React.useEffect(() => { onReady?.(); }, [onReady]); return React.createElement(View, { testID: `player-${id}` }); } };
});
const scheme = jest.spyOn(RN, 'useColorScheme');
const has = (id: string) => screen.queryByTestId(id, { includeHiddenElements: true });
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const start = async (seen = true, mode: 'light' | 'dark' = 'dark') => {
  scheme.mockReturnValue(mode); await prefs.set('onboarded', seen ? '1' : '0');
  await render(<Opening />); await pass(20);
};
beforeEach(() => { jest.useFakeTimers(); resetOpening(); mockHide.mockClear(); });
afterEach(() => { jest.useRealTimers(); });

it('бірден шығады, қосымша дайын болғанша тұрады; дайын болса — гүл қол бұлғап үлгерген соң ғана ашылады', async () => {
  await start();
  expect(has('opening')).toBeTruthy();
  expect(has('player-soft-daily')).toBeTruthy();
  await pass(300);
  await act(async () => opening.release('app'));
  await pass(300);
  expect(has('opening')).toBeTruthy(); // 0,6 с: гүл әлі қол бұлғап тұр
  await pass(700);
  expect(has('opening')).toBeNull();
  expect(opening.get()).toBe('gone');
});

it('қосымша баяу жүктелсе, анимация біткен соң бөлек күттірмейді', async () => {
  await start();
  await pass(2500);
  expect(has('opening')).toBeTruthy();
  await act(async () => opening.release('app'));
  await pass(330);
  expect(has('opening')).toBeNull();
});

it('экранды басса — күтпей ашылады', async () => {
  await start();
  await act(async () => opening.release('app'));
  await fireEvent.press(screen.getByTestId('opening-skip', { includeHiddenElements: true }));
  await pass(330);
  expect(has('opening')).toBeNull();
});

it('күндіз — қара түймедақ, түнде — ақ', async () => {
  await start(true, 'light');
  expect(has('player-soft-dailyDay')).toBeTruthy();
  expect(has('player-soft-daily')).toBeNull();
  expect(opening.isDark()).toBe(false);
});

it('алғаш ашқан адамға сәлем осында берілмейді: гүл қара сахнаға көшеді', async () => {
  await start(false, 'light');
  expect(has('flower-scene-dailyDay')).toBeNull();
  await act(async () => opening.release('stage'));
  await pass(400);
  expect(opening.get()).toBe('gone');
});

it('қосымша жадта тұрса — қайта шықпайды', async () => {
  await start();
  await act(async () => opening.release('app'));
  await pass(1500);
  await screen.unmount();
  await render(<Opening />);
  expect(has('opening')).toBeNull();
});

it('астындағы бет қатып қалса да, экранды жауып тұрмайды', async () => {
  await start();
  await pass(6100);
  expect(has('opening')).toBeNull();
});
