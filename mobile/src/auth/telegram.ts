// Telegram арқылы кіру: мини апп доменіндегі бет (бот доменіне тіркелген Login Widget) және қайту сілтемесін талдау.
import type { TgLogin } from './api';

export const TG_LOGIN_PAGE = 'https://miniapp-fkro.vercel.app/tg-app-login.html';

/** Қайту сілтемесінен Telegram деректерін алу (тек 7 өріс; сандар — сан) */
export function parseTgReturn(url: string): TgLogin | null {
  // Сұрау жолын өзіміз талдаймыз (RN-дегі URLSearchParams толық емес; expo-linking parse Expo конфигурациясына тәуелді)
  const qs = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : '';
  const q: Record<string, string> = {};
  for (const part of qs.split('&')) {
    if (!part) continue;
    const i = part.indexOf('=');
    const k = decodeURIComponent((i < 0 ? part : part.slice(0, i)).replace(/\+/g, ' '));
    try { q[k] = decodeURIComponent((i < 0 ? '' : part.slice(i + 1)).replace(/\+/g, ' ')); } catch { return null; }
  }
  const str = (k: string) => (typeof q[k] === 'string' && q[k] !== '' ? q[k] : undefined);
  const id = Number(str('id')), authDate = Number(str('auth_date')), hash = str('hash'), first = str('first_name');
  if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(authDate) || !hash || !/^[0-9a-f]{64}$/.test(hash) || first === undefined) return null;
  return { id, first_name: first, auth_date: authDate, hash, ...(str('last_name') ? { last_name: str('last_name') } : {}), ...(str('username') ? { username: str('username') } : {}), ...(str('photo_url') ? { photo_url: str('photo_url') } : {}) };
}

