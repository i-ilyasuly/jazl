// Уақыт мәтіні (Алматы уақыты, құрылғы белдеуі): «бүгін, 08:45», «кеше, 18:20», «ертең, 13:00», «12 қараша»; «22.12 дейін».
import { useEffect, useState } from 'react';

import { MON_KK, MON_RU, MONTHS_KK, MONTHS_RU, MONTH_FULL_KK, MONTH_FULL_RU, MONTH_IN_KK, MONTH_IN_RU, MONTH_SHORT_KK, MONTH_SHORT_RU } from '@/catalog/dict';
import type { Lang } from '@/i18n';

const pad = (n: number) => String(n).padStart(2, '0');
const dayStart = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };

export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const dayMonth = (d: Date, lang: Lang) => `${d.getDate()} ${(lang === 'ru' ? MON_RU : MON_KK)[d.getMonth()]}`;
/** «25 желтоқсанға» / «25 декабря» — «… дейін» / «до …» тіркесі үшін */
export const dayTo = (d: Date, lang: Lang) => `${d.getDate()} ${(lang === 'ru' ? MONTHS_RU : MONTHS_KK)[d.getMonth()]}`;
export const ddmm = (d: Date) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
export const monthName = (m: number, lang: Lang) => (lang === 'ru' ? MONTH_FULL_RU : MONTH_FULL_KK)[m];
export const monthIn = (m: number, lang: Lang) => (lang === 'ru' ? MONTH_IN_RU : MONTH_IN_KK)[m];
export const monthShort = (m: number, lang: Lang) => (lang === 'ru' ? MONTH_SHORT_RU : MONTH_SHORT_KK)[m];

/** Күн сөзі: бүгін / кеше / ертең, әйтпесе «12 қараша» */
export function dayWord(iso: string | Date, lang: Lang, t: (s: string) => string, now = new Date()) {
  const d = new Date(iso);
  const diff = Math.round((dayStart(d) - dayStart(now)) / 86_400_000);
  if (diff === 0) return t('бүгін');
  if (diff === -1) return t('кеше');
  if (diff === 1) return t('ертең');
  return dayMonth(d, lang);
}
export const when = (iso: string, lang: Lang, t: (s: string) => string) => `${dayWord(iso, lang, t)}, ${hhmm(new Date(iso))}`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Қазіргі уақыт (рендер таза болуы үшін — күйде; минут сайын жаңарады) */
export function useNow(ms = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}
