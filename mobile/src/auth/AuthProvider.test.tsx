// AuthProvider: /v1/me сәтсіздігінде 429/426/403/500 кезінде signedIn сақталады, тек 401 болғанда ғана guest болады.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react-native';

import { ApiError } from '@/api';
import { LangProvider } from '@/i18n';
import { AuthProvider, useAuth } from './AuthProvider';
import { Text } from 'react-native';

const mockGet = jest.fn();
const mockHasSession = jest.fn(async () => true);
jest.mock('@/api', () => ({
  ...jest.requireActual('@/api'),
  api: {
    get: (...a: unknown[]) => mockGet(...a),
    hasSession: () => mockHasSession(),
    setSession: jest.fn(),
    logout: jest.fn(),
    request: jest.fn(),
  },
  onSignedOut: () => () => undefined,
}));
jest.mock('@/lib/prefs', () => ({
  prefs: {
    get: async (k: string) => (k === 'onboarded' ? '1' : k === 'me' ? JSON.stringify({ id: 'u1', firstName: 'Айгерім', lastName: null, username: null, photoUrl: null, lang: 'kk', city: 'karaganda', hasPin: false }) : null),
    set: async () => undefined,
    remove: async () => undefined,
    clearPersonal: async () => undefined,
  },
}));
jest.mock('@/packs/cache', () => ({ clearPacks: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

function Probe() {
  const { status } = useAuth();
  return <Text testID="auth-status">{status}</Text>;
}

const show = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><LangProvider initial="kk"><AuthProvider><Probe /></AuthProvider></LangProvider></QueryClientProvider>);
};

describe('AuthProvider /v1/me қате өңдеуі', () => {
  beforeEach(() => jest.clearAllMocks());

  it('429 және 426 кезінде signedIn күйінде қалады', async () => {
    for (const status of [429, 426, 403, 502]) {
      mockGet.mockRejectedValueOnce(new ApiError(status, 'err'));
      const r = await show();
      await waitFor(() => expect(screen.getByTestId('auth-status').props.children).toBe('signedIn'));
      await r.unmount();
    }
  });

  it('401 кезінде guest күйіне түседі', async () => {
    mockGet.mockRejectedValueOnce(new ApiError(401, 'unauthorized'));
    const r = await show();
    await waitFor(() => expect(screen.getByTestId('auth-status').props.children).toBe('guest'));
    await r.unmount();
  });
});
