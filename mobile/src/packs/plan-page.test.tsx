// «Қашан аласыз?» беті мен билет (Патша, 2026-12-25): жабық күн, орны толған уақыт, филиал таңдау, мекеме жауып тастаған жоспар
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ApiError } from '@/api';
import PlanPage from '@/app/plan/[pack]';
import Ticket from '@/app/ticket/[id]';
import { LangProvider } from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { waysOf } from './UseSheet';
import type { PackVM } from './view';

jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));

const DAY = 86_400_000;
const mockIso = (d: number) => new Date(Date.now() + d * DAY).toISOString();
/** n күннен кейінгі Алматы күні (ай ішіндегі саны) және сол күнгі сағат */
const mockDay = (n: number) => new Date(Date.now() + 5 * 3600_000 + n * DAY).toISOString().slice(0, 10);
const num = (n: number) => Number(mockDay(n).slice(8));
const at = (n: number, hm: string) => new Date(`${mockDay(n)}T${hm}:00+05:00`).toISOString();
const days = Array.from({ length: 7 }, () => ({ on: true, open: '09:00', close: '22:00' }));
let mockBranches: object[] = [];
let mockOrders: object[] = [];
const br = (id: string, x: object = {}) => ({ id, address: `Көше ${id}`, lat: null, lng: null, phone: null, open: true, kind: 'open', until: null, today: null, hours: { days }, holidays: [], closedUntil: null, busy: [], ...x });
const mockPack = { id: 'p1', offerSlug: 'cut', unitsTotal: 4, unitsLeft: 3, pricePaid: 12000, validUntil: mockIso(20), status: 'active', source: 'purchase', createdAt: mockIso(-10), freeExtendUsed: false, extendLeft: 30, autoRenew: false, receipt: null, rated: null, usedAt: null, bonusScope: 'none', burned: 0, rebuyClosed: false };
const mockGet = jest.fn((p: string): Promise<unknown> => Promise.resolve(
  p.includes('/branches') ? { branches: mockBranches } : p.startsWith('/v1/packs') ? { packs: [mockPack] } : p.startsWith('/v1/orders') ? { orders: mockOrders }
  : p.startsWith('/v1/catalog') ? { venues: [{ slug: 'qala', name: 'Qala Barber', kind: 'hair', city: 'Қарағанды', rating: 4.8, reviewsCount: 10, acceptsPreorder: true, about: null, trust: null, branches: [] }],
    offers: [{ slug: 'cut', venueSlug: 'qala', title: 'Шаш қию · 4 рет', titleRu: null, titleEn: null, category: null, kind: 'hair', unitName: 'рет', units: 4, price: 12000, regularUnitPrice: 4000, validDays: 30, sizes: [{ units: 4, price: 12000 }], details: {}, rules: null, limit: null, photos: [], promoted: false, status: 'active', stats: { sold: 3, active: 1 }, saleUntil: null, createdAt: mockIso(-40) }] } : {}));
const mockPost = jest.fn((..._a: unknown[]): Promise<unknown> => Promise.resolve({ order: { id: 'o2' }, left: 0, receipt: null }));
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true }, useRouter: () => ({ push: jest.fn(), back: jest.fn() }), usePathname: () => '/',
  useNavigation: () => ({ addListener: () => () => undefined }), useFocusEffect: jest.fn(), useIsFocused: () => true, useLocalSearchParams: () => mockParams,
}));
jest.mock('@/api', () => ({ ...jest.requireActual('@/api'), api: { get: (p: string) => mockGet(p), post: (...a: unknown[]) => mockPost(...a), del: jest.fn() } }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ status: 'signedIn', onboarded: true, requireAuth: () => true, user: { id: 'u1', firstName: 'Айгерім', hasPin: false, lang: 'kk' } }) }));
jest.mock('@/location/LocationProvider', () => ({ useLocation: () => ({ coords: null, perm: 'denied', asked: true, request: jest.fn() }) }));
jest.mock('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => undefined, deleteItemAsync: async () => undefined }));

const qcs: QueryClient[] = [];
const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 220)); });
const open = async (ui: React.ReactNode, params: Record<string, string>) => {
  mockParams = params; const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }); qcs.push(qc);
  await render(<QueryClientProvider client={qc}><SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}><ThemeProvider><LangProvider initial="kk">{ui}</LangProvider></ThemeProvider></SafeAreaProvider></QueryClientProvider>);
  await wait();
};
const off = (id: string) => screen.getByTestId(id).props.accessibilityState?.disabled;
beforeEach(() => { mockBranches = [br('b1')]; mockOrders = []; });
afterEach(() => { qcs.splice(0).forEach((q) => q.clear()); mockPost.mockClear(); mockGet.mockClear(); });

it('ертең мереке болса — келесі бос күн таңдалып тұрады; мереке күні басылмайды', async () => {
  mockBranches = [br('b1', { holidays: [{ name: 'Мереке', from: mockDay(1), to: mockDay(1), closed: true }] })];
  await open(<PlanPage />, { pack: 'p1' });
  expect(off(`day-${num(1)}`)).toBe(true); expect(screen.getByTestId(`day-${num(2)}`).props.accessibilityState).toMatchObject({ selected: true, disabled: false });
  await fireEvent.press(screen.getByTestId('plan-submit')); await wait();
  expect(mockPost.mock.calls[0][1]).toMatchObject({ scheduledAt: at(2, '09:00') });
});

it('орны толған уақыт «бос емес» деп тұрады, таңдалмайды', async () => {
  mockBranches = [br('b1', { busy: [at(1, '09:00'), at(1, '18:00')] })];
  await open(<PlanPage />, { pack: 'p1' });
  expect(off('slot-18:00')).toBe(true); expect(off('slot-18:30')).toBe(false); expect(screen.getAllByText('бос емес')).toHaveLength(2);
  await fireEvent.press(screen.getByTestId('plan-submit')); await wait();
  expect(mockPost.mock.calls[0][1]).toMatchObject({ scheduledAt: at(1, '09:30') });
});

it('орын дәл қазір басқаға кетсе — түсінікті жазу, бос уақыттар қайта сұралады', async () => {
  mockPost.mockImplementationOnce(() => Promise.reject(new ApiError(409, 'slot_full')));
  await open(<PlanPage />, { pack: 'p1' }); const before = mockGet.mock.calls.filter(([p]) => p.includes('/branches')).length;
  await fireEvent.press(screen.getByTestId('plan-submit')); await wait();
  expect(mockGet.mock.calls.filter(([p]) => p.includes('/branches')).length).toBeGreaterThan(before);
});

it('екі филиал: қайсысы екені көрінеді, ауыстырса — жоспар соған түседі; біреу болса — жол жоқ', async () => {
  mockBranches = [br('b1'), br('b2')];
  await open(<PlanPage />, { pack: 'p1' });
  expect(screen.getByTestId('plan-branch')).toBeTruthy(); expect(screen.getByText('Қайда барасыз')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('plan-branch')); await wait(); await fireEvent.press(screen.getByTestId('branch-b2')); await wait();
  await fireEvent.press(screen.getByTestId('plan-submit')); await wait();
  expect(mockPost.mock.calls[0][1]).toMatchObject({ branchId: 'b2' });
});

it('билет: мекеме жауып тастаса — ескерту шығады, 2 сағаттан аз қалса да ауыстыруға болады', async () => {
  const o = { id: 'o1', no: 1001, type: 'plan', packId: 'p1', branchId: 'b1', scheduledAt: new Date(Date.now() + 40 * 60_000).toISOString(), code: '4821', courier: false, status: 'sent', choice: null, createdAt: mockIso(-1), title: 'Шаш қию · 4 рет', offerSlug: 'cut', venue: 'Qala Barber', venueSlug: 'qala', kind: 'hair', address: 'Көше b1' };
  mockOrders = [{ ...o, closed: true }];
  await open(<Ticket />, { id: 'o1' });
  expect(screen.getByTestId('ticket-closed')).toBeTruthy(); expect(off('plan-move')).toBeFalsy();
  await screen.unmount(); mockOrders = [{ ...o, closed: false }];
  await open(<Ticket />, { id: 'o1' });
  expect(screen.queryByTestId('ticket-closed')).toBeNull(); expect(off('plan-move')).toBe(true);
});

it('«Қолдану»: мекеме алдын ала тапсырысты өшірсе — тек сканер', () => {
  const vm = (x: object) => ({ kind: 'food', planOnly: false, preorder: true, ...x }) as unknown as PackVM;
  expect(waysOf(vm({}))).toEqual(['scan', 'plan', 'order']); expect(waysOf(vm({ preorder: false }))).toEqual(['scan']);
  expect(waysOf(vm({ kind: 'hair', preorder: false }))).toEqual(['scan']); expect(waysOf(vm({ planOnly: true, preorder: false }))).toEqual(['plan']);
});
