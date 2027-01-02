// Патша, 2026-12-26: «Пакеттерім» бетіндегі күн белгісі де мерзімінің түсінде — 3 күнге дейін қызыл, 4–7 күн сары, көбі жасыл
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ThemeProvider } from '@/theme/ThemeProvider';
import { DaysPill } from './PackCardParts';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() } }));

// eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS файл
const { theme } = require('../theme/colors') as { theme: Record<'light' | 'dark', Record<string, string>> };
const c = theme.light;

it.each([
  [2, '2 күн қалды', c.ringLowSoft, c.dDanger],
  [3, '3 күн қалды', c.ringLowSoft, c.dDanger],
  [4, '4 күн', c.ringMidSoft, c.yellowInk],
  [7, '7 күн', c.ringMidSoft, c.yellowInk],
  [8, '8 күн', c.ringOkSoft, c.success],
  [28, '28 күн', c.ringOkSoft, c.success],
])('%i күн: белгінің фоны мен жазуы бір түсте', async (days, text, bg, ink) => {
  await render(<ThemeProvider><DaysPill days={days} text={text} /></ThemeProvider>);
  expect(StyleSheet.flatten(screen.getByTestId('days-pill').props.style).backgroundColor).toBe(bg);
  expect(StyleSheet.flatten(screen.getByText(text).props.style).color).toBe(ink);
});
