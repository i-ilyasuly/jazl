// «Гүл» сахналары дұрыс сәтте шыға ма: төлемді күту → пакет сіздікі (сол гүл ашылады) · төлем өтпеді
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ApiError } from '@/api';
import PayResultScreen from '@/app/pay/[id]';
import { LangProvider } from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';

const mockGet = jest.fn();
jest.mock('@/api', () => ({ ...jest.requireActual('@/api'), api: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn() } }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() }, useLocalSearchParams: () => ({ id: 'p1' }) }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ status: 'signedIn' }) }));
jest.mock('@/catalog/api', () => ({ useCatalogModel: () => ({ model: undefined }) }));
jest.mock('@/lib/push', () => ({ askPush: jest.fn() }));

const paid = { status: 'paid', receipt: { no: 'MD-1' }, pack: { id: 'k1', offerSlug: 'x', unitsTotal: 10, pricePaid: 8900, validUntil: '2027-01-21T00:00:00Z' } };
const open = () => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 54, left: 0, right: 0, bottom: 34 } }}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}><ThemeProvider><LangProvider initial="kk"><PayResultScreen /></LangProvider></ThemeProvider></QueryClientProvider>
  </SafeAreaProvider>,
);
const scene = (id: string) => screen.queryByTestId(`flower-scene-${id}`, { includeHiddenElements: true });

describe('«Гүл» сахналары: төлем беті', () => {
  it('күтіп тұрған гүл төлем өткенде сол қалпынан ашылады', async () => {
    mockGet.mockResolvedValueOnce({ status: 'pending' }).mockResolvedValue(paid);
    await open();
    await waitFor(() => expect(scene('wait')).toBeTruthy());
    await waitFor(() => expect(scene('packAfterWait')).toBeTruthy(), { timeout: 4000 });
    expect(screen.getByLabelText('Пакет сіздікі!')).toBeTruthy();
    expect(scene('wait')).toBeNull();
  });
  it('бірден төленсе — сахна басынан ойнайды', async () => {
    mockGet.mockReset().mockResolvedValue(paid);
    await open();
    await waitFor(() => expect(scene('pack')).toBeTruthy());
    await act(async () => { await new Promise((r) => setTimeout(r, 800)); });
    expect(scene('pack')).toBeTruthy();
  });
  it('төлем өтпесе — алтыншы желегі жабық гүл', async () => {
    mockGet.mockReset().mockRejectedValue(new ApiError(402, 'payment_failed', { reason: 'declined' }));
    await open();
    await waitFor(() => expect(scene('fail')).toBeTruthy());
    expect(screen.getByText('Төлем өтпеді')).toBeTruthy();
  });
});
