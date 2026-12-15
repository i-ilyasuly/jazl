// Medeo тілі: қазақша (негізгі, сөздік кілті) және орысша — мини апптағы тәртіппен (miniapp/src/i18n/index.ts).
// • t('Пакеттерім') → орысшада «Мои пакеты».
// • tt('{0} ұсыныс', [n]) — үлгі; орыс сөздігінде көпше түр: '{0} {0|предложение|предложения|предложений}'.
// • Тіл ауысқанда бет қайта жүктелмейді: LangProvider жаңа t беріп, бәрі қайта салынады.
// • figma-glossary.ru.json — Figma RU экрандарындағы аударма (837 жол). Ол мәтін ҮЛГІСІ ғана (деректер мысалы), сөздікке экран
//   кодқа көшкен сайын қажет жолдар ru.ts-ке қосылады — терминдер глоссарийдегідей болуы тиіс.
import * as Localization from 'expo-localization';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { prefs } from '@/lib/prefs';
import { RU } from './ru';

export type Lang = 'kk' | 'ru';

/** Орыс тіліндегі көпше түр: 1 → one, 2–4 → few, 5–20 → many (21 → one, 22 → few…) */
export function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
}

/** Мәнмәтінді кілт: 'Жоспарлау|ctx:tile' — қазақшасы бірдей, ал орысшасы орнына қарай басқа болғанда
 *  (жоспар бетінде батырма «Запланировать», «Қолдану» парағының тақтайшасында қысқа «План»). Қазақшада белгі көрінбейді. */
const CTX = '|ctx:';

export function translate(lang: Lang, key: string, vals?: readonly unknown[]): string {
  const i = key.indexOf(CTX);
  const bare = i < 0 ? key : key.slice(0, i);
  const tpl = lang === 'ru' ? RU[key] ?? RU[bare] ?? bare : bare;
  if (!vals) return tpl;
  return tpl.replace(/\{(\d+)\|([^|}]*)\|([^|}]*)\|([^}]*)\}|\{(\d+)\}/g, (_m, pi, one, few, many, i) =>
    pi !== undefined ? plural(Number(vals[Number(pi)]), one, few, many) : String(vals[Number(i)]));
}

/** Құрылғы тілі: орысша (ru, be, uk) болса — орыс, әйтпесе қазақ */
export function deviceLang(): Lang {
  const code = Localization.getLocales()[0]?.languageCode ?? '';
  return /^(ru|be|uk)$/i.test(code) ? 'ru' : 'kk';
}

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (k: string) => string; tt: (k: string, v: readonly unknown[]) => string; ready: boolean };
const LangCtx = createContext<Ctx | null>(null);

export function LangProvider({ children, initial }: { children: ReactNode; initial?: Lang }) {
  const [lang, setLangState] = useState<Lang>(initial ?? deviceLang());
  const [ready, setReady] = useState(Boolean(initial));
  useEffect(() => {
    if (initial) return;
    prefs.get('lang').then((v) => { if (v === 'kk' || v === 'ru') setLangState(v); setReady(true); });
  }, [initial]);
  const setLang = useCallback((l: Lang) => { setLangState(l); void prefs.set('lang', l); }, []);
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

/** Ақша: 6 000 ₸ (бос орын — тар бос орын емес, Figma-дағыдай қарапайым бос орын) */
export const money = (n: number) => `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ₸`;
