// Басты беттегі ауыспалы блок (Патша, 2026-12-27): 1) «Болат» → іздеу, 2) «Қалай жұмыс істейді?» → /how. Карта слайды жоқ, «Сыйлық» тек gifts қосулы болса.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { FlatList, StyleSheet } from 'react-native';

import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { allOff, allOn } from '@/lib/features.testutil';
import { DarkScope, ThemeProvider } from '@/theme/ThemeProvider';
import { Banners } from './Banners';
import { CategoryShelf } from './CategoryShelf';

let mockBlur: (() => void) | undefined, mockFocus: (() => void | (() => void)) | undefined;
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useFocusEffect: (f: () => () => void) => { const { useEffect } = jest.requireActual<typeof import('react')>('react'); useEffect(() => { mockFocus = f; mockBlur = f(); return mockBlur; }, [f]); },
}));
let mockFont = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 393, height: 852, scale: 3, fontScale: mockFont }) }));

const show = (lang: Lang = 'kk') => render(<ThemeProvider><LangProvider initial={lang}><Banners k={1} /></LangProvider></ThemeProvider>);
const keys = () => screen.getAllByTestId(/^banner-/).map((x) => x.props.testID);

beforeEach(() => { mockFont = 1; allOff(); jest.mocked(router.push).mockClear(); });

it('екі слайд: бірінші — Болат (батырмасыз), екінші — қалай жұмыс істейді; карта жоқ', async () => {
  await show();
  expect(keys()).toEqual(['banner-save', 'banner-how']);
  expect(StyleSheet.flatten(screen.getByTestId('banner-save').props.style)).toMatchObject({ width: 320, height: 120, backgroundColor: '#FFFFFF' });
  expect(screen.getByTestId('banner-save').props.accessibilityLabel).toBe('Бірден алсаңыз, арзанырақ. Қолданбаған пакетті 14 күн ішінде қайтара аласыз');
  expect(screen.queryByText(/Ұсыныстарды көру/)).toBeNull();
  expect(screen.getByTestId('banner-how').props.accessibilityLabel).toBe('Қалай жұмыс істейді? Пакет аласыз. Сканерлейсіз. Қалғаны сізде');
  expect(screen.queryByText(/%/)).toBeNull(); // қолмен жазылған пайыз жоқ
});

it('Болат жарық режимде ақ, түнгі режимде қара; жазуы да соған сай ауысады', async () => {
  const look = () => ({
    bg: StyleSheet.flatten(screen.getByTestId('banner-save').props.style).backgroundColor,
    title: StyleSheet.flatten(screen.getAllByText('Бірден алсаңыз, арзанырақ')[0].props.style).color,
  });
  const day = await show();
  expect(look()).toEqual({ bg: '#FFFFFF', title: '#111111' });
  await day.unmount();
  await render(<ThemeProvider><LangProvider initial="kk"><DarkScope><Banners k={1} /></DarkScope></LangProvider></ThemeProvider>);
  expect(look()).toEqual({ bg: '#000000', title: '#F4F4F5' });
});

it('карточканың бұрышы жоғарыдағы санат ұяшықтарымен дәл бірдей, кіші телефонда да', async () => {
  for (const k of [1, 0.92]) {
    const r = await render(<ThemeProvider><LangProvider initial="kk"><CategoryShelf k={k} counts={{ food: 1, coffee: 1, hair: 1 }} onPick={jest.fn()} /><Banners k={k} /></LangProvider></ThemeProvider>);
    const shape = (id: string) => { const x = StyleSheet.flatten(screen.getByTestId(id).props.style); return [x.borderRadius, x.borderCurve]; };
    for (const id of ['cat-tile-coffee', 'cat-tile-hair', 'cat-tile-food', 'banner-save', 'banner-how']) expect(shape(id)).toEqual([18 * k, 'continuous']);
    // Ішкі түссіз әйнек карточкасы сыртқы карточкамен концентрлі (18 − 7 = 11 × k)
    const glass = StyleSheet.flatten(screen.getAllByTestId('save-glass')[0].props.style);
    expect([glass.borderRadius, glass.borderCurve]).toEqual([11 * k, 'continuous']);
    expect(screen.getAllByTestId('save-ornament').length).toBeGreaterThan(0);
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

it('жүйелік қаріп үлкен болса, слайд биіктейді және ішкі әйнек кеңейеді — мәтіндер кесілмейді', async () => {
  const normal = await show();
  expect(StyleSheet.flatten(screen.getAllByTestId('save-glass')[0].props.style)).toMatchObject({ left: 7, top: 7, bottom: 7, right: 38 });
  await normal.unmount();

  mockFont = 1.4; await show();
  for (const k of keys()) expect(StyleSheet.flatten(screen.getByTestId(k).props.style).height).toBe(148);
  expect(StyleSheet.flatten(screen.getAllByTestId('save-glass')[0].props.style)).toMatchObject({ left: 7, top: 7, bottom: 7, right: 10 });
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

describe('өзі ауысуы: 8 секунд сайын', () => {
  let to: jest.SpyInstance;
  beforeEach(() => { jest.useFakeTimers({ doNotFake: ['requestAnimationFrame', 'cancelAnimationFrame'] }); to = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => undefined); });
  afterEach(() => { to.mockRestore(); jest.useRealTimers(); });
  const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });

  it('екінші карточкаға, сосын көшірмесі арқылы басына білінбей оралады', async () => {
    await show();
    await wait(7900); expect(to).not.toHaveBeenCalled();
    await wait(200); expect(to).toHaveBeenLastCalledWith({ offset: 332, animated: true });
    await wait(8000); expect(to).toHaveBeenLastCalledWith({ offset: 664, animated: true });
    await wait(500); expect(to).toHaveBeenLastCalledWith({ offset: 0, animated: false });
  });

  it('саусақпен сырғытып жатқанда ауыспайды; жібергеннен кейін 8 секунд қайта саналады', async () => {
    await show();
    await wait(7000); await fireEvent(screen.getByTestId('banners'), 'scrollBeginDrag');
    await wait(20_000); expect(to).not.toHaveBeenCalled();
    await fireEvent(screen.getByTestId('banners'), 'scrollEndDrag', { nativeEvent: { contentOffset: { x: 0, y: 0 }, contentSize: { width: 1000, height: 120 }, layoutMeasurement: { width: 393, height: 120 }, velocity: { x: 0, y: 0 } } });
    await wait(7900); expect(to).not.toHaveBeenCalled();
    await wait(200); expect(to).toHaveBeenCalledTimes(1);
  }, 15_000);

  it('басқа бетке өткенде тоқтайды, Басты бетке қайтқанда жалғасады', async () => {
    await show();
    await act(async () => { mockBlur?.(); });
    await wait(60_000); expect(to).not.toHaveBeenCalled();
    await act(async () => { mockFocus?.(); });
    await wait(8100); expect(to).toHaveBeenCalledTimes(1);
  });
});
