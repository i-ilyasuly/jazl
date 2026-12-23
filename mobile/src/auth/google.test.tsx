// Google арқылы кіру: терезе → токен мен nonce серверге → кіру; жауып тастау, қателер, байлау, ескі аккаунт туралы ескерту.
import { act, renderHook } from '@testing-library/react-native';

import { ApiError, NetworkError } from '@/api';
import { RU } from '@/i18n/ru';
import { googleError, useGoogle } from './google';

const mockIdToken = jest.fn();
const mockModule = { on: true };
const mockAuth: { google: boolean; googleClientId?: string | null } = { google: true, googleClientId: 'web.apps' };
const mockApi = { signIn: jest.fn(), link: jest.fn() };
const mockSignIn = jest.fn(() => Promise.resolve());
const mockToast = jest.fn();
const mockAfter = jest.fn();
let mockHad: string | null = null;
jest.mock('../../modules/medeo-google', () => ({ get nativeGoogle() { return mockModule.on ? { idToken: (...a: unknown[]) => mockIdToken(...a) } : null; } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => '11111111-2222-4333-8444-555555555555' }));
jest.mock('@/auth/api', () => ({ ...jest.requireActual('@/auth/api'), useAppConfig: () => ({ data: { auth: mockAuth } }), googleSignIn: (...a: unknown[]) => mockApi.signIn(...a), linkGoogle: (...a: unknown[]) => mockApi.link(...a) }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ signIn: mockSignIn }) }));
jest.mock('@/auth/flow', () => ({ afterSignIn: (...a: unknown[]) => mockAfter(...a) }));
jest.mock('@/i18n', () => ({ useT: () => ({ t: (s: string) => s, tt: (s: string) => s }) }));
jest.mock('@/lib/haptics', () => ({ haptic: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/lib/prefs', () => ({ prefs: { get: () => Promise.resolve(mockHad) } }));
jest.mock('@/ui/Feedback', () => ({ useToast: () => mockToast }));

const TOKEN = { idToken: 'h.p.s', nonce: '11111111-2222-4333-8444-555555555555' };
const native = (code: string) => Object.assign(new Error(code), { code });
const hook = async () => (await renderHook(() => useGoogle())).result;

describe('Google арқылы кіру', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(mockAuth, { google: true, googleClientId: 'web.apps' }); mockModule.on = true; mockHad = null;
    mockIdToken.mockResolvedValue('h.p.s'); mockApi.signIn.mockResolvedValue({ session: 'S', user: 'U', isNew: false }); mockApi.link.mockResolvedValue({ ok: true });
  });

  it('батырма: модуль, сервердің рұқсаты және клиент ID үшеуі де болғанда ғана', async () => {
    expect((await hook()).current.ready).toBe(true);
    mockAuth.googleClientId = undefined; expect((await hook()).current.ready).toBe(false); // ескі сервер
    Object.assign(mockAuth, { google: false, googleClientId: 'web.apps' }); expect((await hook()).current.ready).toBe(false);
    mockAuth.google = true; mockModule.on = false; expect((await hook()).current.ready).toBe(false); // iOS, веб, ескі APK
  });

  it('кіреді: терезедегі nonce серверге де сол күйі барады, соңында next-ке өтеді', async () => {
    const h = await hook();
    await act(() => h.current.login('/packs'));
    expect(mockIdToken).toHaveBeenCalledWith('web.apps', TOKEN.nonce);
    expect(mockApi.signIn).toHaveBeenCalledWith(TOKEN);
    expect(mockSignIn).toHaveBeenCalledWith('S', 'U');
    expect(mockAfter).toHaveBeenCalledWith('/packs');
    expect(mockToast).not.toHaveBeenCalled();
    expect(h.current.busy).toBe(false);
  });

  it('терезені жауып тастаса — үнсіз, сервер шақырылмайды', async () => {
    mockIdToken.mockRejectedValue(native('ERR_GOOGLE_CANCELLED'));
    const h = await hook();
    await act(() => h.current.login());
    expect(mockApi.signIn).not.toHaveBeenCalled(); expect(mockToast).not.toHaveBeenCalled(); expect(h.current.busy).toBe(false);
  });

  it('бұрын кірген телефонда жаңа аккаунт ашылса — ескертеді; алғаш кіргенге ескерту жоқ', async () => {
    mockApi.signIn.mockResolvedValue({ session: 'S', user: 'U', isNew: true });
    const h = await hook();
    await act(() => h.current.login());
    expect(mockToast).not.toHaveBeenCalled();
    mockHad = '1';
    await act(() => h.current.login());
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('Бұл жаңа аккаунт'), 'info');
  });

  it('профильден байлау: сәтті және басқа аккаунтта болғанда', async () => {
    const linked = jest.fn();
    const h = await hook();
    await act(() => h.current.link(linked));
    expect(mockApi.link).toHaveBeenCalledWith(TOKEN); expect(linked).toHaveBeenCalledTimes(1);
    mockApi.link.mockRejectedValue(new ApiError(409, 'identity_in_use', {}));
    await act(() => h.current.link(linked));
    expect(linked).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenLastCalledWith(expect.stringContaining('Бұл Google аккаунты басқа'), 'error');
  });

  it('әр қатенің түсінікті сөзі мен орысшасы бар', () => {
    const errs = [native('ERR_GOOGLE_NO_ACCOUNT'), native('ERR_GOOGLE_UNAVAILABLE'), native('ERR_GOOGLE_FAILED'), new Error('x'), new ApiError(503, 'google_disabled', {}), new ApiError(401, 'bad_token', {}), new NetworkError()];
    const keys = errs.map((e) => googleError(e).key);
    expect(new Set(keys).size).toBe(5);
    for (const k of keys) expect(RU[k]).toBeTruthy();
  });
});
