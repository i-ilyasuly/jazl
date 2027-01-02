// Қосымшаның әр беті үш тілде аралап шығылады (қосқыштар өшірулі): экранда сыйлау, Medeo бонусы, мерзім ұзарту, бөліп төлеу туралы бірде-бір сөз
// болмауы тиіс (ұсыныстың дерегінде бөліп төлеу айлары болса да: телефонда ескі каталог сақталып қалуы мүмкін). Төменгі парақтар да ашық тұрғандай салынады, сондықтан жабық парақтағы мәтін де тексеріледі.
// Рұқсат етілгені (ALLOW): автожаңартудың орысшасы, бұрынғы төлемнің бонус белгісі, шағым мен қолдау ұзартқан күннің тарихы.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Home from '@/app/(tabs)/index';
import Favorites from '@/app/(tabs)/favorites';
import Packs from '@/app/(tabs)/packs';
import Profile from '@/app/(tabs)/profile';
import Bonus from '@/app/bonus';
import Cards from '@/app/cards';
import CategoryPage from '@/app/category/[kind]';
import Gift from '@/app/gift';
import GiftOpen from '@/app/gift-open/[code]';
import GiftSent from '@/app/gift-sent';
import Gifts from '@/app/gifts';
import Help from '@/app/help';
import How from '@/app/how';
import Notifications from '@/app/notifications';
import NotifySettings from '@/app/notify-settings';
import OfferScreen from '@/app/offer/[slug]';
import OrderPage from '@/app/order/[pack]';
import PackScreen from '@/app/pack/[id]';
import PlanPage from '@/app/plan/[pack]';
import ProfileEdit from '@/app/profile-edit';
import Purchases from '@/app/purchases';
import Rebuy from '@/app/rebuy/[pack]';
import RebuyDone from '@/app/rebuy-done';
import Receipt from '@/app/receipt/[no]';
import Savings from '@/app/savings';
import SearchPage from '@/app/search';
import Security from '@/app/security';
import Terms from '@/app/terms';
import VenuePage from '@/app/venue/[slug]';
import { LangProvider, type Lang } from '@/i18n';
import { screenTexts } from '@/i18n/cyrillic.testutil';
import { allOff, allOn } from '@/lib/features.testutil';
import { ThemeProvider } from '@/theme/ThemeProvider';

const WORDS = /сыйл|подар|gift|бонус|bonus|ұзарт|продл|exten|бөліп|үстемесіз|рассроч|частями|переплат|installment|markup|0·0·/i;
const ALLOW = [/Автопродлени/i, /^Вы никогда не платите полную цену: .* продлится сам /, /^−\d[\d ,]* ₸ (бонус|бонусы|bonus)$/, /^(Мерзімі 7 күнге ұзартылды|Срок продлён на 7 дней|Extended by 7 days)$/];

const mockDay = 86_400_000;
const mockIso = (d: number) => new Date(Date.now() + d * mockDay).toISOString();
const mockHours = { days: Array.from({ length: 7 }, () => ({ on: true, open: '00:00', close: '23:59' })) };
const mockOffer = (slug: string, title: string, extra: object = {}) => ({ slug, venueSlug: 'damdi', title: `${title} · 4 дана`, titleRu: null, titleEn: null, category: null, kind: 'food', unitName: 'донер', units: 4, price: 6000,
  regularUnitPrice: 2000, validDays: 30, sizes: [{ units: 4, price: 6000 }, { units: 8, price: 11000 }], details: { portion: { unit: 'g', value: 300 }, bonus: 'Әр донерге тегін шай', bonusRu: 'Чай к каждому донеру', bonusEn: 'Free tea with every doner' },
  rules: { installment: [3, 6, 12] }, limit: null, photos: [], promoted: false, status: 'active', stats: { sold: 3, active: 1 }, saleUntil: null, createdAt: mockIso(-40), ...extra });
const mockPack = (id: string, x: object) => ({ id, offerSlug: 'toy', unitsTotal: 4, unitsLeft: 3, pricePaid: 6000, validUntil: mockIso(20), status: 'active', source: 'purchase', createdAt: mockIso(-10), freeExtendUsed: false, extendLeft: 30,
  autoRenew: false, receipt: { id: 'r1', no: 'MD-1' }, rated: null, usedAt: null, bonusScope: 'none', burned: 0, rebuyClosed: false, ...x });
const mockPacks = [
  mockPack('active', { unitsLeft: 4 }), mockPack('soon', { validUntil: mockIso(1.5), usedAt: mockIso(-1) }), mockPack('soonClosed', { offerSlug: 'closed', validUntil: mockIso(1.5), rebuyClosed: true }),
  mockPack('over', { offerSlug: 'latte', validUntil: mockIso(-1), unitsLeft: 1 }), mockPack('overClosed', { offerSlug: 'closed', validUntil: mockIso(-1), unitsLeft: 1, rebuyClosed: true }),
  mockPack('burned', { offerSlug: 'latte', validUntil: mockIso(-5), status: 'expired', unitsLeft: 0, burned: 2 }), mockPack('oldTerms', { offerSlug: 'latte', validUntil: mockIso(-5), status: 'expired', unitsLeft: 0, bonusScope: 'venue' }),
  mockPack('used', { offerSlug: 'latte', status: 'used', unitsLeft: 0, usedAt: mockIso(-2) }),
];
const mockAnswers: [RegExp, unknown][] = [
  [/^\/v1\/catalog\/reviews/, { count: 1, avg: 5, dist: [0, 0, 0, 0, 1], reviews: [] }],
  [/^\/v1\/catalog/, { venues: [{ slug: 'damdi', name: 'Dämdi Doner', kind: 'food', city: 'Қарағанды', rating: 4.8, reviewsCount: 10, acceptsPreorder: true, about: null, trust: null,
    branches: [{ id: 'b1', address: 'Ерубаев, 50', lat: 49.8, lng: 73.1, phone: '+77010000000', hours: mockHours, allowsCourier: true }] }], offers: [mockOffer('toy', 'Тауық донері'), mockOffer('latte', 'Ет донері'), mockOffer('closed', 'Ірімшік донері')] }],
  [/^\/v1\/packs\/.*\/events/, { events: ['purchase', 'use', 'extend', 'carry_in', 'gift_accepted'].map((type, i) => ({ id: `e${i}`, type, units: type === 'use' ? -1 : 1, at: mockIso(-i), price: null, days: type === 'extend' ? 7 : null, orderNo: null, scheduledAt: null, via: null })) }],
  [/^\/v1\/packs\/.*\/branches/, { branches: [{ id: 'b1', address: 'Ерубаев, 50', lat: null, lng: null, phone: null, open: true, kind: 'food', until: '22:00', today: '10:00–22:00', hours: mockHours }] }],
  [/^\/v1\/packs/, { packs: mockPacks }],
  [/^\/v1\/orders/, { orders: [] }], [/^\/v1\/me\/history/, { items: [{ id: 'h1', type: 'qr', at: mockIso(-1), units: 1, title: 'Тауық донері · 4 дана', venue: 'Dämdi Doner', kind: 'food', address: '', saved: 500, cancelled: false, receiptNo: 'MD-1' }] }],
  [/^\/v1\/me\/inbox/, { unread: 1, next: null, items: [{ id: 'i1', text: '⏰ «Тойымды» пакетінің мерзімі ертең бітеді. 3 донер қалды.', start: 'pk_soon', url: null, read: false, createdAt: mockIso(0) }] }],
  [/^\/v1\/me\/purchases/, { next: null, items: [{ id: 'b1', at: mockIso(-10), amount: 5600, bonus: 400, total: 6000, method: 'card', label: 'Visa •• 4417', auto: false, status: 'paid', refunded: 0, count: 1, title: 'Тауық донері · 4 дана', units: 4, unitName: 'донер', venue: 'Dämdi Doner', kind: 'food', photo: null, packId: 'x' }] }],
  [/^\/v1\/me\/savings/, { months: [], current: { month: '2026-12', total: 3000, units: 3, byKind: { food: 3000, coffee: 0, hair: 0 }, activePacks: 1, avgPerUnit: 500, deltaPrev: null }, byOffer: [], allTime: 3000, lattePrice: null }],
  [/^\/v1\/me\/identities/, { identities: [] }], [/^\/v1\/me\/sessions/, { sessions: [] }],
  [/^\/v1\/favorites/, { count: { offers: 1, venues: 0 }, items: [{ slug: 'toy', title: 'Тауық донері · 4 дана', status: 'active', price: 6000, units: 4, unitName: 'донер', discountPct: 25, photo: null, venue: { name: 'Dämdi Doner', slug: 'damdi', kind: 'food' }, addedAt: mockIso(-1) }] }],
  [/^\/v1\/follows/, { items: [] }], [/^\/v1\/cards/, { cards: [{ id: 'c1', brand: 'Visa', last4: '4417', exp: '08/28' }] }], [/^\/v1\/waits/, { slugs: [] }],
  [/^\/v1\/payments\/config/, { live: false, hosted: [{ id: 'halyk', test: true, qr: true }] }],
  [/^\/v1\/receipts/, { receipt: { id: 'r1', no: 'MD-1', kind: 'use', total: 6000, title: 'Бірлік пайдаланылды', status: 'Расталды', dateLocal: '28.11.2026, 13:42', left: 3, seller: { name: 'Dämdi Doner', address: 'Ерубаев, 50' }, item: { title: 'Тауық донері · 4 дана', units: 1, unitName: 'донер' }, packInfo: { photo: null, unitsTotal: 4 } } }],
  [/^\/v1\/bonus/, { balance: 1200, usable: 400, nextExpiry: null, items: [] }], [/^\/v1\/gifts\/G1/, { gift: { code: 'G1', status: 'sent', title: 'Тауық донері · 4 дана', titleRu: null, offerSlug: 'toy', venue: 'Dämdi Doner', units: 4, validDays: 30, photo: null, from: 'Ерлан', message: null, expiresAt: mockIso(7), createdAt: mockIso(0), mine: true, openedAt: null, thanked: false, toName: 'Әсем', anonymous: false, toUsername: null, forMe: false } }], [/^\/v1\/gifts/, { gifts: [] }], [/^\/v1\/app\/config/, { updateRequired: false, storeUrls: { ios: null, android: null }, auth: { apple: false, google: false, telegram: true }, support: { telegram: 'https://t.me/Mmedeo_bot?start=support' } }],
];
const mockCalls: string[] = [];
const mockGet = (path: string) => { mockCalls.push(path); const a = mockAnswers.find(([re]) => re.test(path)); return a ? Promise.resolve(a[1]) : Promise.reject(new Error(`тестте жауабы жоқ сұрау: ${path}`)); };

const mockPost = jest.fn((..._a: unknown[]): Promise<unknown> => Promise.resolve({}));
let mockParams: Record<string, string> = {};
const mockRedirect = jest.fn();
const mockNav = { addListener: () => () => undefined };
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), navigate: jest.fn(), replace: jest.fn(), setParams: jest.fn(), canGoBack: () => true },
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }), usePathname: () => '/', useNavigation: () => mockNav, useFocusEffect: jest.fn(), useScrollToTop: jest.fn(), useIsFocused: () => true,
  useLocalSearchParams: () => mockParams, Redirect: ({ href }: { href: unknown }) => { mockRedirect(href); return null; },
}));
jest.mock('@/api', () => ({ ...jest.requireActual('@/api'), api: { get: (p: string) => mockGet(p), post: (...a: unknown[]) => mockPost(...a), del: jest.fn(() => Promise.resolve({})) } }));
jest.mock('@/auth/AuthProvider', () => ({ ...jest.requireActual('@/auth/AuthProvider'), useAuth: () => ({ status: 'signedIn', onboarded: true, requireAuth: () => true, signOut: jest.fn(), forget: jest.fn(), updateMe: jest.fn(() => Promise.resolve()),
  user: { id: 'u1', firstName: 'Айгерім', lastName: null, phone: '77011234512', username: null, city: 'karaganda', telegram: false, hasPin: true, photoUrl: null, lang: 'kk', notify: { expiry: true, offers: true } } }) }));
jest.mock('@/location/LocationProvider', () => ({ useLocation: () => ({ coords: null, perm: 'denied', asked: true, request: jest.fn() }) }));
jest.mock('@/ui/motion/RollNumber', () => {
  const { Text } = jest.requireActual('react-native');
  return { RollNumber: ({ value, testID }: { value: number; testID?: string }) => <Text testID={testID}>{String(value)}</Text> };
});
jest.mock('@/ui/motion/FlowMoney', () => { const { Text } = jest.requireActual('react-native'); return { FlowMoney: ({ value, testID }: { value: number; testID?: string }) => <Text testID={testID}>{String(value)}</Text> }; });
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));
jest.mock('@/lib/push', () => ({ askPush: jest.fn(), syncPush: jest.fn() }));
jest.mock('@/ui/layout/Sheet', () => { // жабық парақтың да мәтіні тексеріледі; ашығының белгісі — sheet-open
  const { View } = jest.requireActual('react-native');
  return { ...jest.requireActual('@/ui/layout/Sheet'), Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => <View testID={open ? 'sheet-open' : 'sheet-closed'}>{children}</View> };
});
jest.mock('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => null, setItemAsync: async () => undefined, deleteItemAsync: async () => undefined }));

let clients: QueryClient[] = [];
const open = async (ui: ReactNode, lang: Lang, params: Record<string, string> = {}) => {
  mockParams = params;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }); clients.push(qc);
  const r = await render(
    <QueryClientProvider client={qc}><SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <GestureHandlerRootView><ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider></GestureHandlerRootView>
    </SafeAreaProvider></QueryClientProvider>,
  );
  await act(async () => { await new Promise((res) => setTimeout(res, 220)); }); // дерек келіп, беттің төменгі бөлігі де салынсын
  return r;
};
const bad = () => screenTexts(screen.toJSON()).filter((x) => WORDS.test(x) && !ALLOW.some((a) => a.test(x)));

/** бет, параметрі, бет шынымен ашылғанын білдіретін белгі */
const PAGES: [string, () => ReactNode, Record<string, string>, string][] = [
  ['Басты бет', () => <Home />, {}, 'banner-save'], ['Таңдаулы', () => <Favorites />, {}, ''], ['Пакеттерім', () => <Packs />, {}, 'pack-active'], ['Профиль', () => <Profile />, {}, 'row-savings'],
  ['Ұсыныс: пакеті жоқ', () => <OfferScreen />, { slug: 'latte' }, 'offer-pay'], ['Ұсыныс: пакеті бар', () => <OfferScreen />, { slug: 'toy' }, 'offer-buy-more'],
  ...['active', 'soon', 'soonClosed', 'over', 'overClosed', 'burned', 'oldTerms', 'used'].map((id): [string, () => ReactNode, Record<string, string>, string] => [`Пакет: ${id}`, () => <PackScreen />, { id }, 'pack']),
  ['Қайта алу', () => <Rebuy />, { pack: 'soon' }, 'rebuy-page'], ['Қайта алынды', () => <RebuyDone />, { id: 'active', total: '7', until: mockIso(30), paid: '6000', word: 'донер' }, 'rebuy-done'],
  ['Сатып алу тарихы', () => <Purchases />, {}, ''], ['Үнем', () => <Savings />, {}, ''], ['Чек', () => <Receipt />, { no: 'MD-1' }, ''], ['Хабарламалар', () => <Notifications />, {}, 'inbox-page'], ['Хабар баптауы', () => <NotifySettings />, {}, 'notify-settings'],
  ['Көмек', () => <Help />, {}, 'help-page'], ['Қалай жұмыс істейді', () => <How />, {}, 'how-page'], ['Шарттар', () => <Terms />, {}, 'terms-page'], ['Қауіпсіздік', () => <Security />, {}, ''], ['Карталар', () => <Cards />, {}, ''],
  ['Профильді өзгерту', () => <ProfileEdit />, {}, ''], ['Іздеу', () => <SearchPage />, {}, ''], ['Санат', () => <CategoryPage />, { kind: 'food' }, ''], ['Мекеме', () => <VenuePage />, { slug: 'damdi' }, ''],
  ['Тапсырыс', () => <OrderPage />, { pack: 'active' }, ''], ['Жоспар', () => <PlanPage />, { pack: 'active' }, ''],
];

beforeEach(() => { mockCalls.length = 0; mockRedirect.mockReset(); mockPost.mockClear(); });
afterEach(() => { clients.forEach((c) => c.clear()); clients = []; });

describe.each(['kk', 'ru', 'en'] as Lang[])('Қосқыштар өшірулі · %s', (lang) => {
  beforeAll(allOff);
  it.each(PAGES)('%s', async (_n, ui, params, id) => {
    await open(ui(), lang, params);
    if (id) expect(screen.getAllByTestId(id).length).toBeGreaterThan(0);
    expect(screenTexts(screen.toJSON()).length).toBeGreaterThan(3);
    expect(bad()).toEqual([]);
    expect(mockCalls.filter((p) => /^\/v1\/(bonus|gifts)/.test(p))).toEqual([]); // дерегі де сұралмайды
  });
});

describe('Қалған бірлік жаңа пакетке көшеді', () => {
  beforeAll(allOff);
  const payByCard = async () => {
    await fireEvent.press(screen.getByTestId('pay-method'));
    await fireEvent.press(screen.getByTestId('method-saved:c1'));
    await fireEvent.press(screen.getByTestId('pay-submit'));
  };
  it('«Тағы алу»: таңдау парағынсыз бірден төлем парағы, қалғаны (3 донер) көшеді', async () => {
    await open(<OfferScreen />, 'kk', { slug: 'toy' });
    expect(screen.queryByTestId('offer-more-menu')).toBeNull();
    await fireEvent.press(screen.getByTestId('offer-buy-more'));
    expect(within(screen.getByTestId('sheet-open')).getByTestId('buy-sheet')).toBeTruthy();
    expect(screen.getByTestId('pay-carry').props.children).toBe('Қалған 3 донер жаңа пакетке қосылады');
    await payByCard();
    expect(mockPost).toHaveBeenCalledWith('/v1/purchases', expect.objectContaining({ offerSlug: 'toy', fromPackId: 'soon' }));
    expect(mockPost.mock.calls[0][1]).not.toHaveProperty('gift');
  });
  it('мерзімі өткен пакеті бар клиент жай «Төлеу» басса да көреді (көшіруді сервер өзі жасайды)', async () => {
    await open(<OfferScreen />, 'ru', { slug: 'latte' });
    expect(screen.getByTestId('pay-carry').props.children).toBe('Остаток (1 донер) перейдёт в новый пакет');
    expect(screen.queryByTestId('pay-term')).toBeNull();
  });
  it('қайта алу жабық болса: «Тағы алу» да, «Қайта алу» да жоқ, «Қолдану» бар', async () => {
    const r = await open(<OfferScreen />, 'kk', { slug: 'closed' });
    expect(screen.queryByTestId('offer-buy-more')).toBeNull();
    expect(screen.getByTestId('offer-use')).toBeTruthy();
    await r.unmount();
    await open(<PackScreen />, 'kk', { id: 'overClosed' });
    expect(screen.queryByTestId('pack-rebuy')).toBeNull();
    expect(screen.queryByText(/көшеді/)).toBeNull();
  });
});

const GATED: [string, () => ReactNode, Record<string, string>][] = [
  ['gift', () => <Gift />, { slug: 'toy', units: '4' }], ['gift-sent', () => <GiftSent />, { codes: 'G1' }], ['gifts', () => <Gifts />, {}], ['gift-open', () => <GiftOpen />, { code: 'G1' }], ['bonus', () => <Bonus />, {}],
];
describe('Беттердің өзі', () => {
  it.each(GATED)('%s: өшірулі болса — Басты бетке', async (_n, ui, params) => {
    allOff();
    await open(ui(), 'kk', params);
    expect(mockRedirect).toHaveBeenCalledWith('/');
    expect(mockCalls).toEqual([]);
  });
  it.each(GATED)('%s: қосулы болса — ашылады', async (_n, ui, params) => {
    allOn();
    await open(ui(), 'kk', params);
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(screen.toJSON()).toBeTruthy();
  });
});

describe('Қосулы болса — бәрі бұрынғы орнында', () => {
  beforeAll(allOn);
  it.each([
    ['Басты бет', () => <Home />, {}, ['banner-gift']], ['Профиль', () => <Profile />, {}, ['quick-gifts', 'row-bonus']],
    ['Ұсыныс', () => <OfferScreen />, { slug: 'latte' }, ['offer-gift', 'offer-pay', 'pay-bonus']], ['Тағы алу', () => <OfferScreen />, { slug: 'toy' }, ['offer-more-self', 'offer-more-gift']], ['Пакет', () => <PackScreen />, { id: 'soon' }, ['pack-extend', 'extend-yes']],
  ] as [string, () => ReactNode, Record<string, string>, string[]][])('%s', async (_n, ui, params, ids) => {
    await open(ui(), 'kk', params);
    for (const id of ids) expect(screen.getAllByTestId(id).length).toBeGreaterThan(0);
  });
  // Патша, 2026-12-26: бонус қосылса да «Пакеттерім» бетінде ол туралы ештеңе жоқ (балансы — профильде)
  it.each([['kk', 'Пакеттерім'], ['ru', 'Мои пакеты'], ['en', 'My packs']] as [Lang, string][])('Пакеттерім: бонус туралы ештеңе жоқ (%s)', async (lang, title) => {
    await open(<Packs />, lang);
    expect(screen.getAllByText(title).length).toBeGreaterThan(0);
    expect(screen.queryByText(/бонус|bonus/i)).toBeNull();
  });
});

// Патша бекіткен «Толық батырма» (2026-12-26): баға батырманың ішінде, үстінде мөлшері мен бір бірліктің бағасы
describe('Төлеу блогы', () => {
  it.each([['kk', /^Төлеу · /], ['ru', /^Оплатить · /], ['en', /^Pay · /]] as [Lang, RegExp][])('батырмада баға, үстінде бір бірліктің бағасы · %s', async (lang, label) => {
    allOff();
    await open(<OfferScreen />, lang, { slug: 'latte' });
    expect(screenTexts(screen.toJSON()).some((x) => label.test(x) && x.includes('₸'))).toBe(true);
    const line = within(screen.getByTestId('offer-pay-line')).getAllByText(/₸ \/ /);
    expect(line).toHaveLength(1);
    expect(screen.queryByTestId('offer-gift')).toBeNull();
  });
});

// 2026-12-27: орысша мен ағылшыншада өлшемі қазақша қалып қоятын («12 кесе», «850 ₸ / кесе»), батырма «Использование» / «Using it» болатын
describe('Бірлік сөзі мен «Қолдану» батырмасы үш тілде', () => {
  it.each([['kk', '4 дана', / \/ дана$/], ['ru', '4 шт.', / \/ шт\.$/], ['en', '4 items', / \/ item$/]] as [Lang, string, RegExp][])('пакет өлшемі · %s', async (lang, size, per) => {
    allOff();
    await open(<OfferScreen />, lang, { slug: 'latte' });
    const tile = within(screen.getByTestId('size-4'));
    expect(tile.getByText(size)).toBeTruthy();
    expect(tile.getByText(per)).toBeTruthy();
  });
  it.each([['kk', 'Қолдану'], ['ru', 'Использовать'], ['en', 'Use']] as [Lang, string][])('пакет карточкасы · %s', async (lang, label) => {
    allOff();
    await open(<Packs />, lang);
    expect(within(screen.getByTestId('use-active')).getByText(label)).toBeTruthy();
  });
});

describe('Бөліп төлеу', () => {
  const chooseWay = async () => { await fireEvent.press(screen.getByTestId('offer-pay')); await fireEvent.press(screen.getByTestId('pay-method')); };
  it.each([['kk', 'Қосымшада бірден төлейсіз'], ['ru', 'Оплачиваете сразу в приложении'], ['en', 'You pay right in the app']] as [Lang, string][])('өшірулі: жол, белгі, төлем тәсілі жоқ, Kaspi мен карта бар (%s)', async (lang, step) => {
    allOff();
    await open(<OfferScreen />, lang, { slug: 'latte' });
    expect(screen.queryByTestId('offer-installment')).toBeNull();
    expect(screen.getByText(step)).toBeTruthy();
    await chooseWay();
    for (const id of ['method-kaspi', 'method-homebank', 'method-card']) expect(screen.getByTestId(id)).toBeTruthy();
    expect(screen.queryByTestId('method-installment')).toBeNull();
  });
  it.each([['kk', 'Картамен немесе бөліп төлеп'], ['ru', 'Картой или в рассрочку'], ['en', 'By card or in installments']] as [Lang, string][])('қосулы: жолы, қадам мәтіні, белгісі және тәсілі бұрынғыдай (%s)', async (lang, step) => {
    allOn();
    const r = await open(<OfferScreen />, lang, { slug: 'latte' });
    expect(screen.getByTestId('offer-installment')).toBeTruthy();
    expect(screen.getByText(step)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('offer-installment'));
    await fireEvent.press(screen.getByTestId('pay-method'));
    await fireEvent.press(screen.getByTestId('method-installment'));
    await fireEvent.press(screen.getByTestId('pay-submit'));
    expect(mockPost).toHaveBeenCalledWith('/v1/purchases', expect.objectContaining({ offerSlug: 'latte', method: 'card', card: { hosted: true, provider: 'halyk', installment: true } }));
    await r.unmount();
    await open(<CategoryPage />, lang, { kind: 'food' });
    expect(screen.getAllByText('0·0·12').length).toBeGreaterThan(0);
  });
});

// Патша, 2026-12-27: санат бетіндегі бір қатар суретті ұяшықтар алынды, орнында кәдімгі батырмалар: басса сүзеді, қайта басса алынады.
describe.each(['coffee', 'hair', 'food'])('Санат беті · ішкі санаттар кәдімгі батырма · %s', (kind) => {
  const state = () => screen.getAllByTestId(/^sub-/).map((b) => Boolean(b.props.accessibilityState?.selected));
  it.each(['kk', 'ru', 'en'] as Lang[])('%s: төрт батырма, ішінде сурет жоқ, біреуі ғана таңдалады', async (lang) => {
    await open(<CategoryPage />, lang, { kind });
    const all = screen.getAllByTestId(/^sub-/);
    expect(all).toHaveLength(4);
    for (const b of all) expect(within(b).queryAllByText(/./)).toHaveLength(1);
    expect(state()).toEqual([false, false, false, false]);
    await fireEvent.press(all[1]);
    expect(state()).toEqual([false, true, false, false]);
    await fireEvent.press(screen.getAllByTestId(/^sub-/)[2]);
    expect(state()).toEqual([false, false, true, false]);
    await fireEvent.press(screen.getAllByTestId(/^sub-/)[2]);
    expect(state()).toEqual([false, false, false, false]);
  });
});
