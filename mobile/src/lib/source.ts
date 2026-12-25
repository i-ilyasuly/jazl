// Клиент қай жарнамадан келді (сервер: backend/src/source.ts). Жарнама сілтемесі ad_<код> не мекеме жапсырмасы b_<код> қосымшаны ашса — кодын
// осы телефонда сақтаймыз да, аккаунт АЛҒАШ ашылғанда серверге X-Medeo-Source тақырыпшасымен жібереміз. Бар аккаунттың көзі өзгермейді.
// • Кім екені туралы ештеңе жоқ: тек жарнаманың коды. Кіргеннен кейін бірден өшеді, кірмесе — 30 күннен соң ескереді.
// • Соңғы басқаны саналады, бірақ жарнаманы жапсырма ауыстырмайды: чаттағы жарнамадан келіп, кафеде жапсырманы сканерлесе — көзі жарнама.
// • Android: қосымша жарнама бетінен Google Play арқылы орнатылса, код дүкеннің өзінен келеді (install referrer). iPhone-да мұндай жол жоқ:
//   орнатқан соң сол бетке оралып, «Қосымшада ашу» басылса ғана саналады.
import * as Application from 'expo-application';
import { Platform } from 'react-native';

import { prefs } from './prefs';
import { startFromUrl } from './start';

const TTL = 30 * 86_400_000;
const KEY = /^(?:ad_[a-z0-9][\w-]{0,59}|b_[a-z0-9]{4,8})$/i;
const clean = (s: string | null | undefined) => (s && KEY.test(s.trim()) ? s.trim() : null);

/** Сілтемедегі көз: …/app/ad_<код>, medeo://open?start=ad_<код>, …/b/<код>. Басқа сілтеме — null */
export function sourceFromUrl(url: string): string | null {
  const b = /^(?:https?:\/\/[^/]+)?\/b\/([a-z0-9]{4,8})\/?(?:[?#].*)?$/i.exec(url.trim());
  return b ? `b_${b[1]}` : clean(startFromUrl(url.trim()));
}

const read = async (now = Date.now()): Promise<string | null> => {
  try {
    const v = JSON.parse((await prefs.get('source')) ?? 'null') as { s?: string; at?: number } | null;
    return v && typeof v.at === 'number' && now - v.at < TTL ? clean(v.s) : null;
  } catch { return null; }
};
// Жазу мен оқу бірінен соң бірі жүреді: сілтеме келген бойда кірсе де, код үлгеріп сақталған болады
let queue: Promise<unknown> = Promise.resolve();
const next = <T,>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f, f); queue = p.catch(() => undefined); return p; };

export const rememberSource = (raw: string | null) => next(async () => {
  const s = clean(raw);
  if (!s || (s.startsWith('b_') && (await read())?.startsWith('ad_'))) return;
  await prefs.set('source', JSON.stringify({ s, at: Date.now() }));
});

/** Кіру сұрауына қосылатын тақырыпша; көз белгісіз болса — ештеңе */
export const sourceHeaders = () => next(async (): Promise<{ 'X-Medeo-Source': string } | undefined> => { const s = await read(); return s ? { 'X-Medeo-Source': s } : undefined; });
export const forgetSource = () => next(() => prefs.remove('source'));

/** Android: Google Play орнату сілтемесіндегі код (referrer=ad_<код>). Бір орнатуға бір рет оқылады; APK файлмен орнатылса — бос */
export const readInstallSource = () => next(async () => {
  if (Platform.OS !== 'android' || (await prefs.get('sourceRead'))) return;
  let ref: string | null = null;
  try { ref = await Application.getInstallReferrerAsync(); } catch { return; } // дүкен жауап бермесе — келесі ашылғанда қайталаймыз
  await prefs.set('sourceRead', '1');
  let s: string | null = null;
  try { s = clean(decodeURIComponent(ref ?? '')); } catch { /* бүлінген мәтін — көз белгісіз */ }
  if (s && !(await read())) await prefs.set('source', JSON.stringify({ s, at: Date.now() }));
});
