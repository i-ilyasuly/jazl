// Бот / push / сілтеме кілттері (backend notify.ts `start`, mini app startapp) → қосымша беті.
// pk_<id> — пакет, or_<id> — тапсырыс не жоспар, offer_<slug> — ұсыныс, gift_<код> — сыйлық, rc_<№> — чек, p_bonus / p_savings / p_packs — профиль беттері.
// Мекеме панелінің кілттері (v_…, vo_…, vc_…) клиент қосымшасында жоқ — Басты бет. Өшірулі мүмкіндіктің кілті де — Басты бет
// (қосқыш әлі белгісіз болса, беттің өзі шешеді: lib/features.tsx withFeature).
import { featureStore, type Feature } from './feature-store';

const off = (k: Feature) => featureStore.known() && !featureStore.get(k);

export function pathForStart(start: string | null | undefined): string | null {
  const s = (start ?? '').trim();
  if (!s) return null;
  const tail = (p: string) => encodeURIComponent(s.slice(p.length));
  if (/^pk_[0-9a-f-]{36}$/i.test(s)) return `/pack/${tail('pk_')}`;
  if (/^or_[0-9a-f-]{36}$/i.test(s)) return `/ticket/${tail('or_')}`;
  if (/^offer_[\w-]{1,80}$/.test(s)) return `/offer/${tail('offer_')}`;
  if (/^gift_[\w-]{4,40}$/.test(s)) return off('gifts') ? '/' : `/gift-open/${tail('gift_')}`;
  if (/^rc_[\w-]{1,20}$/.test(s)) return `/receipt/${tail('rc_')}`;
  if (s === 'p_bonus') return off('bonus') ? '/' : '/bonus';
  if (s === 'p_savings') return '/savings';
  if (s === 'p_packs') return '/packs';
  if (s === 'p_gifts') return off('gifts') ? '/' : '/gifts';
  return '/';
}

/** Сілтемеден startapp/start кілтін алу: medeo://open?start=…, https://t.me/Mmedeo_bot?startapp=…, medeo://s/<кілт> */
export function startFromUrl(url: string): string | null {
  const q = /[?&](?:startapp|start)=([^&#]+)/.exec(url);
  if (q) return decodeURIComponent(q[1]);
  const p = /^(?:medeo:\/\/|\/)s\/([^?#/]+)/.exec(url);
  return p ? decodeURIComponent(p[1]) : null;
}

/** Telegram-ның ресми кіруінен қайту сілтемесі (auth/telegramLogin.ts) → қосымшаның беті. Басқа сілтеме болса — null */
export function tgReturnPath(url: string): string | null {
  const m = /^https:\/\/app[\w-]+-login\.tg\.dev\/tglogin\/?(\?[^#]*)?(?:#.*)?$/.exec(url);
  return m ? `/tglogin${m[1] ?? ''}` : null;
}
