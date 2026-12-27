// Басты беттегі ауыспалы блок (Патша, 2026-12-27): 1) «Болат» → іздеу, 2) «Қалай жұмыс істейді?» → /how. Карта слайды жоқ, «Сыйлық» тек gifts қосулы болса.
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { allOff, allOn } from '@/lib/features.testutil';
import { DarkScope, ThemeProvider } from '@/theme/ThemeProvider';
import { Banners, CategoryShelf } from './parts';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
let mockFont = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 393, height: 852, scale: 3, fontScale: mockFont }) }));

const show = (lang: Lang = 'kk') => render(<ThemeProvider><LangProvider initial={lang}><Banners k={1} /></LangProvider></ThemeProvider>);
const keys = () => screen.getAllByTestId(/^banner-/).map((x) => x.props.testID);

beforeEach(() => { mockFont = 1; allOff(); jest.mocked(router.push).mockClear(); });

it('екі слайд: бірінші — Болат, екінші — қалай жұмыс істейді; карта жоқ', async () => {
  await show();
  expect(keys()).toEqual(['banner-save', 'banner-how']);
  expect(StyleSheet.flatten(screen.getByTestId('banner-save').props.style)).toMatchObject({ width: 320, height: 120, backgroundColor: '#FFFFFF' });
  expect(screen.getByTestId('banner-save').props.accessibilityLabel).toBe('Бірден алсаңыз, арзанырақ. Қолданбаған пакетті 14 күн ішінде қайтара аласыз. Ұсыныстарды көру');
  expect(screen.getByTestId('banner-how').props.accessibilityLabel).toBe('Қалай жұмыс істейді? Пакет аласыз. Сканерлейсіз. Қалғаны сізде');
  expect(screen.queryByText(/%/)).toBeNull(); // қолмен жазылған пайыз жоқ
});

it('Болат жарық режимде ақ, түнгі режимде қара; жазуы мен батырмасы да соған сай ауысады', async () => {
  const look = () => ({
    bg: StyleSheet.flatten(screen.getByTestId('banner-save').props.style).backgroundColor,
    title: StyleSheet.flatten(screen.getAllByText('Бірден алсаңыз, арзанырақ')[0].props.style).color,
    cta: StyleSheet.flatten(screen.getAllByText(/Ұсыныстарды көру/)[0].props.style).color,
  });
  const day = await show();
  expect(look()).toEqual({ bg: '#FFFFFF', title: '#111111', cta: '#FFFFFF' });
  await day.unmount();
  await render(<ThemeProvider><LangProvider initial="kk"><DarkScope><Banners k={1} /></DarkScope></LangProvider></ThemeProvider>);
  expect(look()).toEqual({ bg: '#000000', title: '#F4F4F5', cta: '#0B0B0C' });
});

it('карточканың бұрышы жоғарыдағы санат ұяшықтарымен дәл бірдей, кіші телефонда да', async () => {
  for (const k of [1, 0.92]) {
    const r = await render(<ThemeProvider><LangProvider initial="kk"><CategoryShelf k={k} counts={{ food: 1, coffee: 1, hair: 1 }} onPick={jest.fn()} /><Banners k={k} /></LangProvider></ThemeProvider>);
    const shape = (id: string) => { const x = StyleSheet.flatten(screen.getByTestId(id).props.style); return [x.borderRadius, x.borderCurve]; };
    for (const id of ['cat-tile-coffee', 'cat-tile-hair', 'cat-tile-food', 'banner-save', 'banner-how']) expect(shape(id)).toEqual([18 * k, 'continuous']);
    await r.unmount();
  }
});

it('басқанда: Болат — үнемі көбі алдымен тұрған іздеу, екіншісі — «Қалай жұмыс істейді» беті', async () => {
  await show();
  await fireEvent.press(screen.getByTestId('banner-save'));
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/search', params: { sort: 'best' } });
  await fireEvent.press(screen.getByTestId('banner-how'));
  expect(router.push).toHaveBeenLastCalledWith('/how');
});

it('жүйелік қаріп үлкен болса, слайд биіктейді — мәтіндер бір-біріне шықпайды', async () => {
  mockFont = 1.4; await show();
  for (const k of keys()) expect(StyleSheet.flatten(screen.getByTestId(k).props.style).height).toBe(148);
  // қайтару туралы жол да кеңейеді (206 → 284): 1,4 есе қаріпте үш тілде де екі жолға сыяды, кесілмейді
  expect(StyleSheet.flatten(screen.getAllByText('Қолданбаған пакетті 14 күн ішінде қайтара аласыз')[0].props.style).width).toBe(284);
});

it('сыйлау қосылса, «Сыйлық» үшінші болып шығады', async () => {
  allOn(); await show();
  expect(keys()).toEqual(['banner-save', 'banner-how', 'banner-gift']);
});

it('орысша мен ағылшынша толық аударылған', async () => {
  const ru = await show('ru');
  expect(screen.getAllByText('Сразу несколько — дешевле').length).toBeGreaterThan(0);
  expect(screen.getByText('Остаток у вас')).toBeTruthy();
  await ru.unmount();
  const en = await show('en');
  expect(screen.getByText('How does it work?')).toBeTruthy();
  expect(cyrillicLeft(en.toJSON())).toEqual([]);
});
