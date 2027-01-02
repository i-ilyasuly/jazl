// Google арқылы кіру:
//  • Android: жүйелік Credential Manager (modules/medeo-google) → Web клиент ID + nonce → idToken.
//  • iOS: ресми OAuth 2.0 + PKCE (RFC 8252) — ASWebAuthenticationSession (expo-web-browser) → iOS клиент ID + reversed scheme → oauth2.googleapis.com/token → idToken.
// Екі платформада да idToken + nonce серверге барады (POST /v1/auth/google; сервер қолтаңбасын, aud пен nonce-ты тексереді).
// Клиент ID-лер серверден келеді (/v1/app/config → googleClientId / googleIosClientId): баптау қойылса, батырма жаңа жинақсыз-ақ қосылады.
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';

import { nativeGoogle } from '../../modules/medeo-google';
import { ApiError, NetworkError } from '@/api';
import { googleSignIn, linkGoogle, otpError, useAppConfig, type GoogleToken } from '@/auth/api';
import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { prefs } from '@/lib/prefs';
import { useToast } from '@/ui/feedback/Feedback';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

const NATIVE_ERR: Record<string, string> = {
  ERR_GOOGLE_NO_ACCOUNT: 'Телефонда Google аккаунты табылмады. Баптаулардан қосып, қайта көріңіз',
  ERR_GOOGLE_UNAVAILABLE: 'Бұл телефонда Google қызметі жоқ. Telegram арқылы кіріңіз',
};
const FAILED = 'Google арқылы кіру мүмкін болмады. Қайта көріңіз не Telegram арқылы кіріңіз';

const hex = (n: number) => Array.from(Crypto.getRandomBytes(n), (b) => b.toString(16).padStart(2, '0')).join('');
const form = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
const err = (code: string) => Object.assign(new Error(code), { code });

/** Google iOS OAuth қайту сілтемесі: <id>.apps.googleusercontent.com → com.googleusercontent.apps.<id>:/oauth2redirect/google */
export function iosRedirectUri(iosClientId: string): string {
  return `${iosClientId.split('.').reverse().join('.')}:/oauth2redirect/google`;
}

export function googleError(e: unknown, link = false): { key: string; vals?: unknown[] } {
  if (e instanceof ApiError) {
    if (link && e.code === 'identity_in_use') return { key: 'Бұл Google аккаунты басқа Medeo аккаунтына байланған. Аккаунттар біріктірілмейді' };
    return e.code === 'google_disabled' ? { key: FAILED } : otpError(e);
  }
  if (e instanceof NetworkError) return otpError(e);
  return { key: NATIVE_ERR[(e as { code?: string } | null)?.code ?? ''] ?? FAILED };
}

/** Android: жүйелік Google терезесі. Клиент жауып тастаса — null (қате емес). */
export async function askGoogle(clientId: string): Promise<GoogleToken | null> {
  const nonce = Crypto.randomUUID();
  try { return { idToken: await nativeGoogle!.idToken(clientId, nonce), nonce }; } catch (e) {
    if ((e as { code?: string }).code === 'ERR_GOOGLE_CANCELLED') return null;
    throw e;
  }
}

/** iOS: Google OAuth 2.0 + PKCE (ASWebAuthenticationSession). Клиент жауып тастаса — null (қате емес). */
export async function askGoogleIos(iosClientId: string): Promise<GoogleToken | null> {
  const verifier = hex(32);
  const state = hex(16);
  const nonce = Crypto.randomUUID();
  const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 });
  const challenge = hash.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const redirectUri = iosRedirectUri(iosClientId);
  const authUrl = `${AUTH_URL}?${form({
    client_id: iosClientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    nonce,
    prompt: 'select_account',
  })}`;
  const res = await WebBrowser.openAuthSessionAsync(authUrl, redirectUri);
  if (res.type === 'cancel' || res.type === 'dismiss') return null;
  if (res.type !== 'success' || !res.url) throw err('ERR_GOOGLE_FAILED');
  const q = res.url.split('?')[1]?.split('#')[0] ?? '';
  const params = new URLSearchParams(q);
  const oauthErr = params.get('error');
  if (oauthErr) {
    if (/access_denied|cancel/i.test(oauthErr)) return null;
    throw err('ERR_GOOGLE_FAILED');
  }
  const code = params.get('code');
  if (!code || params.get('state') !== state) throw err('ERR_GOOGLE_FAILED');
  const r = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form({ grant_type: 'authorization_code', client_id: iosClientId, code, redirect_uri: redirectUri, code_verifier: verifier }),
  }).catch(() => null);
  const j = r?.ok ? ((await r.json().catch(() => null)) as { id_token?: string } | null) : null;
  if (!j?.id_token) throw err('ERR_GOOGLE_FAILED');
  return { idToken: j.id_token, nonce };
}

/** ready — батырманы көрсетуге болады (Android-та модуль + Web клиент ID, iOS-та iOS клиент ID) */
export function useGoogle() {
  const auth = useAppConfig().data?.auth;
  const ios = Platform.OS === 'ios';
  const clientId = auth?.google
    ? (ios ? auth.googleIosClientId ?? null : nativeGoogle ? auth.googleClientId ?? null : null)
    : null;
  const { signIn } = useAuth();
  const { t, tt } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const ask = useCallback((id: string) => (ios ? askGoogleIos(id) : askGoogle(id)), [ios]);

  const run = useCallback(async (link: boolean, submit: (g: GoogleToken) => Promise<void>, onInUse?: (info: { mergeable: boolean; ticket: string | null }) => void) => {
    if (!clientId || busy) return;
    setBusy(true);
    try {
      const g = await ask(clientId);
      if (g) { await submit(g); haptic.success(); }
    } catch (e) {
      if (link && onInUse && e instanceof ApiError && e.code === 'identity_in_use') {
        onInUse({ mergeable: Boolean(e.data?.mergeable), ticket: typeof e.data?.ticket === 'string' ? e.data.ticket : null });
        haptic.error();
        return;
      }
      const m = googleError(e, link);
      toast(m.vals ? tt(m.key, m.vals) : t(m.key), 'error'); haptic.error();
    } finally { setBusy(false); }
  }, [clientId, busy, ask, t, tt, toast]);

  const login = useCallback((after: () => void) => run(false, async (g) => {
    const r = await googleSignIn(g);
    const hadAccount = (await prefs.get('hadAccount')) === '1';
    await signIn(r.session, r.user);
    after();
    // Осы телефонда бұрын басқа жолмен кірген адам Google-мен жаңа аккаунт ашып алды: пакеттері жоғалған жоқ, ескі аккаунтында тұр
    if (r.isNew && hadAccount) toast(t('Бұл жаңа аккаунт. Бұрынғы пакеттеріңіз алдыңғы кіру тәсіліндегі аккаунтта тұр'), 'info');
  }), [run, signIn, t, toast]);

  const link = useCallback((onLinked: () => void, onInUse?: (info: { mergeable: boolean; ticket: string | null }) => void) => run(true, async (g) => {
    await linkGoogle(g);
    onLinked();
    toast(t('Google байланды'));
  }, onInUse), [run, t, toast]);

  const verify = useCallback(async (): Promise<GoogleToken | null> => {
    if (!clientId || busy) return null;
    setBusy(true);
    try { return await ask(clientId); }
    finally { setBusy(false); }
  }, [clientId, busy, ask]);

  return { ready: Boolean(clientId), busy, login, link, verify };
}
