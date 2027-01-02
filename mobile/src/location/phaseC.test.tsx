// C-кезең (47-құжат №18): CityPick cityKey нормализациясы, CitySheet isCityOpen, AuthProvider signIn қала сақтау
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { LangProvider } from '@/i18n';
import { prefs } from '@/lib/prefs';
import { useCity } from '@/location/city';
import { CityBody } from '@/location/CityPick';
import { CitySheet } from '@/profile/sheets';
import { ThemeProvider } from '@/theme/ThemeProvider';

const mockVenues = [
  { slug: 'damdi', name: 'Dämdi', kind: 'food', city: 'Қарағанды', rating: 4.8, reviewsCount: 5, acceptsPreorder: true, about: null, trust: null, branches: [] },
  { slug: 'astana-cafe', name: 'Astana Cafe', kind: 'coffee', city: 'astana', rating: 4.9, reviewsCount: 10, acceptsPreorder: true, about: null, trust: null, branches: [] },
];
const mockApiGet = jest.fn((url: string) => (url === '/v1/catalog' ? Promise.resolve({ venues: mockVenues, offers: [] }) : Promise.resolve({})));
const mockApiRequest = jest.fn((_path: string, _opt?: unknown) => Promise.resolve({ user: { id: 'u1', firstName: 'A', lastName: null, username: null, photoUrl: null, lang: 'kk', city: 'almaty', hasPin: false } }));

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true } }));
jest.mock('@/ui/layout/Sheet', () => ({ Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null) }));
jest.mock('@/location/LocationProvider', () => ({ useLocation: () => ({ perm: 'unknown', asked: false, coords: null, request: jest.fn(() => Promise.resolve(false)), markAsked: jest.fn() }) }));
jest.mock('@/lib/features', () => ({ useFeature: () => false }));
jest.mock('@/lib/haptics', () => ({ haptic: { selection: jest.fn(), success: jest.fn(), error: jest.fn(), tap: jest.fn() } }));
jest.mock('@/packs/cache', () => ({ clearPacks: jest.fn() }));
jest.mock('@/api', () => {
  class MockApiError extends Error { status: number; code: string; constructor(s: number, k: string) { super(k); this.status = s; this.code = k; } }
  class MockNetworkError extends Error {}
  return {
    ApiError: MockApiError,
    NetworkError: MockNetworkError,
    onSignedOut: () => () => undefined,
    api: {
      hasSession: jest.fn(() => Promise.resolve(false)),
      setSession: jest.fn(() => Promise.resolve()),
      logout: jest.fn(() => Promise.resolve()),
      get: (url: string) => mockApiGet(url),
      request: (path: string, opt?: unknown) => mockApiRequest(path, opt),
    },
  };
});

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={qc}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
          <ThemeProvider><LangProvider initial="kk"><AuthProvider>{children}</AuthProvider></LangProvider></ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
  return { qc, Wrapper };
}

describe('C-кезең (47-құжат №18) қала таңдау логикасы', () => {
  beforeEach(async () => {
    mockApiGet.mockClear();
    mockApiRequest.mockClear();
    await prefs.remove('city');
    await prefs.remove('cityChosen');
    await prefs.remove('me');
  });

  it('№18a/b: CityPick «Қарағанды» мекемесін санайды, CitySheet каталогтағы astana-ны ашады', async () => {
    const { qc, Wrapper } = makeWrapper();
    const view1 = await render(<CityBody value="Қарағанды" onDone={jest.fn()} />, { wrapper: Wrapper });
    try {
      expect((await view1.findAllByText('1 мекеме')).length).toBeGreaterThanOrEqual(2);
    } finally {
      await qc.cancelQueries();
      await view1.unmount();
    }

    const onPick = jest.fn();
    const view2 = await render(<CitySheet open value="karaganda" onClose={jest.fn()} onPick={onPick} />, { wrapper: Wrapper });
    try {
      await waitFor(() => expect(view2.getAllByText('Қазір жұмыс істейді').length).toBeGreaterThanOrEqual(2));
      fireEvent.press(view2.getByTestId('city-astana'));
      expect(onPick).toHaveBeenCalledWith('astana');
    } finally {
      await qc.cancelQueries();
      await view2.unmount();
      qc.clear();
    }
  });

  it('№18c: signIn ескі аккаунт қаласын онбординг әдепкісіне ауыстырмайды; қолмен таңдалғанда PATCH жібереді', async () => {
    await prefs.set('city', 'karaganda');
    const { qc, Wrapper } = makeWrapper();
    const hook = await renderHook(() => ({ auth: useAuth(), city: useCity() }), { wrapper: Wrapper });
    try {
      await hook.result.current.auth.signIn(
        { accessToken: 'a', accessExpiresAt: '2027-01-01T00:00:00Z', refreshToken: 'r', refreshExpiresAt: '2027-02-01T00:00:00Z' },
        { id: 'u1', firstName: 'A', lastName: null, username: null, photoUrl: null, lang: 'kk', city: 'astana', hasPin: false },
      );
      await waitFor(() => expect(hook.result.current.city[0]).toBe('astana'));
      expect(mockApiRequest).not.toHaveBeenCalled();
      expect(await prefs.get('city')).toBe('astana');

      // Қолмен Алматы таңдағанда PATCH жіберіледі
      await hook.result.current.city[1]('almaty');
      await waitFor(() => expect(mockApiRequest).toHaveBeenCalledWith('/v1/me', { method: 'PATCH', body: { city: 'almaty' } }));
    } finally {
      await hook.unmount();
      await qc.cancelQueries();
      qc.clear();
    }
  });
});
