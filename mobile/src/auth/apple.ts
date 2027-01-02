// Apple арқылы кіру (iOS): expo-apple-authentication → бір реттік ID токені → POST /v1/auth/apple.
// Nonce: Apple-ға sha256(nonce) жіберіледі, серверге түпнұсқа nonce — backend/src/auth/oidc.ts екеуін де тексереді (claims.nonce === sha256hex(nonce)).
// Apple аты-жөнін тек БІРІНШІ кіруде береді (токенде жоқ) — бар болса бірге жібереміз.
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { ApiError, NetworkError } from '@/api';
import { appleSignIn, linkApple, otpError, useAppConfig, type AppleToken } from '@/auth/api';
import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { prefs } from '@/lib/prefs';
import { useToast } from '@/ui/feedback/Feedback';

const FAILED = 'Apple арқылы кіру мүмкін болмады. Қайта көріңіз не Telegram арқылы кіріңіз';
const UNAVAILABLE = 'Бұл құрылғыда Apple арқылы кіру қолжетімсіз. Telegram арқылы кіріңіз';

const CANCEL_CODES = new Set(['ERR_REQUEST_CANCELED', 'ERR_CANCELED']);

export function appleError(e: unknown, link = false): { key: string; vals?: unknown[] } {
  if (e instanceof ApiError) {
    if (link && e.code === 'identity_in_use') return { key: 'Бұл Apple аккаунты басқа Medeo аккаунтына байланған. Аккаунттар біріктірілмейді' };
    return e.code === 'apple_disabled' ? { key: FAILED } : otpError(e);
  }
  if (e instanceof NetworkError) return otpError(e);
  const code = (e as { code?: string } | null)?.code ?? '';
  if (code === 'ERR_REQUEST_NOT_HANDLED' || code === 'ERR_APPLE_UNAVAILABLE') return { key: UNAVAILABLE };
  return { key: FAILED };
}

/** Apple кіру терезесі (iOS). Клиент жауып тастаса — null (қате емес). */
export async function askApple(): Promise<AppleToken | null> {
  const nonce = Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  try {
    const cred = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashed,
    });
    if (!cred.identityToken) throw Object.assign(new Error('ERR_APPLE_FAILED'), { code: 'ERR_APPLE_FAILED' });
    const firstName = cred.fullName?.givenName?.trim().slice(0, 60) || undefined;
    const lastName = cred.fullName?.familyName?.trim().slice(0, 60) || undefined;
    return { idToken: cred.identityToken, nonce, ...(firstName ? { firstName } : null), ...(lastName ? { lastName } : null) };
  } catch (e) {
    if (CANCEL_CODES.has((e as { code?: string } | null)?.code ?? '')) return null;
    throw e;
  }
}

let cachedAvailable: boolean | null = null;
/** Тесттер арасында кэшті тазалау */
export const resetAppleCache = () => { cachedAvailable = null; };

/** ready — батырманы көрсетуге болады (iOS, жүйелік Sign in with Apple қолжетімді, серверде APPLE_CLIENT_IDS қосулы) */
export function useApple() {
  const auth = useAppConfig().data?.auth;
  const [avail, setAvail] = useState<boolean>(() => (Platform.OS === 'ios' ? cachedAvailable === true : false));
  useEffect(() => {
    if (Platform.OS !== 'ios' || cachedAvailable !== null) return;
    let alive = true;
    AppleAuthentication.isAvailableAsync()
      .then((ok) => { cachedAvailable = Boolean(ok); if (alive) setAvail(cachedAvailable); })
      .catch(() => { cachedAvailable = false; if (alive) setAvail(false); });
    return () => { alive = false; };
  }, []);

  const enabled = Platform.OS === 'ios' && avail && Boolean(auth?.apple);
  const { signIn } = useAuth();
  const { t, tt } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (link: boolean, submit: (a: AppleToken) => Promise<void>, onInUse?: (info: { mergeable: boolean; ticket: string | null }) => void) => {
    if (!enabled || busy) return;
    setBusy(true);
    try {
      const a = await askApple();
      if (a) { await submit(a); haptic.success(); }
    } catch (e) {
      if (link && onInUse && e instanceof ApiError && e.code === 'identity_in_use') {
        onInUse({ mergeable: Boolean(e.data?.mergeable), ticket: typeof e.data?.ticket === 'string' ? e.data.ticket : null });
        haptic.error();
        return;
      }
      const m = appleError(e, link);
      toast(m.vals ? tt(m.key, m.vals) : t(m.key), 'error'); haptic.error();
    } finally { setBusy(false); }
  }, [enabled, busy, t, tt, toast]);

  const login = useCallback((after: () => void) => run(false, async (a) => {
    const r = await appleSignIn(a);
    const hadAccount = (await prefs.get('hadAccount')) === '1';
    await signIn(r.session, r.user);
    after();
    if (r.isNew && hadAccount) toast(t('Бұл жаңа аккаунт. Бұрынғы пакеттеріңіз алдыңғы кіру тәсіліндегі аккаунтта тұр'), 'info');
  }), [run, signIn, t, toast]);

  const link = useCallback((onLinked: () => void, onInUse?: (info: { mergeable: boolean; ticket: string | null }) => void) => run(true, async (a) => {
    await linkApple(a);
    onLinked();
    toast(t('Apple байланды'));
  }, onInUse), [run, t, toast]);

  const verify = useCallback(async (): Promise<AppleToken | null> => {
    if (!enabled || busy) return null;
    setBusy(true);
    try { return await askApple(); }
    finally { setBusy(false); }
  }, [enabled, busy]);

  return { ready: enabled, busy, login, link, verify };
}
