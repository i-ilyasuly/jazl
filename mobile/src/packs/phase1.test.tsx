// 1-кезең (46-құжат): мобильді регрессиялық тестілер — 1.1 (offer метадеректеріне сүйену), 1.3 (жапсырма 5 мин таймер және ескіру), 1.4 (PIN-ді телефон арқылы тастау), 1.7 (қала сүзгісі және басқа қала ескертуі).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { inCity } from '@/catalog/model';
import { LangProvider, type Lang } from '@/i18n';
import { isCityOpen } from '@/onboarding/cities';
import { BuySheet } from '@/purchase/BuySheet';
import { ThemeProvider } from '@/theme/ThemeProvider';
import type { Pack } from './api';
import { PinResetSheet } from './PinResetSheet';
import { ScanDone } from './ScanDone';
import { usePackVMs, type PackVM } from './view';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() } }));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(() => Promise.resolve()), deactivateKeepAwake: jest.fn() }));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));
jest.mock('@/ui/Sheet', () => ({ Sheet: ({ open, children }: { open: boolean; children: ReactElement }) => (open ? children : null) }));
jest.mock('@/ui/RollNumber', () => {
  const { Text } = jest.requireActual('react-native');
  return { RollNumber: ({ value, testID }: { value: number; testID?: string }) => <Text testID={testID}>{String(value)}</Text> };
});

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('@/api', () => {
  const actual = jest.requireActual('@/api');
  return { ...actual, api: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) } };
});

const mockUpdateMe = jest.fn(() => Promise.resolve());
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ updateMe: mockUpdateMe, user: { hasPin: true }, status: 'signedIn' }) }));
jest.mock('@/auth/google', () => ({
  googleError: () => ({ key: 'Қате' }),
  useGoogle: () => ({ ready: false, busy: false, verify: jest.fn() }),
}));
jest.mock('@/catalog/api', () => ({
  useCatalog: () => ({ data: { offers: [], venues: [] } }),
  useCatalogModel: () => ({ model: { offers: [], venues: [] } }),
}));
jest.mock('@/lib/features', () => ({ useFeature: () => false }));
jest.mock('@/location/city', () => ({ useCity: () => ['karaganda', jest.fn()] }));
jest.mock('@/purchase/api', () => ({
  ...jest.requireActual('@/purchase/api'),
  usePayConfig: () => ({ data: { live: false, hosted: [] } }),
  useBonus: () => ({ data: { usable: 0 } }),
  useCards: () => ({ data: [] }),
}));
jest.mock('./bio', () => ({ dropBio: jest.fn(() => Promise.resolve()) }));
jest.mock('./api', () => ({
  ...jest.requireActual('./api'),
  clearPinToken: jest.fn(),
  usePackEvents: () => ({ data: [{ units: -1, at: '2026-12-25T05:00:00Z' }] }),
}));

const wrap = (ui: ReactElement, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider>
    </SafeAreaProvider>
  </QueryClientProvider>,
);

const pausedPack: Pack = {
  id: 'p-paused',
  offerSlug: 'hidden-doner',
  unitsTotal: 4,
  unitsLeft: 3,
  pricePaid: 6000,
  validUntil: '2027-01-20T00:00:00Z',
  status: 'active',
  source: 'buy',
  createdAt: '2026-12-20T00:00:00Z',
  offer: {
    title: 'Тауық донері · 4 дана',
    packName: 'Күзгі сет',
    kind: 'food',
    unitName: 'донер',
    photo: null,
    price: 6000,
    regularUnitPrice: 2000,
    status: 'paused',
    planOnly: false,
    preorder: true,
    venueSlug: 'damdi',
    venueName: 'Dämdi Doner',
    venueCity: 'karaganda',
    venueStatus: 'paused',
  },
};

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset();
  mockUpdateMe.mockClear();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('1-кезең (46-құжат)', () => {
  it('1.1: каталогта жоқ паузадағы пакет метадерекке сүйенеді', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactElement }) => (
      <QueryClientProvider client={qc}>
        <ThemeProvider><LangProvider initial="kk">{children}</LangProvider></ThemeProvider>
      </QueryClientProvider>
    );
    const { result } = await renderHook(() => usePackVMs([pausedPack]), { wrapper });
    expect(result.current).toHaveLength(1);
    expect(result.current[0]).toMatchObject({
      name: 'Күзгі сет',
      venueName: 'Dämdi Doner',
      venueSlug: 'damdi',
      unitPrice: 1500,
      offerActive: false,
      planOnly: false,
      preorder: true,
    });
  });

  it('1.3: жапсырма растауы мекенжай мен 5 мин таймерді көрсетеді, соңында ескіреді', async () => {
    jest.useFakeTimers();
    const baseNow = Date.parse('2026-12-25T05:00:00Z');
    jest.setSystemTime(baseNow);
    const vm = {
      pack: pausedPack,
      name: 'Күзгі сет',
      product: 'Тауық донері',
      venueName: 'Dämdi Doner',
      venueSlug: 'damdi',
      kind: 'food',
      photo: null,
      unitWord: () => 'донер',
      unitPrice: 1500,
      price: 6000,
      planOnly: false,
      preorder: true,
      offerActive: false,
    } as PackVM;
    await wrap(
      <ScanDone
        vm={vm}
        venue="Dämdi Doner"
        out={{
          repeated: false,
          left: 3,
          units: 1,
          at: new Date(baseNow).toISOString(),
          address: 'Ерубаев 12',
          confirm: {
            at: new Date(baseNow).toISOString(),
            until: new Date(baseNow + 5 * 60_000).toISOString(),
            venue: 'Dämdi Doner',
            address: 'Ерубаев 12',
          },
          receipt: { id: 'r1', no: 'MD-101' },
        }}
      />,
    );
    expect(screen.getByTestId('scan-meta').props.children).toContain('Ерубаев 12');
    expect(screen.getByTestId('scan-timer')).toBeTruthy();
    expect(screen.getByTestId('scan-live')).toBeTruthy();
    jest.setSystemTime(baseNow + 5 * 60_000 + 1000);
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(screen.getByTestId('scan-expired')).toBeTruthy();
  });

  it('1.4: PinResetSheet телефон OTP арқылы PIN-ді тастайды', async () => {
    const onReset = jest.fn();
    mockGet.mockResolvedValue({
      hasPin: true,
      methods: { phone: '+7 700 ••• •• 67', phoneEnabled: true, telegram: false, google: false, apple: false },
    });
    mockPost.mockImplementation((path: string) => {
      if (path === '/v1/me/pin/reset/phone/start') return Promise.resolve({ phone: '+7 700 ••• •• 67', devCode: '123456' });
      if (path === '/v1/me/pin/reset') return Promise.resolve({ ok: true });
      return Promise.resolve({ ok: true });
    });
    await wrap(<PinResetSheet open onClose={jest.fn()} onReset={onReset} />);
    await waitFor(() => expect(screen.getByTestId('pin-reset-opt-phone')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('pin-reset-opt-phone'));
    await waitFor(() => expect(screen.getByTestId('pin-reset-code')).toBeTruthy());
    await fireEvent.changeText(screen.getByTestId('pin-reset-code'), '123456');
    await fireEvent.press(screen.getByTestId('pin-reset-submit'));
    await waitFor(() => expect(onReset).toHaveBeenCalled());
    expect(mockPost).toHaveBeenCalledWith('/v1/me/pin/reset', { method: 'phone', code: '123456' });
    expect(mockUpdateMe).toHaveBeenCalled();
  });

  it('1.7: қала сүзгісі және BuySheet басқа қала ескертуі', async () => {
    expect(inCity([{ city: 'karaganda' }, { city: 'astana' }, {}], 'karaganda')).toEqual([{ city: 'karaganda' }, {}]);
    expect(inCity([{ city: 'Қарағанды' }, { city: 'Астана' }], 'karaganda')).toEqual([{ city: 'Қарағанды' }]);
    expect(isCityOpen('astana', [{ city: 'astana' }])).toBe(true);
    expect(isCityOpen('almaty', [{ city: 'karaganda' }])).toBe(false);
    await wrap(
      <BuySheet
        open
        onClose={jest.fn()}
        offer={{ slug: 'astana-latte', name: 'Латте', venueName: 'Astana Cafe', venueCity: 'astana', kind: 'coffee', photo: null, validDays: 30, qtyWord: '4 кесе', installment: null }}
        size={{ units: 4, price: 4000, old: 5200 }}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('buy-other-city')).toBeTruthy());
  });
});
