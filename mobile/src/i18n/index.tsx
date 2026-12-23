// Medeo тілі: қазақша (негізгі, сөздік кілті), орысша және ағылшынша (42-құжат, 2026-12-23).
// • t('Пакеттерім') → орысшада «Мои пакеты», ағылшыншада «My packs».
// • tt('{0} ұсыныс', [n]) — үлгі; көпше түр орыс сөздігінде үш түрлі '{0} {0|предложение|предложения|предложений}',
//   ағылшын сөздігінде екі түрлі '{0} {0|offer|offers}' (1 → бірінші, қалғаны, 0 да → екінші).
// • Тіл ауысқанда бет қайта жүктелмейді: LangProvider жаңа t беріп, бәрі қайта салынады.
// • Тілге қарай басқа мән керек жер (ай атауы, сөз реті, сілтеме) — byLang(lang, { kk, ru, en }): тіл жетіспесе TypeScript қате береді.
// • Мекеме мазмұны (сервер береді: атау, сипаттама, құрам) — content(lang, kk, ru, en): ағылшыншасы жоқ болса орысшасы, ол да жоқ болса қазақшасы.
// • figma-glossary.ru.json — Figma RU экрандарындағы аударма. Ол мәтін ҮЛГІСІ ғана, терминдер глоссарийдегідей болуы тиіс.
import * as Localization from 'expo-localization';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { prefs } from '@/lib/prefs';
import { EN } from './en';
import { RU } from './ru';

export type Lang = 'kk' | 'ru' | 'en';
export const LANGS: readonly Lang[] = ['kk', 'ru', 'en'];
export const isLang = (v: unknown): v is Lang => v === 'kk' || v === 'ru' || v === 'en';

/** Тілге қарай мән. Үш тілдің бәрі міндетті: біреуі жетіспесе TypeScript қате береді. */
export function byLang<T>(lang: Lang, v: { readonly kk: T; readonly ru: T; readonly en: T }): T {
  return v[lang];
}

/** Мекеме/сервер мазмұны: ағылшыншасы жоқ болса — орысшасы, ол да жоқ болса — қазақшасы (бос жол да «жоқ» саналады). */
export function content<T extends string | null | undefined>(lang: Lang, kk: T, ru?: string | null, en?: string | null): T | string {
  const ok = (s: string | null | undefined): s is string => typeof s === 'string' && s.trim() !== '';
  if (lang === 'en') return ok(en) ? en : ok(ru) ? ru : kk;
  if (lang === 'ru') return ok(ru) ? ru : kk;
  return kk;
}

/** Орыс тіліндегі көпше түр: 1 → one, 2–4 → few, 5–20 → many (21 → one, 22 → few…) */
export function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
}
/** Ағылшын тіліндегі көпше түр: 1 → one, қалғаны (0 да) → other */
export const pluralEn = (n: number, one: string, other: string) => (Math.abs(n) === 1 ? one : other);

/** Мәнмәтінді кілт: 'Жоспарлау|ctx:tile' — қазақшасы бірдей, ал аудармасы орнына қарай басқа болғанда
 *  (жоспар бетінде батырма «Запланировать», «Қолдану» парағының тақтайшасында қысқа «План»). Қазақшада белгі көрінбейді. */
const CTX = '|ctx:';

export function translate(lang: Lang, key: string, vals?: readonly unknown[]): string {
  const i = key.indexOf(CTX);
  const bare = i < 0 ? key : key.slice(0, i);
  // Ағылшыншасы жоқ кілт (сөздік тесті мұны болдырмайды) — орысшасы, ол да жоқ болса қазақшасы
  const tpl = lang === 'ru' ? RU[key] ?? RU[bare] ?? bare
    : lang === 'en' ? EN[key] ?? EN[bare] ?? RU[key] ?? RU[bare] ?? bare
      : bare;
  if (!vals) return tpl;
  return tpl.replace(/\{(\d+)\|([^}]*)\}|\{(\d+)\}/g, (_m, pi, forms: string, i) => {
    if (pi === undefined) return String(vals[Number(i)]);
    const n = Number(vals[Number(pi)]), f = forms.split('|');
    return f.length === 3 ? plural(n, f[0], f[1], f[2]) : f.length === 2 ? pluralEn(n, f[0], f[1]) : f[0];
  });
}

/** Құрылғы тілі: орысша (ru, be, uk) → орыс, ағылшынша → ағылшын, қалғаны → қазақ */
export function deviceLang(): Lang {
  const code = Localization.getLocales()[0]?.languageCode ?? '';
  return /^(ru|be|uk)$/i.test(code) ? 'ru' : /^en$/i.test(code) ? 'en' : 'kk';
}
/** Ағылшын тілі қосылғанға дейінгі ереже: бұрынғы клиенттің тілі жаңартудан кейін өздігінен ауыспауы үшін */
export const legacyDeviceLang = (): Lang => (deviceLang() === 'ru' ? 'ru' : 'kk');

/** Қазіргі тіл — сан мен ақша пішімі үшін (money, decimal). LangProvider тіл ауысқан сәтте (күй жаңармай тұрып) жаңартады: қайта салынған бет жаңа тілді көреді. */
let NUM_LANG: Lang = 'kk';
const remember = (l: Lang) => { NUM_LANG = l; return l; };

/** Тіл таңдалмаған болса: бұрын қолданған адам (сәлемдесуді көрген не аккаунты болған) — бұрынғы ереже, жаңа адам — телефон тілі */
async function storedLang(): Promise<Lang> {
  const v = await prefs.get('lang');
  if (isLang(v)) return v;
  const [seen, had] = await Promise.all([prefs.get('onboarded'), prefs.get('hadAccount')]);
  if (seen === '1' || had === '1') { const l = legacyDeviceLang(); void prefs.set('lang', l); return l; }
  return deviceLang();
}

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (k: string) => string; tt: (k: string, v: readonly unknown[]) => string; ready: boolean };
const LangCtx = createContext<Ctx | null>(null);

export function LangProvider({ children, initial }: { children: ReactNode; initial?: Lang }) {
  const [lang, setLangState] = useState<Lang>(() => remember(initial ?? deviceLang()));
  const [ready, setReady] = useState(Boolean(initial));
  useEffect(() => {
    if (initial) return;
    let alive = true;
    storedLang().then((l) => { if (alive) { setLangState(remember(l)); setReady(true); } }).catch(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [initial]);
  const setLang = useCallback((l: Lang) => { setLangState(remember(l)); void prefs.set('lang', l); }, []);
  const value = useMemo<Ctx>(() => ({
    lang, setLang, ready,
    t: (k) => translate(lang, k),
    tt: (k, v) => translate(lang, k, v),
  }), [lang, setLang, ready]);
  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>;
}

export function useT() {
  const v = useContext(LangCtx);
  if (!v) throw new Error('useT: LangProvider жоқ');
  return v;
}

const group = (n: number, sep: string) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, sep);
/** Ақша: қазақша/орысша 6 000 ₸ (қарапайым бос орын, Figma-дағыдай), ағылшынша 6,000 ₸ */
export const money = (n: number, lang: Lang = NUM_LANG) => `${group(n, lang === 'en' ? ',' : ' ')} ₸`;
/** Сан мыңдық бөлгішпен (ақша белгісіз): 12 400 / 12,400 */
export const num = (n: number, lang: Lang = NUM_LANG) => group(n, lang === 'en' ? ',' : ' ');
/** Ондық бөлшек: қазақша/орысша үтірмен (4,8), ағылшынша нүктемен (4.8) */
export const decimal = (v: number | string, lang: Lang = NUM_LANG) => (lang === 'en' ? String(v) : String(v).replace('.', ','));
/** Қазіргі тіл — props-сыз таза функциялар үшін (мыс. fmtKm): LangProvider соңғы салған тіл */
export const currentLang = (): Lang => NUM_LANG;
