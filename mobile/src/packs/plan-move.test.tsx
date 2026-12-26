// Жоспарды ауыстыру (Патша, 2026-12-25): соңғы бірлікпен жасалған жоспар да ауысады — қосымша ескісін бөлек жаппайды, серверге moveFrom жібереді.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PlanPage from '@/app/plan/[pack]';
import Ticket from '@/app/ticket/[id]';
import { LangProvider } from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';

jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));

const mockIso = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const mockPack = { id: 'p1', offerSlug: 'toy', unitsTotal: 4, unitsLeft: 0, pricePaid: 6000, validUntil: mockIso(20), status: 'used', source: 'purchase', createdAt: mockIso(-10), freeExtendUsed: false, extendLeft: 30, autoRenew: false, receipt: null, rated: null, usedAt: null, bonusScope: 'none', burned: 0, rebuyClosed: false };
const mockOld = { id: 'o1', no: 1001, type: 'plan', packId: 'p1', branchId: 'b1', scheduledAt: mockIso(3), code: '4821', courier: false, status: 'sent', choice: { sauce: 'Ащы' }, createdAt: mockIso(-1), title: 'Тауық донері · 4 дана', offerSlug: 'toy', venue: 'Dämdi Doner', venueSlug: 'damdi', kind: 'food', address: 'Ерубаев, 50' };
const mockGet = (p: string): Promise<unknown> => Promise.resolve(
  p.includes('/branches') ? { branches: [{ id: 'b1', address: 'Ерубаев, 50', lat: null, lng: null, phone: null, open: true, kind: 'open', until: null, today: null, hours: { days: Array.from({ length: 7 }, () => ({ on: true, open: '09:00', close: '22:00' })) } }] }
  : p.startsWith('/v1/packs') ? { packs: [mockPack] } : p.startsWith('/v1/orders') ? { orders: [mockOld] }
  : p.startsWith('/v1/catalog') ? { venues: [{ slug: 'damdi', name: 'Dämdi Doner', kind: 'food', city: 'Қарағанды', rating: 4.8, reviewsCount: 10, acceptsPreorder: true, about: null, trust: null, branches: [] }],
    offers: [{ slug: 'toy', venueSlug: 'damdi', title: 'Тауық донері · 4 дана', titleRu: null, titleEn: null, category: null, kind: 'food', unitName: 'донер', units: 4, price: 6000, regularUnitPrice: 2000, validDays: 30, sizes: [{ units: 4, price: 6000 }],
      details: { choices: [{ key: 'sauce', label: 'Соус', labelRu: 'Соус', items: ['Сырлы', 'Ащы'], itemsRu: ['Сырный', 'Острый'] }] }, rules: {}, limit: null, photos: [], promoted: false, status: 'active', stats: { sold: 3, active: 1 }, saleUntil: null, createdAt: mockIso(-40) }] } : {});
const mockPost = jest.fn((..._a: unknown[]): Promise<unknown> => Promise.resolve({ order: { ...mockOld, id: 'o2' }, left: 0, receipt: null }));
let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), back: jest.fn(), replace: (...a: unknown[]) => mockReplace(...a), canGoBack: () => true },
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }), usePathname: () => '/', useNavigation: () => ({ addListener: () => () => undefined }), useFocusEffect: jest.fn(), useIsFocused: () => true, useLocalSearchParams: () => mockParams,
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
afterEach(() => { qcs.splice(0).forEach((q) => q.clear()); mockPost.mockClear(); mockPush.mockClear(); });

it('билет → «Ауыстыру»: бұрынғы таңдау (соус) бірге өтеді', async () => {
  await open(<Ticket />, { id: 'o1' });
  await fireEvent.press(screen.getByTestId('plan-move'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/plan/[pack]', params: { pack: 'p1', branch: 'b1', move: 'o1', choice: '{"sauce":"Ащы"}' } });
});

it('бірлігі таусылған пакетте де ауыстырады: бір сұрау, moveFrom бар, бөлек бас тарту жоқ', async () => {
  await open(<PlanPage />, { pack: 'p1', branch: 'b1', move: 'o1', choice: '{"sauce":"Ащы"}' });
  await fireEvent.press(screen.getByTestId('plan-submit')); await wait();
  expect(mockPost).toHaveBeenCalledTimes(1);
  expect(mockPost.mock.calls[0][0]).toBe('/v1/orders');
  expect(mockPost.mock.calls[0][1]).toMatchObject({ packId: 'p1', type: 'plan', branchId: 'b1', moveFrom: 'o1', choice: { sauce: 'Ащы' } });
  expect(mockReplace).toHaveBeenCalledWith({ pathname: '/ticket/[id]', params: { id: 'o2', fresh: '1' } });
});
