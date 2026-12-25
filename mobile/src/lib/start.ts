// Бот / push / сілтеме кілттері (backend links.ts, notify.ts `start`) → қосымша беті. Сервердің /app/<кілт> беті medeo://open?start=<кілт> ашады.
// pk_<id> — пакет, or_<id> — тапсырыс не жоспар, offer_<slug> — ұсыныс, venue_<slug> — мекеме, gift_<код> — сыйлық, rc_<№> — чек, pay_<id> — төлем күйі,
// b_<код> — мекеме жапсырмасы (сканерлегендей), p_bonus / p_savings / p_packs / p_help / p_lang — профиль беттері.
// Мекеме қызметкерінің кілттері (v_…, vo_…, vc_…, staff_…) — мекеме панелінде (сервер сонда бұрады); мұнда келсе — Басты бет. Өшірулі мүмкіндіктің кілті де — Басты бет
// (қосқыш әлі белгісіз болса, беттің өзі шешеді: lib/features.tsx withFeature).
import { API_BASE } from '@/api';

import { featureStore, type Feature } from './feature-store';

const off = (k: Feature) => featureStore.known() && !featureStore.get(k);

export function pathForStart(start: string | null | undefined): string | null {
  const s = (start ?? '').trim();
  if (!s) return null;
  const tail = (p: string) => encodeURIComponent(s.slice(p.length));
  if (/^pk_[0-9a-f-]{36}$/i.test(s)) return `/pack/${tail('pk_')}`;
  if (/^or_[0-9a-f-]{36}$/i.test(s)) return `/ticket/${tail('or_')}`;
  if (/^offer_[\w-]{1,80}$/.test(s)) return `/offer/${tail('offer_')}`;
  if (/^venue_[a-z0-9-]{1,80}$/.test(s)) return `/venue/${tail('venue_')}`;
  if (/^pay_[0-9a-f-]{36}$/i.test(s)) return `/pay/${tail('pay_')}`;
  if (/^b_[a-z0-9]{4,8}$/i.test(s)) return `/scanner?qr=${encodeURIComponent(`${API_BASE}/b/${s.slice(2).toUpperCase()}`)}`;
  if (/^gift_[\w-]{4,40}$/.test(s)) return off('gifts') ? '/' : `/gift-open/${tail('gift_')}`;
  if (/^rc_[\w-]{1,20}$/.test(s)) return `/receipt/${tail('rc_')}`;
  if (s === 'p_bonus') return off('bonus') ? '/' : '/bonus';
  if (s === 'p_savings') return '/savings';
  if (s === 'p_packs') return '/packs';
  if (s === 'p_help') return '/help';
  if (s === 'p_lang') return '/profile';
  if (s === 'p_gifts') return off('gifts') ? '/' : '/gifts';
  return '/';
}

/** Сілтемеден кілтті алу: medeo://open?start=…, medeo://s/<кілт>, https://…/app/<кілт>; бұрынғы https://t.me/Mmedeo_bot?startapp=… те танылады */
export function startFromUrl(url: string): string | null {
  const q = /[?&](?:startapp|start)=([^&#]+)/.exec(url);
  if (q) return decodeURIComponent(q[1]);
  const p = /^(?:medeo:\/\/|\/)s\/([^?#/]+)/.exec(url) ?? /^(?:https:\/\/[^/]+)?\/app\/([^?#/]+)/.exec(url);
  return p ? decodeURIComponent(p[1]) : null;
}

/** Universal Links / App Links жолдарын қосымша бетіне айналдыру (#29) */
export function pathFromUrl(url: string): string | null {
  const raw = url.trim();
  const start = startFromUrl(raw);
  if (start) return pathForStart(start) ?? '/';
  if (/^medeo:\/\/open\/?(?:\?[^#]*)?(?:#.*)?$/i.test(raw)) return '/';
  const u = /^https?:\/\/[^/]+(\/[^?#]*)/.exec(raw)?.[1] ?? (raw.startsWith('/') ? raw.split(/[?#]/)[0] : null);
  if (!u) return null;
  const offer = /^\/o\/([\w-]{1,80})\/?$/.exec(u);
  if (offer) return `/offer/${encodeURIComponent(offer[1])}`;
  const venue = /^\/v\/([a-z0-9-]{1,80})\/?$/i.exec(u);
  if (venue) return `/venue/${encodeURIComponent(venue[1])}`;
  const gift = /^\/gift\/([\w-]{4,40})\/?$/.exec(u);
  if (gift) return off('gifts') ? '/' : `/gift-open/${encodeURIComponent(gift[1])}`;
  const sticker = /^\/b\/([a-z0-9]{4,8})\/?$/i.exec(u);
  if (sticker) return `/scanner?qr=${encodeURIComponent(`${API_BASE}/b/${sticker[1].toUpperCase()}`)}`;
  const pay = /^\/r\/pay\/([0-9a-f-]{36})\/?$/i.exec(u);
  if (pay) return `/pay/${encodeURIComponent(pay[1])}`;
  return null;
}

/** Telegram-ның ресми кіруінен қайту сілтемесі (auth/telegramLogin.ts) → қосымшаның беті. Басқа сілтеме болса — null */
export function tgReturnPath(url: string): string | null {
  const m = /^https:\/\/app[\w-]+-login\.tg\.dev\/tglogin\/?(\?[^#]*)?(?:#.*)?$/.exec(url);
  return m ? `/tglogin${m[1] ?? ''}` : null;
}
