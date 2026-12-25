// Кіру API-ы (backend/src/routes/auth.ts, applinks.ts). Барлығы кірусіз (auth: false).
import { useQuery } from '@tanstack/react-query';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { api, APP_VERSION, ApiError, NetworkError } from '@/api';
import type { Tokens } from '@/api/tokens';
import type { Lang } from '@/i18n';
import type { Features } from '@/lib/feature-store';
import { forgetSource, sourceHeaders } from '@/lib/source';
import type { User } from './AuthProvider';

export type OtpChannel = 'telegram' | 'whatsapp' | 'sms';
export type TgLoginConfig = { clientId: string; redirectUri: string };
export type AppConfig = {
  updateRequired: boolean;
  storeUrls: { ios: string | null; android: string | null };
  auth: { phone: boolean; apple: boolean; google: boolean; /** Web клиент ID (құпия емес): Google терезесі токенді соған арнап береді */ googleClientId?: string | null; telegram: boolean; /** Telegram-ның ресми кіруі қосулы болса (src/auth/telegramLogin.ts); әйтпесе бот арқылы растау */ telegramLogin?: TgLoginConfig | null; otpChannels: OtpChannel[] };
  support: { telegram: string };
  /** Қосымша мүмкіндіктер (ескі серверде жоқ) — lib/features.tsx */
  features?: Partial<Features>;
};

const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';

export function useAppConfig() {
  return useQuery({
    queryKey: ['app-config'],
    queryFn: () => api.get<AppConfig>(`/v1/app/config?platform=${platform}&version=${encodeURIComponent(APP_VERSION)}`, { auth: false }),
    staleTime: 5 * 60_000,
  });
}

/** Сессия ашылатын құрылғы (Профиль → Қауіпсіздік → сессиялар тізімінде көрінеді) */
export const clientInfo = () => ({
  platform,
  device: (Device.modelName ?? Device.deviceName ?? undefined)?.slice(0, 80),
  appVersion: APP_VERSION.slice(0, 20),
});

export type OtpStart = { channel: OtpChannel; ttl: number; resendIn: number; phone: string; devCode?: string };
/** link — кірген аккаунтқа телефонды байлау (H7, біріктірусіз): /v1/me/identities/phone/start */
export function startOtp(phone: string, lang: Lang, channel: 'auto' | OtpChannel = 'auto', link = false) {
  return link ? api.post<OtpStart>('/v1/me/identities/phone/start', { phone, channel, lang })
    : api.post<OtpStart>('/v1/auth/phone/start', { phone, channel, lang }, { auth: false });
}
/** Телефонды аккаунтқа байлау: нөмір басқа аккаунтта болса — 409 identity_in_use (аккаунттар біріктірілмейді) */
export const linkPhone = (phone: string, code: string) => api.post<{ ok: true }>('/v1/me/identities/phone', { phone, code });

export type SignedIn = { session: Tokens; user: User; isNew: boolean };
/** Кіру не тіркелу: клиент жарнамадан келсе, коды тақырыпшада бірге кетеді (lib/source.ts); кірген соң ұмытамыз */
async function enter<T extends SignedIn | { ok: false; error: 'pending' }>(path: string, body: Record<string, unknown>): Promise<T> {
  const headers = await sourceHeaders();
  const r = await api.post<T>(path, { ...body, client: clientInfo() }, { auth: false, ...(headers ? { headers } : null) });
  if ('session' in r) void forgetSource();
  return r;
}
export const verifyOtp = (phone: string, code: string) => enter<SignedIn>('/v1/auth/phone/verify', { phone, code });

export type GoogleToken = { idToken: string; nonce: string };
export const googleSignIn = (g: GoogleToken) => enter<SignedIn>('/v1/auth/google', { ...g });
/** Google-ды кірген аккаунтқа байлау: басқа аккаунтта болса — 409 identity_in_use */
export const linkGoogle = (g: GoogleToken) => api.post<{ ok: true }>('/v1/me/identities/google', g);

export const telegramOidc = (idToken: string) => enter<SignedIn>('/v1/auth/telegram/oidc', { idToken });
export const linkTelegramOidc = (idToken: string) => api.post<{ ok: true }>('/v1/me/identities/telegram/oidc', { idToken });

/** Telegram арқылы кіру — бот арқылы: кілт + t.me сілтемесі; растауды poll арқылы күтеміз (202 — әлі растамады, 410 — мерзімі өтті) */
export const telegramLinkStart = () => api.post<{ token: string; url: string; app: string; expiresIn: number }>('/v1/auth/telegram/link', {}, { auth: false });
export const telegramLinkPoll = (token: string) => enter<SignedIn | { ok: false; error: 'pending' }>('/v1/auth/telegram/link/poll', { token });

/** Telegram-ды аккаунтқа байлау (кірген клиент): кілт — telegramLinkStart, растауды күту; басқа аккаунтта болса — 409 identity_in_use */
export const telegramLinkConfirm = (token: string) => api.post<{ ok: true } | { ok: false; error: 'pending' }>('/v1/me/identities/telegram/poll', { token });

/** Бос аккаунтты бұрынғы аккаунтпен біріктіру (#24) */
export const mergeAccount = (ticket: string) => api.post<SignedIn>('/v1/me/merge', { ticket, client: clientInfo() });

/** Сервер қатесінің кілті: қазақша мәтін (t арқылы аударылады). retryIn/left — үлгіде қолданылады. */
export function otpError(e: unknown): { key: string; vals?: unknown[] } {
  if (e instanceof NetworkError) return { key: 'Интернет жоқ. Байланысты тексеріп, қайта көріңіз' };
  if (!(e instanceof ApiError)) return { key: 'Қате орын алды' };
  switch (e.code) {
    case 'bad_phone': return { key: '10 цифр керек, мысалы: 701 234 45 12' };
    case 'too_soon': return { key: 'Жаңа кодты {0} секундтан кейін сұрауға болады', vals: [Number(e.data.retryIn ?? 60)] };
    case 'too_many':
    case 'too_many_requests': return { key: 'Тым көп әрекет. Біраз уақыттан кейін қайталаңыз' };
    case 'bad_code': return { key: 'Код қате. Тағы {0} рет енгізуге болады', vals: [Number(e.data.left ?? 0)] };
    case 'code_expired': return { key: 'Кодтың мерзімі өтті. Жаңа код сұраңыз' };
    case 'too_many_attempts': return { key: 'Қате код тым көп енгізілді. Жаңа код сұраңыз' };
    case 'sms_failed': return { key: 'Кодты жіберу мүмкін болмады. Басқа жолмен алып көріңіз' };
    case 'channel_unavailable': return { key: 'Бұл арна әзірге қолжетімсіз' };
    case 'phone_disabled': return { key: 'Телефонмен кіру уақытша қолжетімсіз' };
    case 'bad_token': return { key: 'Растау өтпеді. Қайта көріңіз' };
    case 'identity_in_use': return { key: 'Бұл нөмір басқа Medeo аккаунтына байланған. Басқа нөмір енгізіңіз' };
    default: return { key: 'Қате орын алды' };
  }
}
