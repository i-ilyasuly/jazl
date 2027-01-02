// Google арқылы кіру: Android терезесі + iOS PKCE (ASWebAuthenticationSession) → токен мен nonce серверге → кіру, байлау, қателер.
import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { ApiError, NetworkError } from '@/api';
import { RU } from '@/i18n/ru';
import { googleError, iosRedirectUri, useGoogle } from './google';

const mockIdToken = jest.fn();
const mockAuthSession = jest.fn();
const mockModule = { on: true };
const mockAuth: { google: boolean; googleClientId?: string | null; googleIosClientId?: string | null } = {
  google: true,
  googleClientId: 'web.apps',
  googleIosClientId: '123-ios.apps.googleusercontent.com',
};
const mockApi = { signIn: jest.fn(), link: jest.fn() };
const mockSignIn = jest.fn(() => Promise.resolve());
const mockToast = jest.fn();
const mockAfter = jest.fn();
let mockHad: string | null = null;
jest.mock('../../modules/medeo-google', () => ({ get nativeGoogle() { return mockModule.on ? { idToken: (...a: unknown[]) => mockIdToken(...a) } : null; } }));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: (...a: unknown[]) => mockAuthSession(...a) }));
jest.mock('expo-crypto', () => ({
  randomUUID: () => '11111111-2222-4333-8444-555555555555',
  getRandomBytes: (n: number) => new Uint8Array(n).fill(0xab),
  digestStringAsync: () => Promise.resolve('abc+def/ghi='),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { BASE64: 'base64' },
}));
jest.mock('@/auth/api', () => ({ ...jest.requireActual('@/auth/api'), useAppConfig: () => ({ data: { auth: mockAuth } }), googleSignIn: (...a: unknown[]) => mockApi.signIn(...a), linkGoogle: (...a: unknown[]) => mockApi.link(...a) }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ signIn: mockSignIn }) }));
jest.mock('@/i18n', () => ({ useT: () => ({ t: (s: string) => s, tt: (s: string) => s }) }));
jest.mock('@/lib/haptics', () => ({ haptic: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/lib/prefs', () => ({ prefs: { get: () => Promise.resolve(mockHad) } }));
jest.mock('@/ui/feedback/Feedback', () => ({ useToast: () => mockToast }));

const TOKEN = { idToken: 'h.p.s', nonce: '11111111-2222-4333-8444-555555555555' };
const native = (code: string) => Object.assign(new Error(code), { code });
const setOS = (os: 'ios' | 'android' | 'web') => { Object.defineProperty(Platform, 'OS', { value: os, configurable: true }); };
const hook = async () => (await renderHook(() => useGoogle())).result;

describe('Google арқылы кіру', () => {
  const origOS = Platform.OS;
  const origFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    setOS('android');
    Object.assign(mockAuth, { google: true, googleClientId: 'web.apps', googleIosClientId: '123-ios.apps.googleusercontent.com' });
    mockModule.on = true; mockHad = null;
    mockIdToken.mockResolvedValue('h.p.s');
    mockApi.signIn.mockResolvedValue({ session: 'S', user: 'U', isNew: false });
    mockApi.link.mockResolvedValue({ ok: true });
  });
  afterEach(() => { global.fetch = origFetch; });
  afterAll(() => { setOS(origOS as 'ios' | 'android' | 'web'); });

  it('батырма: Android-та модуль + Web ID, iOS-та iOS клиент ID болғанда ғана', async () => {
    expect((await hook()).current.ready).toBe(true);
    mockAuth.googleClientId = undefined; expect((await hook()).current.ready).toBe(false);
    Object.assign(mockAuth, { google: false, googleClientId: 'web.apps' }); expect((await hook()).current.ready).toBe(false);
    mockAuth.google = true; mockModule.on = false; expect((await hook()).current.ready).toBe(false); // ескі APK
    setOS('ios');
    expect((await hook()).current.ready).toBe(true); // iOS: nativeGoogle жоқ болса да PKCE арқылы дайын
    mockAuth.googleIosClientId = null;
    expect((await hook()).current.ready).toBe(false);
  });

  it('Android: терезедегі nonce серверге де сол күйі барады, соңында шақырған бетке хабар береді', async () => {
    const h = await hook();
    await act(() => h.current.login(mockAfter));
    expect(mockIdToken).toHaveBeenCalledWith('web.apps', TOKEN.nonce);
    expect(mockApi.signIn).toHaveBeenCalledWith(TOKEN);
    expect(mockSignIn).toHaveBeenCalledWith('S', 'U');
    expect(mockAfter).toHaveBeenCalledTimes(1);
    expect(mockToast).not.toHaveBeenCalled();
    expect(h.current.busy).toBe(false);
  });

  it('iOS: PKCE терезесін reversed scheme арқылы ашады, кодты id_token-ге ауыстырып кіреді', async () => {
    setOS('ios');
    mockModule.on = false;
    const redirect = iosRedirectUri('123-ios.apps.googleusercontent.com');
    expect(redirect).toBe('com.googleusercontent.apps.123-ios:/oauth2redirect/google');
    const state = 'ab'.repeat(16);
    mockAuthSession.mockResolvedValue({ type: 'success', url: `${redirect}?code=AUTH_CODE&state=${state}` });
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ id_token: 'ios.jwt.sig' }) }) as unknown as typeof fetch;

    const h = await hook();
    await act(() => h.current.login(mockAfter));
    expect(mockAuthSession).toHaveBeenCalledWith(expect.stringContaining('client_id=123-ios.apps.googleusercontent.com'), redirect);
    expect(mockAuthSession.mock.calls[0][0]).toContain('code_challenge=abc-def_ghi');
    expect(mockAuthSession.mock.calls[0][0]).toContain(`nonce=${TOKEN.nonce}`);
    expect(global.fetch).toHaveBeenCalledWith('https://oauth2.googleapis.com/token', expect.objectContaining({ method: 'POST' }));
    expect(mockApi.signIn).toHaveBeenCalledWith({ idToken: 'ios.jwt.sig', nonce: TOKEN.nonce });
    expect(mockSignIn).toHaveBeenCalledWith('S', 'U');
    expect(mockAfter).toHaveBeenCalledTimes(1);
  });

  it('iOS: қолданушы терезені жапса — үнсіз; state сәйкес келмесе — қате', async () => {
    setOS('ios');
    mockModule.on = false;
    mockAuthSession.mockResolvedValue({ type: 'cancel' });
    const h = await hook();
    await act(() => h.current.login(mockAfter));
    expect(mockApi.signIn).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();

    mockAuthSession.mockResolvedValue({ type: 'success', url: 'com.googleusercontent.apps.123-ios:/oauth2redirect/google?code=X&state=WRONG' });
    await act(() => h.current.login(mockAfter));
    expect(mockApi.signIn).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('Google арқылы кіру мүмкін болмады'), 'error');
  });

  it('терезені жауып тастаса — үнсіз, сервер шақырылмайды', async () => {
    mockIdToken.mockRejectedValue(native('ERR_GOOGLE_CANCELLED'));
    const h = await hook();
    await act(() => h.current.login(mockAfter));
    expect(mockApi.signIn).not.toHaveBeenCalled(); expect(mockToast).not.toHaveBeenCalled(); expect(h.current.busy).toBe(false);
  });

  it('бұрын кірген телефонда жаңа аккаунт ашылса — ескертеді; алғаш кіргенге ескерту жоқ', async () => {
    mockApi.signIn.mockResolvedValue({ session: 'S', user: 'U', isNew: true });
    const h = await hook();
    await act(() => h.current.login(mockAfter));
    expect(mockToast).not.toHaveBeenCalled();
    mockHad = '1';
    await act(() => h.current.login(mockAfter));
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
