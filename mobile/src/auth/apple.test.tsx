// Apple арқылы кіру (iOS): expo-apple-authentication → sha256(nonce) Apple-ға, түпнұсқа nonce серверге → кіру, байлау, PIN растау, қателер.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { ApiError, NetworkError } from '@/api';
import { EN } from '@/i18n/en';
import { RU } from '@/i18n/ru';
import { appleError, resetAppleCache, useApple } from './apple';

const mockAvailable = jest.fn<Promise<boolean>, []>();
const mockAppleSignIn = jest.fn();
const mockAuth: { apple: boolean } = { apple: true };
const mockApi = { signIn: jest.fn(), link: jest.fn() };
const mockSignIn = jest.fn(() => Promise.resolve());
const mockToast = jest.fn();
const mockAfter = jest.fn();
let mockHad: string | null = null;

jest.mock('expo-apple-authentication', () => ({
  isAvailableAsync: () => mockAvailable(),
  signInAsync: (...a: unknown[]) => mockAppleSignIn(...a),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
  digestStringAsync: (_alg: string, s: string) => Promise.resolve(`sha256:${s}`),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));
jest.mock('@/auth/api', () => ({
  ...jest.requireActual('@/auth/api'),
  useAppConfig: () => ({ data: { auth: mockAuth } }),
  appleSignIn: (...a: unknown[]) => mockApi.signIn(...a),
  linkApple: (...a: unknown[]) => mockApi.link(...a),
}));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ signIn: mockSignIn }) }));
jest.mock('@/i18n', () => ({ useT: () => ({ t: (s: string) => s, tt: (s: string) => s }) }));
jest.mock('@/lib/haptics', () => ({ haptic: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/lib/prefs', () => ({ prefs: { get: () => Promise.resolve(mockHad) } }));
jest.mock('@/ui/feedback/Feedback', () => ({ useToast: () => mockToast }));

const NONCE = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const errCode = (code: string) => Object.assign(new Error(code), { code });
const setOS = (os: 'ios' | 'android' | 'web') => { Object.defineProperty(Platform, 'OS', { value: os, configurable: true }); };
const hook = async () => (await renderHook(() => useApple())).result;

describe('Apple арқылы кіру (iOS)', () => {
  const origOS = Platform.OS;
  beforeEach(() => {
    jest.clearAllMocks();
    resetAppleCache();
    setOS('ios');
    mockAuth.apple = true;
    mockHad = null;
    mockAvailable.mockResolvedValue(true);
    mockAppleSignIn.mockResolvedValue({ identityToken: 'a.b.c', fullName: { givenName: 'Айгерім', familyName: 'Сәтбаева' } });
    mockApi.signIn.mockResolvedValue({ session: 'S', user: 'U', isNew: false });
    mockApi.link.mockResolvedValue({ ok: true });
  });
  afterAll(() => { setOS(origOS as 'ios' | 'android' | 'web'); });

  it('батырма тек iOS, жүйе қолжетімді және сервер рұқсаты үшеуі де болғанда ғана', async () => {
    const h = await hook();
    await waitFor(() => expect(h.current.ready).toBe(true));

    mockAuth.apple = false;
    const hOff = await hook();
    expect(hOff.current.ready).toBe(false);

    mockAuth.apple = true;
    resetAppleCache();
    mockAvailable.mockResolvedValue(false);
    const hNoAvail = await hook();
    await waitFor(() => expect(mockAvailable).toHaveBeenCalled());
    expect(hNoAvail.current.ready).toBe(false);

    resetAppleCache();
    mockAvailable.mockResolvedValue(true);
    setOS('android');
    const hAndroid = await hook();
    expect(hAndroid.current.ready).toBe(false);
  });

  it('кіреді: Apple-ға sha256(nonce), серверге түпнұсқа nonce пен аты-жөні барады', async () => {
    const h = await hook();
    await waitFor(() => expect(h.current.ready).toBe(true));
    await act(() => h.current.login(mockAfter));
    expect(mockAppleSignIn).toHaveBeenCalledWith({ requestedScopes: [0, 1], nonce: `sha256:${NONCE}` });
    expect(mockApi.signIn).toHaveBeenCalledWith({ idToken: 'a.b.c', nonce: NONCE, firstName: 'Айгерім', lastName: 'Сәтбаева' });
    expect(mockSignIn).toHaveBeenCalledWith('S', 'U');
    expect(mockAfter).toHaveBeenCalledTimes(1);
    expect(mockToast).not.toHaveBeenCalled();
    expect(h.current.busy).toBe(false);
  });

  it('терезені жауып тастаса — үнсіз, сервер шақырылмайды', async () => {
    mockAppleSignIn.mockRejectedValue(errCode('ERR_REQUEST_CANCELED'));
    const h = await hook();
    await waitFor(() => expect(h.current.ready).toBe(true));
    await act(() => h.current.login(mockAfter));
    expect(mockApi.signIn).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
    expect(h.current.busy).toBe(false);
  });

  it('бұрын кірген телефонда жаңа аккаунт ашылса — ескертеді', async () => {
    mockApi.signIn.mockResolvedValue({ session: 'S', user: 'U', isNew: true });
    mockHad = '1';
    const h = await hook();
    await waitFor(() => expect(h.current.ready).toBe(true));
    await act(() => h.current.login(mockAfter));
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('Бұл жаңа аккаунт'), 'info');
  });

  it('профильден байлау: сәтті және басқа аккаунтта болғанда біріктіру парағына береді', async () => {
    const linked = jest.fn();
    const onInUse = jest.fn();
    const h = await hook();
    await waitFor(() => expect(h.current.ready).toBe(true));
    await act(() => h.current.link(linked, onInUse));
    expect(mockApi.link).toHaveBeenCalledWith({ idToken: 'a.b.c', nonce: NONCE, firstName: 'Айгерім', lastName: 'Сәтбаева' });
    expect(linked).toHaveBeenCalledTimes(1);

    mockApi.link.mockRejectedValue(new ApiError(409, 'identity_in_use', { mergeable: true, ticket: 'T1' }));
    await act(() => h.current.link(linked, onInUse));
    expect(onInUse).toHaveBeenCalledWith({ mergeable: true, ticket: 'T1' });
  });

  it('PIN қалпына келтіруде verify() idToken мен nonce қайтарады', async () => {
    mockAppleSignIn.mockResolvedValue({ identityToken: 'a.b.c', fullName: null });
    const h = await hook();
    await waitFor(() => expect(h.current.ready).toBe(true));
    let res: unknown;
    await act(async () => { res = await h.current.verify(); });
    expect(res).toEqual({ idToken: 'a.b.c', nonce: NONCE });
  });

  it('әр қатенің орысша және ағылшынша аудармасы бар', () => {
    const errs = [
      errCode('ERR_REQUEST_NOT_HANDLED'),
      errCode('ERR_APPLE_FAILED'),
      new ApiError(503, 'apple_disabled', {}),
      new ApiError(401, 'bad_token', {}),
      new NetworkError(),
    ];
    const keys = [...errs.map((e) => appleError(e).key), appleError(new ApiError(409, 'identity_in_use', {}), true).key];
    for (const k of keys) {
      expect(RU[k]).toBeTruthy();
      expect(EN[k]).toBeTruthy();
    }
  });
});
