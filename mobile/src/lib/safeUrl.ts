// H5 · P4 + P5 (2026-12-06): серверден келген сілтемелер (хабарлама, push, банк растауы, чек, дүкен) тек рұқсат етілген
// домендер мен схемаларда ашылады. Сервер бұзылса не жауап алмастырылса да фишинг беті не бөгде қосымша ашылмайды.
import { API_BASE } from '@/api';

/** https — осы домендер және олардың субдомендері */
const HOSTS = [
  'medeo.kz', 'medeo-site.vercel.app', 't.me', 'telegram.me',
  'homebank.kz', 'halykbank.kz', 'kaspi.kz', // банк беттері (epay.homebank.kz, …)
  'apps.apple.com', 'play.google.com', // «Жаңарту керек» — дүкен
];
/** Нативті схемалар: банк қосымшалары, Telegram */
const SCHEMES = ['homebank:', 'halykbank:', 'kaspi:', 'tg:'];

const apiHost = (() => { try { return new URL(API_BASE).host; } catch { return ''; } })();

export function isSafeUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string' || raw.length > 4096) return false;
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (SCHEMES.includes(u.protocol.toLowerCase())) return true;
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  if (apiHost && u.host === apiHost) return true; // чек PDF (қолтаңбалы сілтеме)
  return HOSTS.some((d) => h === d || h.endsWith('.' + d));
}
