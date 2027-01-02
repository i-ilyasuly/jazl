// Telegram-ның ресми кіруі: PKCE, Telegram терезесі не браузер, оралған код → id_token, байлау, қате мен қайта бастау.
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { createHash } from 'node:crypto';

import TelegramReturn from '@/app/(auth)/tglogin';
import { redirectSystemPath } from '@/app/+native-intent';
import { ApiError } from '@/api';
import { finishTelegram, startTelegram, useTelegram } from './telegramLogin';

const CFG = { clientId: '7700112233', redirectUri: 'https://app77-login.tg.dev/tglogin' };
const mockStore = new Map<string, string>();
const mockOpen = jest.fn(), mockBrowser = jest.fn(async () => undefined), mockDismiss = jest.fn(async () => undefined), mockPush = jest.fn(), mockReplace = jest.fn(), mockBack = jest.fn();
const mockApi = { oidc: jest.fn(), link: jest.fn(), resetPin: jest.fn() };
const mockDropBio = jest.fn(async () => undefined), mockClearPin = jest.fn();
const mockAuth = { onboarded: true, signIn: jest.fn(async () => undefined), finishOnboarding: jest.fn(async () => undefined), updateMe: jest.fn(async () => undefined) };
const mockAfter = jest.fn(), mockToast = jest.fn();
let mockParams: Record<string, string> = {}, mockCfg: unknown = CFG, mockHost: string | null = 'app77-login.tg.dev';
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(n).fill(171), CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, CryptoEncoding: { BASE64: 'base64' },
  digestStringAsync: async (_: string, s: string) => jest.requireActual('node:crypto').createHash('sha256').update(s).digest('base64') }));
jest.mock('expo-linking', () => ({ openURL: (...a: unknown[]) => mockOpen(...a) }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (...a: unknown[]) => mockBrowser(...(a as [])), dismissBrowser: () => mockDismiss() }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { get expoConfig() { return { extra: { tgLoginHost: mockHost } }; } } }));
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a), replace: (...a: unknown[]) => mockReplace(...a), back: () => mockBack(), canGoBack: () => true }, useLocalSearchParams: () => mockParams }));
jest.mock('@/lib/prefs', () => ({ prefs: { get: async (k: string) => mockStore.get(k) ?? null, set: async (k: string, v: string) => { mockStore.set(k, v); }, remove: async (k: string) => { mockStore.delete(k); } } }));
jest.mock('@/auth/api', () => ({ otpError: () => ({ key: 'Қате орын алды' }), useAppConfig: () => ({ data: { auth: { telegramLogin: mockCfg } } }), telegramOidc: (...a: unknown[]) => mockApi.oidc(...a), linkTelegramOidc: (...a: unknown[]) => mockApi.link(...a), pinResetTelegramOidc: (...a: unknown[]) => mockApi.resetPin(...a) }));
jest.mock('@/packs/bio', () => ({ dropBio: () => mockDropBio() }));
jest.mock('@/packs/api', () => ({ clearPinToken: () => mockClearPin() }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => mockAuth }));
jest.mock('@/auth/flow', () => ({ afterSignIn: (...a: unknown[]) => mockAfter(...a) }));
jest.mock('@/i18n', () => ({ useT: () => ({ t: (s: string) => s, tt: (s: string) => s }) }));
jest.mock('@/lib/haptics', () => ({ haptic: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/ui/feedback/Feedback', () => ({ useToast: () => mockToast }));
jest.mock('@/theme/ThemeProvider', () => ({ useTheme: () => ({ c: new Proxy({}, { get: () => 'transparent' }), scheme: 'light' }) }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const mockFetch = jest.fn();
const reply = (body: unknown, ok = true) => ({ ok, json: async () => body });
const query = (u: string) => Object.fromEntries(new URL(u).searchParams);
beforeEach(() => {
  jest.clearAllMocks(); mockStore.clear(); mockParams = {}; mockCfg = CFG; mockHost = 'app77-login.tg.dev'; mockAuth.onboarded = true;
  mockOpen.mockResolvedValue(true); mockApi.oidc.mockResolvedValue({ session: 'S', user: 'U' }); mockApi.link.mockResolvedValue({ ok: true }); mockApi.resetPin.mockResolvedValue({ ok: true });
  mockFetch.mockImplementation(async (u: string) => (String(u).includes('/crossapp') ? reply({ url: 'tg://oauth?token=abc' }) : reply({ id_token: 'h.p.s' })));
  global.fetch = mockFetch as never;
});

describe('Telegram-ның ресми кіруі', () => {
  it('Telegram терезесі ашылады: PKCE кілтінің тек хэші, state және nonce кетеді (AUD-014)', async () => {
    await startTelegram(CFG);
    const q = query(mockFetch.mock.calls[0][0]), saved = JSON.parse(mockStore.get('tgLogin')!);
    expect(q).toMatchObject({ client_id: CFG.clientId, redirect_uri: CFG.redirectUri, response_type: 'code', scope: 'openid profile telegram:bot_access', code_challenge_method: 'S256', state: saved.state, nonce: saved.nonce });
    expect(saved.state).toHaveLength(32); expect(saved.nonce).toHaveLength(32);
    expect(q.code_challenge).toBe(createHash('sha256').update(saved.verifier).digest('base64url'));
    expect(mockFetch.mock.calls[0][0]).not.toContain(saved.verifier); expect(saved.verifier.length).toBeGreaterThanOrEqual(43);
    expect(mockOpen).toHaveBeenCalledWith('tg://oauth?token=abc'); expect(mockBrowser).not.toHaveBeenCalled();
  });

  it('Telegram жоқ не бөтен сілтеме келсе — Telegram-ның браузердегі беті', async () => {
    mockOpen.mockRejectedValue(new Error('no app')); await startTelegram(CFG);
    mockFetch.mockResolvedValue(reply({ url: 'https://evil.example/x' })); await startTelegram(CFG);
    mockFetch.mockResolvedValue(reply({ error: 'Unsupported login flow' })); await startTelegram(CFG);
    expect(mockBrowser).toHaveBeenCalledTimes(3); expect(mockOpen).toHaveBeenCalledTimes(1);
    expect((mockBrowser.mock.calls[0] as unknown[])[0]).toMatch(/^https:\/\/oauth\.telegram\.org\/auth\?client_id=7700112233&/);
  });

  it('оралған код id_token-ге ауысады, бөтен state кілтті өшірмейді (AUD-014)', async () => {
    await startTelegram(CFG, { next: '/packs' }); const { verifier, state, nonce } = JSON.parse(mockStore.get('tgLogin')!);
    await expect(finishTelegram({ code: 'fake', state: 'wrong' })).rejects.toMatchObject({ code: 'state' });
    expect(mockStore.get('tgLogin')).toBeTruthy(); // pending сақталды
    expect(await finishTelegram({ code: 'c/1', state })).toEqual({ idToken: 'h.p.s', nonce, link: undefined, pinReset: undefined, next: '/packs' });
    const [u, o] = mockFetch.mock.calls.at(-1)!; expect(u).toBe('https://oauth.telegram.org/token');
    expect(Object.fromEntries(new URLSearchParams(o.body))).toEqual({ grant_type: 'authorization_code', client_id: CFG.clientId, code: 'c/1', redirect_uri: CFG.redirectUri, code_verifier: verifier });
    await expect(finishTelegram({ code: 'c/1', state })).rejects.toMatchObject({ code: 'expired' });
  });

  it('бас тарту — null; ескі кілт пен Telegram қатесі — түсінікті қате', async () => {
    await startTelegram(CFG); const s1 = JSON.parse(mockStore.get('tgLogin')!).state;
    expect(await finishTelegram({ error: 'access_denied', state: s1 })).toBeNull();
    await startTelegram(CFG); const saved = JSON.parse(mockStore.get('tgLogin')!);
    mockStore.set('tgLogin', JSON.stringify({ ...saved, at: Date.now() - 16 * 60_000 }));
    await expect(finishTelegram({ code: 'x', state: saved.state })).rejects.toMatchObject({ code: 'expired' });
    await startTelegram(CFG); const s2 = JSON.parse(mockStore.get('tgLogin')!).state;
    mockFetch.mockResolvedValue(reply({ error: 'invalid_grant' }, false));
    await expect(finishTelegram({ code: 'x', state: s2 })).rejects.toMatchObject({ code: 'failed' });
    mockStore.set('tgLogin', '{broken-json'); await expect(finishTelegram({ code: 'x' })).rejects.toMatchObject({ code: 'expired' });
  });

  it('қайту сілтемесі тек Telegram доменінен қабылданады', () => {
    const go = (path: string) => redirectSystemPath({ path, initial: false });
    expect(go('https://app77-login.tg.dev/tglogin?code=a%2Fb')).toBe('/tglogin?code=a%2Fb');
    expect(go('https://app77-login.tg.dev.evil.kz/tglogin?code=a')).not.toMatch(/^\/tglogin/);
    expect(go('medeo://pay/1')).toBe('medeo://pay/1');
  });

  it('ресми жол сервер мен жинақ сәйкескенде ғана; әйтпесе бот арқылы растау', async () => {
    const h = async () => (await renderHook(() => useTelegram())).result;
    let r = await h(); await act(() => r.current.login()); expect(r.current.official).toBe(true); expect(mockOpen).toHaveBeenCalled(); expect(mockPush).not.toHaveBeenCalled();
    mockHost = null; r = await h(); await act(() => r.current.login('/packs')); expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/telegram', params: { next: '/packs' } });
    mockHost = 'app77-login.tg.dev'; mockCfg = null; r = await h(); await act(() => r.current.login()); expect(mockPush).toHaveBeenLastCalledWith('/telegram');
    await act(async () => { expect(await r.current.resetPin()).toBe(false); });
  });
});

describe('Telegram-нан оралу беті', () => {
  it('Android: терезені жабу әрекеті жоқ (undefined) — бет құламайды, клиент кіреді', async () => {
    mockDismiss.mockReturnValueOnce(undefined as unknown as Promise<undefined>);
    await startTelegram(CFG, { next: '/packs' }); const { state } = JSON.parse(mockStore.get('tgLogin')!);
    mockParams = { code: 'c0', state };
    await render(<TelegramReturn />); await waitFor(() => expect(mockAfter).toHaveBeenCalledWith('/packs'));
    mockAfter.mockClear(); mockApi.oidc.mockClear(); mockAuth.signIn.mockClear();
  });
  it('кіреді: бұрынғы клиент — тұрған жеріне, жаңа клиент — сәлемдесуді аяқтап, Басты бетке', async () => {
    await startTelegram(CFG, { next: '/packs' }); const s1 = JSON.parse(mockStore.get('tgLogin')!);
    mockParams = { code: 'c1', state: s1.state };
    await render(<TelegramReturn />); await waitFor(() => expect(mockAfter).toHaveBeenCalledWith('/packs'));
    expect(mockDismiss).toHaveBeenCalled(); expect(mockApi.oidc).toHaveBeenCalledWith('h.p.s', s1.nonce); expect(mockAuth.signIn).toHaveBeenCalledWith('S', 'U');
    mockAuth.onboarded = false; await startTelegram(CFG); const s2 = JSON.parse(mockStore.get('tgLogin')!);
    mockParams = { code: 'c2', state: s2.state };
    await render(<TelegramReturn />); await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/')); expect(mockAuth.finishOnboarding).toHaveBeenCalledTimes(1);
  });

  it('бөтен state келсе pending кілт сақталып, шын қайту сәтті кіреді (AUD-014)', async () => {
    await startTelegram(CFG, { next: '/packs' }); const saved = JSON.parse(mockStore.get('tgLogin')!);
    mockParams = { code: 'fake', state: 'evil' };
    const v = await render(<TelegramReturn />);
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockStore.get('tgLogin')).toBeTruthy();
    expect(mockApi.oidc).not.toHaveBeenCalled();
    mockParams = { code: 'real', state: saved.state };
    await v.rerender(<TelegramReturn />);
    await waitFor(() => expect(mockApi.oidc).toHaveBeenCalledWith('h.p.s', saved.nonce));
  });

  it('профильден байлау; mergeable=false болса — біріктірілмейді; «Қайта көру» қайта байлайды', async () => {
    await startTelegram(CFG, { link: true }); const s1 = JSON.parse(mockStore.get('tgLogin')!);
    mockParams = { code: 'c3', state: s1.state }; mockApi.link.mockRejectedValueOnce(new ApiError(409, 'identity_in_use', { mergeable: false }));
    const v = await render(<TelegramReturn />);
    await screen.findByText('Бұл Telegram басқа Medeo аккаунтына байланған. Аккаунттар біріктірілмейді'); expect(mockApi.oidc).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('tg-retry')); await waitFor(() => expect(JSON.parse(mockStore.get('tgLogin')!)).toMatchObject({ link: true }));
    const s2 = JSON.parse(mockStore.get('tgLogin')!);
    mockParams = { code: 'c4', state: s2.state }; await v.rerender(<TelegramReturn />);
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Telegram байланды')); expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('mergeable=true болса қарама-қайшы «біріктірілмейді» мәтіні шықпайды', async () => {
    await startTelegram(CFG, { link: true }); const { state } = JSON.parse(mockStore.get('tgLogin')!);
    mockParams = { code: 'cm', state }; mockApi.link.mockRejectedValueOnce(new ApiError(409, 'identity_in_use', { mergeable: true, ticket: 'tkt.1' }));
    await render(<TelegramReturn />);
    await screen.findByText('Бұл Telegram басқа Medeo аккаунтына байланған');
    expect(screen.queryByText(/біріктірілмейді/)).toBeNull();
  });

  it('PIN қалпына келтіру: pinResetTelegramOidc nonce-пен шақырып, биометрия мен PIN токенін тазалайды', async () => {
    await startTelegram(CFG, { pinReset: true }); const { state, nonce } = JSON.parse(mockStore.get('tgLogin')!);
    mockParams = { code: 'pr1', state };
    await render(<TelegramReturn />);
    await waitFor(() => expect(mockApi.resetPin).toHaveBeenCalledWith('h.p.s', nonce));
    expect(mockDropBio).toHaveBeenCalled(); expect(mockClearPin).toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith('PIN-код тасталды. Қаласаңыз, Қауіпсіздік бөлімінде жаңасын қоя аласыз');
    expect(mockBack).toHaveBeenCalled();
  });

  it('wrong_account және telegram_mismatch түсінікті хабар көрсетеді', async () => {
    await startTelegram(CFG, { pinReset: true }); const s1 = JSON.parse(mockStore.get('tgLogin')!);
    mockParams = { code: 'wa1', state: s1.state }; mockApi.resetPin.mockRejectedValueOnce(new ApiError(403, 'wrong_account'));
    await render(<TelegramReturn />);
    await screen.findByText('Бұл басқа Medeo аккаунтына тиесілі. Осы аккаунтыңызбен растаңыз');
    await startTelegram(CFG, { link: true }); const s2 = JSON.parse(mockStore.get('tgLogin')!);
    mockParams = { code: 'tm1', state: s2.state }; mockApi.link.mockRejectedValueOnce(new ApiError(409, 'telegram_mismatch'));
    await render(<TelegramReturn />);
    await screen.findByText('Бұл аккаунтқа басқа Telegram байланған');
  });

  it('кілті жоқ сілтеме (ескі не бөтен) — қатесі экранда қалады, күтіп тұрып қалмайды', async () => {
    mockParams = { code: 'old' }; await render(<TelegramReturn />);
    await screen.findByText('Кіру уақыты өтті. Қайта басып көріңіз'); await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.getByTestId('tg-retry')).toBeTruthy(); expect(screen.queryByText('Кіріп жатырсыз…')).toBeNull();
  });

  it('бас тартса — үнсіз қайтады', async () => {
    await startTelegram(CFG); const { state } = JSON.parse(mockStore.get('tgLogin')!);
    mockParams = { error: 'access_denied', state };
    await render(<TelegramReturn />); await waitFor(() => expect(mockBack).toHaveBeenCalled()); expect(screen.queryByTestId('tg-retry')).toBeNull();
  });
});
