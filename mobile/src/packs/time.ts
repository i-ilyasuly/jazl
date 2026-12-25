// Уақыт мәтіні (Алматы уақыты, құрылғы белдеуі): «бүгін, 08:45», «кеше, 18:20», «ертең, 13:00», «12 қараша»; «22.12 дейін».
// Ағылшыншада ай алдымен келеді: «Dec 12», «until Dec 22» (42-құжат §5). Тілге қарай мән — byLang (тіл жетіспесе TypeScript қате береді).
import { useEffect, useState } from 'react';

import { MON_EN, MON_KK, MON_RU, MONTHS_KK, MONTHS_RU, MONTH_FULL_EN, MONTH_FULL_KK, MONTH_FULL_RU, MONTH_IN_KK, MONTH_IN_RU, MONTH_SHORT_KK, MONTH_SHORT_RU } from '@/catalog/dict';
import { byLang, type Lang } from '@/i18n';

/** Қазақстан уақыты — UTC+5 (2024-03-01-ден бүкіл ел). Ескі Android-та белдеу UTC+6 болып қалады, шетелде — бөлек: ондай телефонда «13:00» басқа сәт
 *  болып кетер еді. Жоспардың уақыты мекеменің сағатымен саналады.
 *  wall — сәтті «Алматыдағы қабырға сағатына» айналдырады: getHours/getDate/… сонда Алматы мәнін береді. unwall — кері (сәтке). */
const KZ = 300;
export const wall = (x: Date | string | number) => { const d = new Date(x); return new Date(d.getTime() + (KZ + d.getTimezoneOffset()) * 60_000); };
export const unwall = (w: Date) => new Date(w.getTime() - (KZ + w.getTimezoneOffset()) * 60_000);

const pad = (n: number) => String(n).padStart(2, '0');
const dayStart = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };

export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** «12 қараша» / «12 ноября» / «Nov 12» */
export const dayMonth = (d: Date, lang: Lang) => byLang(lang, { kk: `${d.getDate()} ${MON_KK[d.getMonth()]}`, ru: `${d.getDate()} ${MON_RU[d.getMonth()]}`, en: `${MON_EN[d.getMonth()]} ${d.getDate()}` });
/** «25 желтоқсанға» / «25 декабря» / «Dec 25» — «… дейін» / «до …» / «until …» тіркесі үшін */
export const dayTo = (d: Date, lang: Lang) => byLang(lang, { kk: `${d.getDate()} ${MONTHS_KK[d.getMonth()]}`, ru: `${d.getDate()} ${MONTHS_RU[d.getMonth()]}`, en: `${MON_EN[d.getMonth()]} ${d.getDate()}` });
export const ddmm = (d: Date) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
export const monthName = (m: number, lang: Lang) => byLang(lang, { kk: MONTH_FULL_KK, ru: MONTH_FULL_RU, en: MONTH_FULL_EN })[m];
/** «Қарашада» / «В ноябре» / «in November» — «{0} үнемдедіңіз» сияқты үлгі үшін */
export const monthIn = (m: number, lang: Lang) => byLang(lang, { kk: MONTH_IN_KK[m], ru: MONTH_IN_RU[m], en: `in ${MONTH_FULL_EN[m]}` });
/** «ҚАР» / «НОЯ» / «NOV» */
export const monthShort = (m: number, lang: Lang) => byLang(lang, { kk: MONTH_SHORT_KK, ru: MONTH_SHORT_RU, en: MON_EN.map((x) => x.toUpperCase()) })[m];

/** Күн сөзі: бүгін / кеше / ертең, әйтпесе «12 қараша» (ағылшыншада «Nov 12») */
export function dayWord(iso: string | Date, lang: Lang, t: (s: string) => string, now: Date | number = new Date()) {
  const d = wall(iso);
  const n = wall(now);
  const diff = Math.round((dayStart(d) - dayStart(n)) / 86_400_000);
  if (diff === 0) return t('бүгін');
  if (diff === -1) return t('кеше');
  if (diff === 1) return t('ертең');
  return dayMonth(d, lang);
}
export const when = (iso: string, lang: Lang, t: (s: string) => string) => `${dayWord(iso, lang, t)}, ${hhmm(wall(iso))}`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Қазіргі уақыт (рендер таза болуы үшін — күйде; минут сайын жаңарады) */
export function useNow(ms = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}
