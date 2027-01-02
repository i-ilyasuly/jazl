// Telegram-ның ресми кіруі — «Log In With Telegram» (core.telegram.org/bots/telegram-login, 2026-12-23).
// Telegram-ның ашық Android/iOS SDK-сы (MIT, github.com/TelegramMessenger/telegram-login-android) істейтін қадамдар, бөтен кітапханасыз:
//   1) PKCE кілті жасалады → oauth.telegram.org/crossapp → Telegram қосымшасының өз терезесі ашылады (жоқ болса — браузердегі беті);
//   2) адам растаған соң Telegram https://app…-login.tg.dev/tglogin?code=… сілтемесімен қосымшаны қайта ашады (+native-intent → /tglogin);
//   3) код id_token-ге ауысады, оны сервер тексереді (POST /v1/auth/telegram/oidc). Client Secret қосымшада жоқ, керек те емес.
// Кілт SecureStore-да: Telegram ашылып тұрғанда жүйе қосымшаны жапса да, оралғанда кіру жалғасады.
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useAppConfig, type TgLoginConfig } from '@/auth/api';
import { useT } from '@/i18n';
import { prefs } from '@/lib/prefs';
import { useToast } from '@/ui/feedback/Feedback';

const BASE = 'https://oauth.telegram.org';
/** profile — нөмірлі ID мен аты-жөні (бұрынғы аккаунтты осы ID-мен табамыз); bot_access — боттан «Тапсырыс дайын» хабары келуі үшін */
const SCOPE = 'openid profile telegram:bot_access';
const TTL_MS = 15 * 60_000;

export type TgGoal = { link?: boolean; pinReset?: boolean; next?: string };
type Pending = TgGoal & TgLoginConfig & { verifier: string; state: string; nonce: string; at: number };
export class TgLoginError extends Error { constructor(public code: 'expired' | 'failed' | 'state') { super(code); } }

const hex = (n: number) => Array.from(Crypto.getRandomBytes(n), (b) => b.toString(16).padStart(2, '0')).join('');
const form = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

async function telegramUrl(query: string): Promise<string | null> {
  const stop = new AbortController();
  const id = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(`${BASE}/crossapp?${query}`, { headers: { Accept: 'application/json' }, signal: stop.signal });
    const j = (await r.json()) as { url?: string; result?: { url?: string } };
    const u = j.url ?? j.result?.url;
    return r.ok && u && /^(tg:\/\/|https:\/\/t\.me\/)/.test(u) ? u : null;
  } catch { return null; } finally { clearTimeout(id); }
}

export async function startTelegram(cfg: TgLoginConfig, goal: TgGoal = {}): Promise<void> {
  const verifier = hex(32);
  const state = hex(16);
  const nonce = hex(16);
  const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 });
  const pending: Pending = { ...goal, clientId: cfg.clientId, redirectUri: cfg.redirectUri, verifier, state, nonce, at: Date.now() };
  await prefs.set('tgLogin', JSON.stringify(pending));
  const q = { client_id: cfg.clientId, response_type: 'code', scope: SCOPE, redirect_uri: cfg.redirectUri, state, nonce,
    code_challenge: hash.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), code_challenge_method: 'S256' };
  const app = await telegramUrl(form({ ...q, [`${Platform.OS === 'ios' ? 'ios' : 'android'}_sdk`]: '1' }));
  if (app && await Linking.openURL(app).then(() => true, () => false)) return;
  await WebBrowser.openBrowserAsync(`${BASE}/auth?${form(q)}`);
}

/** Оралған сілтеме → id_token. Адам Telegram-да бас тартса — null. Бөтен state болса pending кілтті өшірмей state қатесін береді (AUD-014). */
export async function finishTelegram(p: { code?: string; error?: string; state?: string }, onGoal?: (g: TgGoal) => void): Promise<(TgGoal & { idToken: string; nonce?: string }) | null> {
  const raw = await prefs.get('tgLogin');
  let s: Pending | null = null;
  if (raw) { try { s = JSON.parse(raw) as Pending; } catch { s = null; } }
  if (s?.state && p.state !== s.state) throw new TgLoginError('state');
  await prefs.remove('tgLogin'); // state сәйкес болған соң ғана бір рет өшіреміз
  if (s) onGoal?.({ link: s.link, pinReset: s.pinReset, next: s.next });
  if (p.error) { if (/denied|cancel/i.test(p.error)) return null; throw new TgLoginError('failed'); }
  if (!s || !p.code || Date.now() - s.at > TTL_MS) throw new TgLoginError('expired');
  const r = await fetch(`${BASE}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form({ grant_type: 'authorization_code', client_id: s.clientId, code: p.code, redirect_uri: s.redirectUri, code_verifier: s.verifier }) }).catch(() => null);
  const j = r?.ok ? ((await r.json().catch(() => null)) as { id_token?: string } | null) : null;
  if (!j?.id_token) throw new TgLoginError('failed');
  return { link: s.link, pinReset: s.pinReset, next: s.next, idToken: j.id_token, nonce: s.nonce };
}

/** official — ресми жол дайын (сервер қосқан әрі осы жинақта қайту сілтемесі бар). Әйтпесе — бот арқылы растау (/telegram) */
export function useTelegram() {
  const cfg = useAppConfig().data?.auth?.telegramLogin;
  const host = (Constants.expoConfig?.extra as { tgLoginHost?: string | null } | undefined)?.tgLoginHost;
  const official = cfg && host && cfg.redirectUri === `https://${host}/tglogin` ? cfg : null;
  const { t } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const runStart = useCallback(async (goal: TgGoal) => {
    if (!official || busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      await startTelegram(official, goal);
      return true;
    } catch {
      toast(t('Telegram ашылмады. Қайталап көріңіз'), 'error');
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [official, t, toast]);
  const login = useCallback(async (next?: string) => {
    if (!official) { router.push(next ? { pathname: '/telegram', params: { next } } : '/telegram'); return; }
    await runStart({ next });
  }, [official, runStart]);
  const link = useCallback(async () => {
    if (!official) { toast(t('Telegram ашылмады. Қайталап көріңіз'), 'error'); return; }
    await runStart({ link: true });
  }, [official, runStart, t, toast]);
  const resetPin = useCallback(async () => {
    if (!official) return false;
    return runStart({ pinReset: true });
  }, [official, runStart]);
  return { official: Boolean(official), busy, login, link, resetPin };
}
