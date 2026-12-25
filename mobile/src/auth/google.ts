// Google арқылы кіру: Google терезесі (modules/medeo-google) → бір реттік ID токені → POST /v1/auth/google (сервер қолтаңбасын, aud пен nonce-ты тексереді).
// Клиент ID серверден келеді (/v1/app/config → auth.googleClientId): GOOGLE_CLIENT_IDS қойылса, батырма жаңа APK-сыз қосылады.
import * as Crypto from 'expo-crypto';
import { useCallback, useState } from 'react';

import { nativeGoogle } from '../../modules/medeo-google';
import { ApiError, NetworkError } from '@/api';
import { googleSignIn, linkGoogle, otpError, useAppConfig, type GoogleToken } from '@/auth/api';
import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { prefs } from '@/lib/prefs';
import { useToast } from '@/ui/Feedback';

const NATIVE_ERR: Record<string, string> = {
  ERR_GOOGLE_NO_ACCOUNT: 'Телефонда Google аккаунты табылмады. Баптаулардан қосып, қайта көріңіз',
  ERR_GOOGLE_UNAVAILABLE: 'Бұл телефонда Google қызметі жоқ. Telegram арқылы кіріңіз',
};
const FAILED = 'Google арқылы кіру мүмкін болмады. Қайта көріңіз не Telegram арқылы кіріңіз';

export function googleError(e: unknown, link = false): { key: string; vals?: unknown[] } {
  if (e instanceof ApiError) {
    if (link && e.code === 'identity_in_use') return { key: 'Бұл Google аккаунты басқа Medeo аккаунтына байланған. Аккаунттар біріктірілмейді' };
    return e.code === 'google_disabled' ? { key: FAILED } : otpError(e);
  }
  if (e instanceof NetworkError) return otpError(e);
  return { key: NATIVE_ERR[(e as { code?: string } | null)?.code ?? ''] ?? FAILED };
}

/** Google терезесі. Клиент жауып тастаса — null (қате емес). */
export async function askGoogle(clientId: string): Promise<GoogleToken | null> {
  const nonce = Crypto.randomUUID();
  try { return { idToken: await nativeGoogle!.idToken(clientId, nonce), nonce }; } catch (e) {
    if ((e as { code?: string }).code === 'ERR_GOOGLE_CANCELLED') return null;
    throw e;
  }
}

/** ready — батырманы көрсетуге болады (телефонда модуль бар, серверде Google қосулы) */
export function useGoogle() {
  const auth = useAppConfig().data?.auth;
  const clientId = nativeGoogle && auth?.google ? auth.googleClientId ?? null : null;
  const { signIn } = useAuth();
  const { t, tt } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (link: boolean, submit: (g: GoogleToken) => Promise<void>, onInUse?: (info: { mergeable: boolean; ticket: string | null }) => void) => {
    if (!clientId || busy) return;
    setBusy(true);
    try {
      const g = await askGoogle(clientId);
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
  }, [clientId, busy, t, tt, toast]);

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
    try { return await askGoogle(clientId); }
    finally { setBusy(false); }
  }, [clientId, busy]);

  return { ready: Boolean(clientId), busy, login, link, verify };
}
