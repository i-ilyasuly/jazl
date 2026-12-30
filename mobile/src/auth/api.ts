// Кіру API-ы (backend/src/routes/auth.ts, applinks.ts). Барлығы кірусіз (auth: false).
import { useQuery } from '@tanstack/react-query';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { api, APP_VERSION, ApiError, NetworkError } from '@/api';
import type { Tokens } from '@/api/tokens';
import type { Features } from '@/lib/feature-store';
import { forgetSource, sourceHeaders } from '@/lib/source';
import { prefs } from '@/lib/prefs';
import type { User } from './AuthProvider';

export type TgLoginConfig = { clientId: string; redirectUri: string };
export type AppConfig = {
  updateRequired: boolean;
  storeUrls: { ios: string | null; android: string | null };
  auth: { apple: boolean; google: boolean; /** Web клиент ID (құпия емес): Android Google терезесі токенді соған арнап береді */ googleClientId?: string | null; /** iOS клиент ID (құпия емес): iOS Google PKCE кіруіне */ googleIosClientId?: string | null; telegram: boolean; /** Telegram-ның ресми кіруі қосулы болса (src/auth/telegramLogin.ts); әйтпесе бот арқылы растау */ telegramLogin?: TgLoginConfig | null };
  support: { telegram: string };
  /** Қосымша мүмкіндіктер (ескі серверде жоқ) — lib/features.tsx */
  features?: Partial<Features>;
  /** Шағымға мекеме жауап беру мерзімі (сағат; әдепкі 24) */
  complaintHours?: number;
};

const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';

let cachedCfg: AppConfig | undefined;
/** Ашылғанда соңғы кіру баптауын жадқа оқиды: Stage батырмалары секірмейді (updateRequired ешқашан кэштен true болмайды) */
export async function primeAppConfig(): Promise<void> {
  const raw = await prefs.get('authCfg').catch(() => null);
  if (!raw || cachedCfg) return;
  try {
    const parsed = JSON.parse(raw) as Partial<AppConfig>;
    if (parsed && parsed.auth && parsed.storeUrls && parsed.support) {
      cachedCfg = { updateRequired: false, storeUrls: parsed.storeUrls, auth: parsed.auth, support: parsed.support, ...(typeof parsed.complaintHours === 'number' ? { complaintHours: parsed.complaintHours } : null) };
    }
  } catch { /* бұзылған жазба — серверден алынады */ }
}

export function useAppConfig() {
  return useQuery({
    queryKey: ['app-config'],
    placeholderData: () => cachedCfg,
    queryFn: async () => {
      const r = await api.get<AppConfig>(`/v1/app/config?platform=${platform}&version=${encodeURIComponent(APP_VERSION)}`, { auth: false });
      const snap = { storeUrls: r.storeUrls, auth: r.auth, support: r.support, ...(typeof r.complaintHours === 'number' ? { complaintHours: r.complaintHours } : null) };
      cachedCfg = { updateRequired: false, ...snap };
      void prefs.set('authCfg', JSON.stringify(snap));
      return r;
    },
    staleTime: 5 * 60_000,
  });
}

/** Сессия ашылатын құрылғы (Профиль → Қауіпсіздік → сессиялар тізімінде көрінеді) */
export const clientInfo = () => ({
  platform,
  device: (Device.modelName ?? Device.deviceName ?? undefined)?.slice(0, 80),
  appVersion: APP_VERSION.slice(0, 20),
});

export type SignedIn = { session: Tokens; user: User; isNew: boolean };
/** Кіру не тіркелу: клиент жарнамадан келсе, коды тақырыпшада бірге кетеді (lib/source.ts); кірген соң ұмытамыз */
async function enter<T extends SignedIn | { ok: false; error: 'pending' }>(path: string, body: Record<string, unknown>): Promise<T> {
  const headers = await sourceHeaders();
  const r = await api.post<T>(path, { ...body, client: clientInfo() }, { auth: false, ...(headers ? { headers } : null) });
  if ('session' in r) void forgetSource();
  return r;
}

export type GoogleToken = { idToken: string; nonce: string };
export const googleSignIn = (g: GoogleToken) => enter<SignedIn>('/v1/auth/google', { ...g });
/** Google-ды кірген аккаунтқа байлау: басқа аккаунтта болса — 409 identity_in_use */
export const linkGoogle = (g: GoogleToken) => api.post<{ ok: true }>('/v1/me/identities/google', g);

export type AppleToken = { idToken: string; nonce: string; firstName?: string; lastName?: string };
export const appleSignIn = (a: AppleToken) => enter<SignedIn>('/v1/auth/apple', { ...a });
/** Apple-ды кірген аккаунтқа байлау: басқа аккаунтта болса — 409 identity_in_use */
export const linkApple = (a: AppleToken) => api.post<{ ok: true }>('/v1/me/identities/apple', a);

export const telegramOidc = (idToken: string, nonce?: string) => enter<SignedIn>('/v1/auth/telegram/oidc', { idToken, ...(nonce ? { nonce } : {}) });
export const linkTelegramOidc = (idToken: string, nonce?: string) => api.post<{ ok: true }>('/v1/me/identities/telegram/oidc', { idToken, ...(nonce ? { nonce } : {}) });
export const pinResetTelegramOidc = (idToken: string, nonce?: string) => api.post<{ ok: true }>('/v1/me/pin/reset', { method: 'telegram_oidc', idToken, ...(nonce ? { nonce } : {}) });

/** Telegram бот арқылы растау (iOS/fallback): кілт + t.me сілтемесі; растауды poll арқылы күтеміз (202 — әлі растамады, 410 — мерзімі өтті) */
export const telegramLinkStart = () => api.post<{ token: string; url: string; app: string; expiresIn: number }>('/v1/auth/telegram/link', {}, { auth: false });
export const telegramLinkPoll = (token: string) => enter<SignedIn | { ok: false; error: 'pending' }>('/v1/auth/telegram/link/poll', { token });

/** Telegram-ды аккаунтқа байлау (кірген клиент, iOS/fallback): кілт — telegramLinkStart; басқа аккаунтта болса — 409 identity_in_use */
export const telegramLinkConfirm = (token: string) => api.post<{ ok: true } | { ok: false; error: 'pending' }>('/v1/me/identities/telegram/poll', { token });

/** Бос аккаунтты бұрынғы аккаунтпен біріктіру (#24) */
export const mergeAccount = (ticket: string) => api.post<SignedIn>('/v1/me/merge', { ticket, client: clientInfo() });

/** Сервер қатесінің кілті: қазақша мәтін (t арқылы аударылады). Экспорт аты үйлесімділік үшін сақталған. */
export function otpError(e: unknown): { key: string; vals?: unknown[] } {
  if (e instanceof NetworkError) return { key: 'Интернет жоқ. Байланысты тексеріп, қайта көріңіз' };
  if (!(e instanceof ApiError)) return { key: 'Қате орын алды' };
  switch (e.code) {
    case 'too_many':
    case 'too_many_requests': return { key: 'Тым көп әрекет. Біраз уақыттан кейін қайталаңыз' };
    case 'expired': return { key: 'Сілтеме мерзімі өтті. Қайталап көріңіз' };
    case 'bad_token': return { key: 'Растау өтпеді. Қайта көріңіз' };
    case 'identity_in_use': return { key: 'Бұл кіру тәсілі басқа Medeo аккаунтына байланған' };
    case 'telegram_mismatch': return { key: 'Бұл аккаунтқа басқа Telegram байланған' };
    case 'wrong_account': return { key: 'Бұл басқа Medeo аккаунтына тиесілі. Осы аккаунтыңызбен растаңыз' };
    default: return { key: 'Қате орын алды' };
  }
}
