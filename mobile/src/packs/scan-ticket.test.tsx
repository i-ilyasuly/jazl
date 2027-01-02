// «Дайын!» — «Билет» беті (Патша бекіткен, 2026-12-28): тірі сағат, растау нөмірі, жарамды уақыттың сөнетін сызығы, гүл мөрлер
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';

import { LangProvider, type Lang } from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { TILE_R } from '@/theme/tokens';
import type { RedeemOut } from './api';
import { Flower } from '@/ui/motion/Flower';
import { ScanDone } from './ScanDone';
import type { PackVM } from './view';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() } }));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(() => Promise.resolve()), deactivateKeepAwake: jest.fn() }));
jest.mock('@/catalog/api', () => ({ useCatalog: () => ({ data: { offers: [{ slug: 'toy', regularUnitPrice: 2000 }], venues: [] } }) }));
let mockEvents: { units: number; at: string }[] = [];
jest.mock('./api', () => ({ ...jest.requireActual('./api'), usePackEvents: () => ({ data: mockEvents }) }));

// 2026-12-28 14:41:00, Алматы (UTC+5)
const AT = Date.parse('2026-12-28T09:41:00Z');
const iso = (ms: number) => new Date(ms).toISOString();
const vm = (total: number, left: number, over: Partial<PackVM> = {}) => ({
  pack: { id: 'p1', offerSlug: 'toy', unitsTotal: total, unitsLeft: left, pricePaid: 5600, validUntil: '2027-01-17T00:00:00Z', status: 'active', source: 'buy', createdAt: '2026-12-01T00:00:00Z' },
  name: 'Түскі донер', product: 'Донер', venueName: 'Köshe Doner', venueSlug: 'koshe', kind: 'food', photo: null,
  unitWord: () => 'донер', unitPrice: 1400, price: 5600, planOnly: false, offerActive: true, ...over,
}) as unknown as PackVM;
const out = (left: number, units = 1, over: Partial<RedeemOut> = {}): RedeemOut => ({
  repeated: false, left, units, at: iso(AT), address: 'Мұқанов көшесі, 22',
  confirm: { at: iso(AT), until: iso(AT + 5 * 60_000), venue: 'Köshe Doner', address: 'Мұқанов көшесі, 22' }, receipt: { id: 'r', no: 'MD-20419' }, ...over,
}) as RedeemOut;
const show = (v: PackVM, o: RedeemOut, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <ThemeProvider><LangProvider initial={lang}><ScanDone vm={v} out={o} venue="Köshe Doner" /></LangProvider></ThemeProvider>
    </SafeAreaProvider>
  </QueryClientProvider>,
);
const go = async (ms: number) => { jest.setSystemTime(AT + ms); await act(async () => { jest.advanceTimersByTime(1000); }); };
const lit = () => screen.getByTestId('scan-perforation').props.accessibilityValue.now as number;

beforeEach(() => { mockEvents = []; jest.useFakeTimers(); jest.setSystemTime(AT + 11_000); });
afterEach(() => jest.useRealTimers());

it('кассирге керегі: сағат секундпен жүреді, растау нөмірі, уақыты, мекенжайы', async () => {
  await show(vm(5, 3), out(3));
  expect(screen.getByText('Дайын! 1 донер алынды')).toBeTruthy();
  expect(screen.getByText('Түскі донер · Köshe Doner')).toBeTruthy();
  expect(screen.getByText('Кассирге көрсетіңіз')).toBeTruthy();
  expect(screen.getByTestId('scan-clock')).toHaveTextContent('14:41:11');
  expect(screen.getByTestId('scan-no')).toHaveTextContent('MD-20419');
  expect(screen.getByTestId('scan-used')).toHaveTextContent('14:41:00');
  expect(screen.getByTestId('scan-address')).toHaveTextContent('Мұқанов көшесі, 22');
  expect(screen.getByTestId('scan-timer')).toHaveTextContent('Жарамды: 04:49');
  expect(screen.getByTestId('scan-live').props.accessibilityLabel).toBe('Сағат тірі жүріп тұр');
  expect(StyleSheet.flatten(screen.getByTestId('scan-proof').props.style)).toMatchObject({ borderRadius: TILE_R, borderCurve: 'continuous' });
  await go(12_000);
  expect(screen.getByTestId('scan-clock')).toHaveTextContent(/^14:41:1[23]$/);
});

it('үзік сызық уақытпен бірге сөнеді; 5 минут өткенде растау жарамсыз, сағат тоқтайды', async () => {
  await show(vm(5, 3), out(3));
  const start = lit();
  await go(150_000);
  expect(lit()).toBeLessThan(start);
  expect(lit()).toBeGreaterThan(0);
  await go(300_000);
  expect(lit()).toBe(0);
  expect(screen.getByTestId('scan-expired')).toHaveTextContent('Бұл растау енді жарамсыз');
  expect(screen.getByTestId('scan-timer')).toHaveTextContent('Ескірді');
  expect(screen.queryByTestId('scan-live')).toBeNull();
  const stopped = screen.getByTestId('scan-clock').props.children[0];
  await go(400_000);
  expect(screen.getByTestId('scan-clock').props.children[0]).toBe(stopped);
});

it('уақыты біткенде «Гүл» белгісі де сұрланады, жасыл ✓ қалмайды', async () => {
  const disc = () => StyleSheet.flatten(screen.getByTestId('flower-scene-accepted', { includeHiddenElements: true }).props.style).backgroundColor;
  await show(vm(5, 3), out(3));
  const live = disc();
  await go(301_000);
  expect(disc()).not.toBe(live);
});

it('«Гүл» ThemeProvider-сіз де салынады: ашылу экраны тақырып жүктелмей тұрып көрсетеді', async () => {
  await render(<Flower scene="daily" size={80} />);
  expect(screen.getByTestId('flower-scene-daily', { includeHiddenElements: true })).toBeTruthy();
});

it('мөрлер ескісінен: оқиғалар әлі жаңармаса да бүгінгісі соңында тұрады', async () => {
  mockEvents = [{ units: -1, at: '2026-12-23T07:00:00Z' }, { units: 5, at: '2026-12-20T07:00:00Z' }];
  await show(vm(5, 3), out(3));
  const row = within(screen.getByTestId('scan-stamps'));
  expect(row.getAllByText(/^(23\.12|бүгін)$/).map((x) => x.props.children)).toEqual(['23.12', 'бүгін']);
  expect(screen.getAllByTestId('scan-stamp', { includeHiddenElements: true })).toHaveLength(1);
  expect(screen.getAllByTestId('scan-stamp-new', { includeHiddenElements: true })).toHaveLength(1);
});

it('оқиға тізімінде қазіргі алу бар болса, ол екі рет саналмайды; күні белгісіз ескісіне «бүгін» жазылмайды', async () => {
  mockEvents = [{ units: -2, at: iso(AT) }];
  await show(vm(5, 2), out(2, 2));
  expect(within(screen.getByTestId('scan-stamps')).getAllByText('бүгін')).toHaveLength(2);
  expect(screen.getAllByTestId('scan-stamp', { includeHiddenElements: true })).toHaveLength(1);
});

it('AUD-022: жойылған/қайтарылған қолдану мөр күнін бұзбайды', async () => {
  (mockEvents as unknown[]) = [
    { type: 'redeem', units: -1, at: '2026-12-21T07:00:00Z', redemptionId: 'r1' },
    { type: 'cancel', units: 1, at: '2026-12-21T07:05:00Z', redemptionId: 'r1' },
    { type: 'redeem', units: -1, at: '2026-12-24T07:00:00Z', redemptionId: 'r2' },
  ];
  await show(vm(5, 3), out(3));
  const row = within(screen.getByTestId('scan-stamps'));
  expect(row.queryByText('21.12')).toBeNull();
  expect(row.getAllByText(/^(24\.12|бүгін)$/).map((x) => x.props.children)).toEqual(['24.12', 'бүгін']);
});

it('6-дан көп бірлікте мөр орнына «6 / 10» мен жолақ', async () => {
  await show(vm(10, 6), out(6, 2));
  expect(screen.queryByTestId('scan-stamps')).toBeNull();
  const box = within(screen.getByTestId('scan-units'));
  expect(box.getByText('6')).toBeTruthy();
  expect(box.getByText('/ 10')).toBeTruthy();
});

it('жеңілдік болмаса үнем жазылмайды, чек болмаса нөмір жолы шықпайды', async () => {
  await show(vm(5, 3, { unitPrice: 2000 }), out(3, 1, { receipt: undefined }));
  expect(screen.queryByTestId('scan-saved')).toBeNull();
  expect(screen.queryByTestId('scan-no')).toBeNull();
});

it.each([
  ['ru', 'Покажите кассиру', 'Номер подтверждения', 'Использовано', 'Действует: 04:49'],
  ['en', 'Show this to the cashier', 'Confirmation number', 'Used at', /04:49/],
] as const)('%s тілінде', async (lang, a, b, c, d) => {
  await show(vm(5, 3), out(3), lang);
  for (const x of [b, c]) expect(screen.getByText(x)).toBeTruthy();
  if (lang === 'ru') expect(screen.getByText(a)).toBeTruthy();
  expect(screen.getByTestId('scan-timer')).toHaveTextContent(d as string);
});
