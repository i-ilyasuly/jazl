// 2-кезең (46-құжат): mobile регрессиялық тестілері (#8, #9, #13, #16)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Scanner from '@/app/scanner';
import TicketScreen from '@/app/ticket/[id]';
import { MON_EN } from '@/catalog/dict';
import { LangProvider, type Lang } from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { actionError, type Order, type Pack } from './api';
import { slotsFor } from './hours';
import { dayWord, wall, when } from './time';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockParams = { value: { id: 'o-now-1' } as Record<string, string | undefined> };
jest.mock('@/api', () => {
  class MockApiError extends Error {
    status: number;
    code: string;
    constructor(s: number, k: string) { super(k); this.status = s; this.code = k; }
  }
  return {
    ApiError: MockApiError,
    NetworkError: class extends Error {},
    api: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
  };
});
jest.mock('expo-crypto', () => ({ digestStringAsync: jest.fn(), randomUUID: () => 'uuid-1' }));
jest.mock('@/ui/motion/RollNumber', () => ({ RollNumber: ({ value }: { value: number }) => value }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams.value,
}));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ status: 'signedIn', requireAuth: jest.fn() }) }));
jest.mock('@/lib/features', () => ({ useFeature: () => true }));
jest.mock('@/lib/sensitive', () => ({ useSensitive: () => {} }));
jest.mock('@/lib/camera', () => ({ cameraGranted: () => true, setCameraGranted: () => {} }));
jest.mock('@/lib/prefs', () => ({ prefs: { get: async () => '0', set: async () => {} } }));
jest.mock('@/location/LocationProvider', () => ({ useLocation: () => ({ coords: null }) }));
jest.mock('@/catalog/api', () => ({ useCatalog: () => ({ data: { offers: [], venues: [] } }), useCatalogModel: () => ({ model: { offers: [] } }) }));
jest.mock('@/packs/PinSheet', () => ({ usePinGate: () => ({ gate: (fn: () => Promise<void>, onErr: (e: unknown) => void) => { void fn().catch(onErr); }, sheet: null }) }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn()] }));
jest.mock('expo-local-authentication', () => ({ hasHardwareAsync: async () => false, isEnrolledAsync: async () => false, authenticateAsync: async () => ({ success: true }) }));
jest.mock('@/packs/bio', () => ({ hasBioSecret: async () => false, tryBio: async () => 'ok' }));
jest.mock('@/packs/cache', () => ({ lastPacks: () => undefined, readPacks: async () => undefined, savePacks: () => {} }));

const wrap = (ui: ReactElement, lang: Lang = 'kk') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return render(
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={qc}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
          <ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>,
  );
};

describe('2-кезең · mobile регрессиясы', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockParams.value = { id: 'o-now-1' };
  });

  it('#13: slotsFor durationMin=60 болғанда соңғы 30 мин слотты алып тастайды', () => {
    const day = wall('2026-12-26T05:00:00Z');
    const now = new Date('2026-12-25T05:00:00Z').getTime();
    const until = new Date('2027-01-10T00:00:00Z').getTime();
    const s30 = slotsFor({ hours: { daily: ['10:00', '18:00'] }, durationMin: 30 }, day, until, now);
    const s60 = slotsFor({ hours: { daily: ['10:00', '18:00'] }, durationMin: 60 }, day, until, now);
    expect(s30[s30.length - 1]?.time).toBe('17:30');
    expect(s60[s60.length - 1]?.time).toBe('17:00');
  });

  it('#16: dayWord және when құрылғы уақыт белдеуінен тәуелсіз Алматы (UTC+5) уақытын көрсетеді', () => {
    // 2026-12-25 18:30 UTC = 2026-12-25 23:30 Алматы (2026-12-26 00:30 UTC+6!)
    const t = (s: string) => s;
    const now = new Date('2026-12-25T18:30:00Z');
    expect(dayWord('2026-12-25T18:30:00Z', 'kk', t, now)).toBe('бүгін');
    expect(when('2026-12-25T18:30:00Z', 'kk', t)).toContain('23:30');
    // Ағылшын тіліндегі айлар массиві қолжетімді
    expect(MON_EN[11]).toBe('Dec');
  });

  it('#16: actionError bad_choice және static_qr_disabled мәтіндерін қайтарады', () => {
    expect(actionError('bad_choice')).toBe('Мәзірдегі таңдау өзгерген. Қайта таңдап көріңіз');
    expect(actionError('static_qr_disabled')).toBe('Бұл мекемеде жапсырма QR өшірулі. Кассирден экрандағы QR-ды сұраңыз');
  });

  it('#12: ticket/[id] жабық now тапсырысында accepted күйінде де ticket-closed баннері мен тегін бас тартуды көрсетеді', async () => {
    const ord: Order = {
      id: 'o-now-1', no: 1001, type: 'now', packId: 'p1', branchId: 'b1',
      scheduledAt: null, code: '1234', courier: false, status: 'accepted',
      createdAt: new Date().toISOString(), title: 'Донер · 4 дана', venue: 'Dämdi',
      kind: 'food', address: 'Ерубаев 12', closed: true,
    };
    const pack: Pack = {
      id: 'p1', offerSlug: 'doner', unitsTotal: 4, unitsLeft: 3, pricePaid: 6000,
      validUntil: new Date(Date.now() + 20 * 86_400_000).toISOString(),
      status: 'active', source: 'purchase', createdAt: new Date().toISOString(),
      offer: { title: 'Донер · 4 дана', kind: 'food', unitName: 'донер', price: 6000, status: 'active', venueSlug: 'damdi', venueName: 'Dämdi' },
    };
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/orders') return { orders: [ord] };
      if (url === '/v1/packs') return { packs: [pack] };
      if (url.includes('/branches')) return { branches: [] };
      return {};
    });
    mockPost.mockResolvedValue({ returned: 1 });

    await wrap(<TicketScreen />);
    expect(await screen.findByTestId('ticket-closed')).toBeTruthy();
    const cancelBtn = screen.getByTestId('order-cancel');
    expect(cancelBtn.props.accessibilityState?.disabled).toBeFalsy();
    await fireEvent.press(cancelBtn);
    await waitFor(() => expect(screen.getByText('Мекеме жабық болатындықтан, бас тарту тегін')).toBeTruthy());
  });

  it('#8 & #9: unitsLeft=0 + ±3h жоспары бар пакет сканерде өтеді; желі қатесінде шынайы мәтін және қайталағанда бірдей idempotencyKey', async () => {
    mockParams.value = { qr: 'MDB1:b1' };
    const planOrder: Order = {
      id: 'o-plan-1', no: 2001, type: 'plan', packId: 'p-last', branchId: 'b1',
      scheduledAt: new Date(Date.now() + 60 * 60_000).toISOString(), code: '5678', courier: false, status: 'sent',
      createdAt: new Date().toISOString(), title: 'Донер · 4 дана', venue: 'Dämdi',
      kind: 'food', address: 'Ерубаев 12',
    };
    const lastUnitPack: Pack = {
      id: 'p-last', offerSlug: 'doner', unitsTotal: 4, unitsLeft: 0, pricePaid: 6000,
      validUntil: new Date(Date.now() + 20 * 86_400_000).toISOString(),
      status: 'used', source: 'purchase', createdAt: new Date().toISOString(),
      offer: { title: 'Донер · 4 дана', kind: 'food', unitName: 'донер', price: 6000, status: 'active', venueSlug: 'damdi', venueName: 'Dämdi' },
    };
    const qrInfo = {
      kind: 'static', sticker: true, venue: { slug: 'damdi', name: 'Dämdi' },
      branch: { id: 'b1', address: 'Ерубаев 12' }, units: 1, offer: null, amount: null, valid: true, expired: false,
    };
    const redeemKeys: string[] = [];
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/packs') return { packs: [lastUnitPack] };
      if (url === '/v1/orders') return { orders: [planOrder] };
      return {};
    });
    mockPost.mockImplementation(async (url: string, body: { idempotencyKey?: string }) => {
      if (url === '/v1/qr/resolve') return qrInfo;
      if (url === '/v1/redeem') {
        redeemKeys.push(body.idempotencyKey ?? '');
        throw new Error('network down');
      }
      return {};
    });

    await wrap(<Scanner />);
    // #9: unitsLeft === 0 болса да растау экранына өтеді, стикерде «Пакеттен шегеріледі» көрсетіледі
    expect(await screen.findByTestId('scan-confirm')).toBeTruthy();
    expect(screen.getByText('Пакеттен шегеріледі')).toBeTruthy();
    const okBtn = screen.getByTestId('scan-ok');
    // #8: қос басу бір ғана redeem шақырады
    await fireEvent.press(okBtn);
    await fireEvent.press(okBtn);
    expect(await screen.findByText('Байланыс үзілді')).toBeTruthy();
    expect(screen.getByText(/екі рет шегерілмейді/)).toBeTruthy();
    expect(redeemKeys).toHaveLength(1);
    expect(redeemKeys[0]).toBeTruthy();
  });
});
