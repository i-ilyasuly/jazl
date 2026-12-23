// Duet 2 · 10 v2-c «Дайын!» (Figma 900:4990) және 28 v3-l бағалау (Figma 916:5975)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { RateBody, ScanDone, usedDates } from './ScanDone';
import type { PackVM } from './view';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() } }));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(() => Promise.resolve()), deactivateKeepAwake: jest.fn() }));
jest.mock('@/catalog/api', () => ({ useCatalog: () => ({ data: { offers: [{ slug: 'toy', regularUnitPrice: 2000 }], venues: [] } }) }));
const mockRate = jest.fn((..._a: unknown[]) => Promise.resolve({}));
jest.mock('./api', () => ({
  ...jest.requireActual('./api'),
  usePackEvents: () => ({ data: [{ units: -1, at: '2026-12-10T09:00:00Z' }] }),
  ratePack: (...a: unknown[]) => mockRate(...a),
}));

const vm = {
  pack: { id: 'p1', offerSlug: 'toy', unitsTotal: 4, unitsLeft: 2, pricePaid: 5600, validUntil: '2027-01-17T00:00:00Z', status: 'active', source: 'buy', createdAt: '2026-12-01T00:00:00Z' },
  name: 'Тойымды', product: 'Донер', venueName: 'Dämdi Doner', venueSlug: 'damdi', kind: 'food', photo: null,
  unitWord: () => 'донер', unitPrice: 1400, price: 5600, planOnly: false, offerActive: true,
} as unknown as PackVM;

const wrap = (ui: ReactElement, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider>
    </SafeAreaProvider>
  </QueryClientProvider>,
);

describe('Duet 2 · «Дайын!» және бағалау', () => {
  it('жұмсалған бірліктердің күндері ескісінен, белгісізі бос', () => {
    expect(usedDates([{ units: -1, at: '2026-12-10T09:00:00Z' }, { units: 4, at: '2026-12-01T00:00:00Z' }], 2)).toEqual([null, '2026-12-10T09:00:00Z']);
  });

  it('v2-c: тірі сағат, растау нөмірі, мөрлер, үнемделген ақша', async () => {
    jest.useFakeTimers();
    await wrap(<ScanDone vm={vm} out={{ repeated: false, left: 2, units: 1, receipt: { id: 'r', no: '48213' } }} venue="Dämdi Doner" />);
    expect(screen.getByText('Дайын! 1 донер алынды')).toBeTruthy();
    expect(screen.getByText('Кассирге көрсетіңіз')).toBeTruthy();
    expect(screen.getByText('Растау № 48213 · сағат тірі жүріп тұр')).toBeTruthy();
    expect(screen.getByTestId('scan-stamps')).toBeTruthy();
    expect(screen.getByTestId('scan-saved')).toBeTruthy();
    const before = screen.getByTestId('scan-clock').props.children;
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(screen.getByTestId('scan-clock').props.children).not.toBe(before);
    jest.useRealTimers();
  });

  it('v3-l: жұлдыз → «Жақсы», 3 жұлдызда «Не ұнамады?», жіберуде белгі мен пікір кетеді', async () => {
    const done = jest.fn();
    await wrap(<RateBody vm={vm} venue="Dämdi Doner" at={new Date('2026-12-17T14:05:00')} onClose={jest.fn()} onDone={done} />);
    expect(screen.getByText('Бағаңызды таңдаңыз')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('rate-send'));
    expect(mockRate).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('rate-star-3'));
    expect(screen.getByText('Не ұнамады?')).toBeTruthy();
    expect(screen.getByTestId('rate-tag-Порция аз')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('rate-star-4'));
    expect(screen.getByText('Жақсы')).toBeTruthy();
    expect(screen.getByText('Не ұнады?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('rate-tag-Дәмі'));
    await fireEvent.changeText(screen.getByTestId('rate-text'), '  Тез берді  ');
    await fireEvent.press(screen.getByTestId('rate-send'));
    expect(mockRate).toHaveBeenCalledWith('p1', 4, ['Дәмі'], '  Тез берді  ');
    expect(done).toHaveBeenCalled();
  });

  it('орысша', async () => {
    await wrap(<RateBody vm={vm} venue="Dämdi Doner" at={new Date('2026-12-17T14:05:00')} onClose={jest.fn()} onDone={jest.fn()} />, 'ru');
    expect(screen.getByText('Как всё прошло?')).toBeTruthy();
    expect(screen.getByText('Выберите оценку')).toBeTruthy();
    expect(screen.getByText('Позже')).toBeTruthy();
  });
});

describe('Ағылшынша экранда кириллица қалмайды (42-құжат)', () => {
  // Деректің өзі (мекеме/пакет атауы — мекеме береді): ағылшыншасы жоқ болса өзгеріссіз
  const allow = ['Тойымды', 'донер']; // тест деректері: нақты қосымшада бірлік сөзі тілге қарай (packs/view.ts)
  it.each([
    ['RateBody-0', () => <RateBody vm={vm} venue="Dämdi Doner" at={new Date('2026-12-17T14:05:00')} onClose={jest.fn()} onDone={jest.fn()} />],
    ['ScanDone-1', () => <ScanDone vm={vm} out={{ repeated: false, left: 2, units: 1, receipt: { id: 'r', no: '48213' } }} venue="Dämdi Doner" />],
  ])('%s', async (_n, ui) => {
    await wrap(ui(), 'en');
    await screen.findAllByText(/./);
    expect(cyrillicLeft(screen.toJSON(), allow)).toEqual([]);
  });
});
