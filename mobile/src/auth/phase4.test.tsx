// 4-кезең (46-құжат): mobile регрессиялық тестілері (#24, #25, #26, #27, #29)
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import fs from 'node:fs';
import path from 'node:path';

import { ApiError } from '@/api';
import { MergeSheet } from '@/auth/MergeSheet';
import { LangProvider } from '@/i18n';
import { pathFromUrl } from '@/lib/start';
import { DeleteSheet } from '@/profile/sheets';
import { ThemeProvider } from '@/theme/ThemeProvider';

const mockSignIn = jest.fn(async () => undefined);
const mockSignOut = jest.fn(async () => undefined);
const mockMerge = jest.fn(async (_ticket: string) => ({ session: { accessToken: 'a', refreshToken: 'r' }, user: { id: 'old' }, isNew: false }));
const mockToast = jest.fn();
const mockReplace = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock('expo-router', () => ({
  router: { replace: (...a: unknown[]) => mockReplace(...a), push: jest.fn(), back: jest.fn(), canGoBack: () => false, canDismiss: () => false },
}));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => undefined) }));
jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ signIn: mockSignIn, signOut: mockSignOut, status: 'signedIn', user: { id: 'u1' } }),
}));
jest.mock('@/auth/api', () => ({
  mergeAccount: (ticket: string) => mockMerge(ticket),
  useAppConfig: () => ({ data: { support: { telegram: 'https://t.me/Mmedeo_bot?start=support' } } }),
}));
jest.mock('@/ui/feedback/Feedback', () => ({ useToast: () => mockToast }));

const wrap = (node: React.ReactElement) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 44, left: 0, right: 0, bottom: 34 } }}>
      <ThemeProvider><LangProvider initial="kk">{node}</LangProvider></ThemeProvider>
    </SafeAreaProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
});

describe('4-кезең mobile (#24–#29)', () => {
  it('#24: MergeSheet mergeable=true merges and signs into existing account', async () => {
    const onClose = jest.fn();
    const onMerged = jest.fn();
    await wrap(<MergeSheet info={{ mergeable: true, ticket: 'tkt.123' }} onClose={onClose} onMerged={onMerged} />);
    expect(screen.getByText('Бұрынғы аккаунтыңыз табылды')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('merge-confirm'));
    expect(mockMerge).toHaveBeenCalledWith('tkt.123');
    expect(mockSignIn).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    expect(onMerged).toHaveBeenCalled();
  });

  it('#24: MergeSheet mergeable=false shows sign-out and support instead of merge', async () => {
    await wrap(<MergeSheet info={{ mergeable: false, ticket: null }} onClose={jest.fn()} />);
    expect(screen.getByText('Бұл кіру тәсілі бос емес')).toBeTruthy();
    expect(screen.queryByTestId('merge-confirm')).toBeNull();
    expect(screen.getByTestId('merge-signout')).toBeTruthy();
    expect(screen.getByTestId('merge-support')).toBeTruthy();
  });

  it('#25: bio.ts does not call dropBio on 423 locked', () => {
    const src = fs.readFileSync(path.join(__dirname, '../packs/bio.ts'), 'utf8');
    expect(src).toContain("if (e instanceof ApiError && e.code === 'locked')");
    expect(src).toContain("return 'locked'");
    expect(src).not.toMatch(/code === 'locked'[^}]*dropBio/);
    expect(new ApiError(423, 'locked').code).toBe('locked');
  });

  it('#26: DeleteSheet hides confirm HoldButton when blocked and shows blockers', async () => {
    await wrap(
      <DeleteSheet
        open
        onClose={jest.fn()}
        onConfirm={jest.fn()}
        lines={['1 белсенді пакет (6 000 ₸) жабылады']}
        blocked
        blockerLines={['Алдымен белсенді тапсырыстарды аяқтаңыз']}
      />,
    );
    expect(screen.getByTestId('delete-blockers')).toBeTruthy();
    expect(screen.queryByTestId('delete-confirm')).toBeNull();
    expect(screen.getByText('Түсінікті')).toBeTruthy();
  });

  it('#27: notifications.tsx excludes v_ venue keys from offers tab', () => {
    const src = fs.readFileSync(path.join(__dirname, '../app/notifications.tsx'), 'utf8');
    expect(src).not.toContain("x.start?.startsWith('v_')");
    expect(src).toContain("s.startsWith('venue_')");
  });

  it('#29: pathFromUrl resolves universal links and bare medeo://open', () => {
    expect(pathFromUrl('https://medeo.example/o/doner-combo')).toBe('/offer/doner-combo');
    expect(pathFromUrl('https://medeo.example/v/damdi-cafe')).toBe('/venue/damdi-cafe');
    expect(pathFromUrl('https://medeo.example/gift/ABCD1234')).toBe('/gift-open/ABCD1234');
    expect(pathFromUrl('https://medeo.example/b/ab12')).toContain('/scanner?qr=');
    expect(pathFromUrl('https://medeo.example/r/pay/11111111-1111-1111-1111-111111111111')).toBe('/pay/11111111-1111-1111-1111-111111111111');
    expect(pathFromUrl('medeo://open')).toBe('/');
    expect(pathFromUrl('https://medeo.example/app/venue_damdi')).toBe('/venue/damdi');
  });
});
