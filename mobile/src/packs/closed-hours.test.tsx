// Жабық филиал UI регрессиясы: UseSheet (ескерту, Plan әдепкі, Scan/Order батырмасы өшірулі) және Scanner (branch_closed, код батырмасы жоқ).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Scanner from '@/app/scanner';
import { LangProvider } from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { UseSheet } from './UseSheet';
import type { PackVM } from './view';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockParams: { value: Record<string, string | undefined> } = { value: {} };

jest.mock('@/api', () => {
  class MockApiError extends Error {
    status: number;
    code: string;
    data: Record<string, unknown>;
    constructor(s: number, k: string, d: Record<string, unknown> = {}) {
      super(k);
      this.status = s;
      this.code = k;
      this.data = d;
    }
  }
  return {
    ApiError: MockApiError,
    NetworkError: class extends Error {},
    api: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
  };
});
jest.mock('expo-crypto', () => ({ digestStringAsync: jest.fn(), randomUUID: () => 'uuid-closed-1' }));
jest.mock('@/ui/motion/RollNumber', () => ({ RollNumber: ({ value }: { value: number }) => value }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams.value,
}));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ status: 'signedIn', requireAuth: jest.fn() }) }));
jest.mock('@/lib/camera', () => ({ cameraGranted: () => true, setCameraGranted: () => {} }));
jest.mock('@/lib/prefs', () => ({ prefs: { get: async () => '0', set: async () => {} } }));
jest.mock('@/catalog/api', () => ({ useCatalog: () => ({ data: { offers: [], venues: [] } }), useCatalogModel: () => ({ model: { offers: [] } }) }));
jest.mock('@/packs/PinSheet', () => ({ usePinGate: () => ({ gate: (fn: () => Promise<void>, onErr: (e: unknown) => void) => { void fn().catch(onErr); }, sheet: null }) }));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn()] }));
jest.mock('expo-local-authentication', () => ({ hasHardwareAsync: async () => false, isEnrolledAsync: async () => false, authenticateAsync: async () => ({ success: true }) }));
jest.mock('@/packs/bio', () => ({ hasBioSecret: async () => false, tryBio: async () => 'ok' }));
jest.mock('@/packs/cache', () => ({ lastPacks: () => undefined, readPacks: async () => undefined, savePacks: () => {} }));

const wrap = (ui: ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return render(
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={qc}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
          <ThemeProvider><LangProvider initial="kk">{ui}</LangProvider></ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>,
  );
};

describe('жабық филиал UX', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockParams.value = {};
  });

  it('UseSheet: барлық филиал жабық болса — ескерту, Жоспарлау таңдаулы, Сканер/Тапсырыста батырма өшірулі', async () => {
    mockGet.mockResolvedValue({
      branches: [{ id: 'b1', address: 'Ерубаев 12', lat: null, lng: null, phone: null, open: false, orderOpen: false, kind: 'closed', until: '09:00', today: '09:00–22:00', hours: { daily: ['09:00', '22:00'] } }],
    });
    const vm = {
      pack: { id: 'p1', offerSlug: 'doner', unitsLeft: 3, unitsTotal: 4, validUntil: new Date(Date.now() + 10 * 86_400_000).toISOString(), status: 'active' },
      name: 'Тойымды', venueName: 'Dämdi Doner', kind: 'food', planOnly: false, preorder: true, photo: null,
      unitWord: () => 'донер',
    } as unknown as PackVM;

    wrap(<UseSheet vm={vm} onClose={jest.fn()} />);

    await waitFor(() => expect(screen.getByTestId('use-closed')).toBeTruthy());
    expect(screen.getByTestId('way-plan').props.accessibilityState?.checked).toBe(true);
    expect(screen.getByTestId('use-continue').props.accessibilityState?.disabled).toBeFalsy();

    await fireEvent.press(screen.getByTestId('way-scan'));
    await waitFor(() => expect(screen.getByTestId('use-continue').props.accessibilityState?.disabled).toBe(true));

    await fireEvent.press(screen.getByTestId('way-order'));
    await waitFor(() => expect(screen.getByTestId('use-continue').props.accessibilityState?.disabled).toBe(true));

    await fireEvent.press(screen.getByTestId('way-plan'));
    await waitFor(() => expect(screen.getByTestId('use-continue').props.accessibilityState?.disabled).toBeFalsy());
  });

  it('Scanner: branch_closed қатесінде ашылу уақытын көрсетеді, «Кодты қолмен енгізу» батырмасын жасырады', async () => {
    const { ApiError } = jest.requireMock('@/api') as { ApiError: new (s: number, c: string, d?: Record<string, unknown>) => Error };
    mockParams.value = { qr: 'MDB1:11111111-1111-1111-1111-111111111111' };
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/packs') return { packs: [{ id: 'p1', offerSlug: 'doner', unitsTotal: 4, unitsLeft: 3, pricePaid: 6000, validUntil: new Date(Date.now() + 10 * 86_400_000).toISOString(), status: 'active', source: 'purchase', createdAt: new Date().toISOString() }] };
      if (url === '/v1/orders') return { orders: [] };
      return {};
    });
    mockPost.mockRejectedValueOnce(new ApiError(409, 'branch_closed', { venue: 'Dämdi Doner', until: '09:00', kind: 'closed' }));

    wrap(<Scanner />);

    await waitFor(() => expect(screen.getByTestId('scan-msg')).toBeTruthy());
    expect(screen.getByText('Мекеме қазір жабық')).toBeTruthy();
    expect(screen.getByText(/09:00/)).toBeTruthy();
    expect(screen.queryByTestId('msg-second')).toBeNull();
  });

  it('AUD-020: мекеме тоқтатылғанда (venueClosed) Жоспарлау да өшірулі болады', async () => {
    mockGet.mockResolvedValue({
      branches: [{ id: 'b1', address: 'Ерубаев 12', lat: null, lng: null, phone: null, open: false, orderOpen: false, venueClosed: true, kind: 'closed', until: null, today: '09:00–22:00', hours: { daily: ['09:00', '22:00'] } }],
    });
    const vm = {
      pack: { id: 'p1', offerSlug: 'doner', unitsLeft: 3, unitsTotal: 4, validUntil: new Date(Date.now() + 10 * 86_400_000).toISOString(), status: 'active' },
      name: 'Тойымды', venueName: 'Dämdi Doner', kind: 'food', planOnly: false, preorder: true, photo: null,
      unitWord: () => 'донер',
    } as unknown as PackVM;

    wrap(<UseSheet vm={vm} onClose={jest.fn()} />);

    await waitFor(() => expect(screen.getByTestId('use-closed')).toBeTruthy());
    expect(screen.getByText(/Мекеме жабылған — қолдауға хабарласыңыз/)).toBeTruthy();
    expect(screen.getByTestId('use-continue').props.accessibilityState?.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId('way-plan'));
    await waitFor(() => expect(screen.getByTestId('use-continue').props.accessibilityState?.disabled).toBe(true));
  });

  it('AUD-025: Scanner closing_soon кезінде жабылуға жақын екенін көрсетеді', async () => {
    const { ApiError } = jest.requireMock('@/api') as { ApiError: new (s: number, c: string, d?: Record<string, unknown>) => Error };
    mockParams.value = { qr: 'MDB1:11111111-1111-1111-1111-111111111111' };
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/v1/packs') return { packs: [{ id: 'p1', offerSlug: 'doner', unitsTotal: 4, unitsLeft: 3, pricePaid: 6000, validUntil: new Date(Date.now() + 10 * 86_400_000).toISOString(), status: 'active', source: 'purchase', createdAt: new Date().toISOString() }] };
      if (url === '/v1/orders') return { orders: [] };
      return {};
    });
    mockPost.mockRejectedValueOnce(new ApiError(409, 'branch_closed', { venue: 'Dämdi Doner', until: null, reason: 'closing_soon' }));

    wrap(<Scanner />);

    await waitFor(() => expect(screen.getByTestId('scan-msg')).toBeTruthy());
    expect(screen.getByText(/Жабылуға аз қалды/)).toBeTruthy();
  });
});
