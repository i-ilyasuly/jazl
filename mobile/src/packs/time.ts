// Уақыт мәтіні (Алматы уақыты, құрылғы белдеуі): «бүгін, 08:45», «кеше, 18:20», «ертең, 13:00», «12 қараша»; «22.12 дейін».
import type { Lang } from '@/i18n';

const MON_KK = ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'];
const MON_RU = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const pad = (n: number) => String(n).padStart(2, '0');
const dayStart = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };

export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const dayMonth = (d: Date, lang: Lang) => `${d.getDate()} ${(lang === 'ru' ? MON_RU : MON_KK)[d.getMonth()]}`;
export const ddmm = (d: Date) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
export const monthName = (m: number, lang: Lang) => (lang === 'ru' ? ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'] : ['Қаңтар', 'Ақпан', 'Наурыз', 'Сәуір', 'Мамыр', 'Маусым', 'Шілде', 'Тамыз', 'Қыркүйек', 'Қазан', 'Қараша', 'Желтоқсан'])[m];
export const monthShort = (m: number, lang: Lang) => (lang === 'ru' ? ['ЯНВ', 'ФЕВ', 'МАР', 'АПР', 'МАЙ', 'ИЮН', 'ИЮЛ', 'АВГ', 'СЕН', 'ОКТ', 'НОЯ', 'ДЕК'] : ['ҚАҢ', 'АҚП', 'НАУ', 'СӘУ', 'МАМ', 'МАУ', 'ШІЛ', 'ТАМ', 'ҚЫР', 'ҚАЗ', 'ҚАР', 'ЖЕЛ'])[m];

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
