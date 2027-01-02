// Хабарламаларды пішімдеу (уақыт, ақша, тіл) және әдепкі баптаулар.
import { loc, MON_EN, moneyIn, type Lang } from "../core/i18n.js";

export const tz = { timeZone: "Asia/Almaty" } as const;
export const hm = (d: Date) => d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", ...tz });
export const ymd = (d: Date) => d.toLocaleDateString("sv-SE", tz);
export const MON = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
export const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const MON_RU = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
export type { Lang };
export type Txt = string | { kk: string; ru: string; en?: string };
export const L = (kk: string, ru: string, en?: string): Txt => ({ kk, ru, ...(en ? { en } : {}) });
export const pick = (t: Txt, l: Lang) => (typeof t === "string" ? t : l === "en" ? t.en ?? t.ru : t[l]);

/** «бүгін 14:30», «ертең 14:00», «21 қараша 10:00» */
export function when(d: Date, now = new Date(), l: Lang = "kk") {
  const day = ymd(d); const t = hm(d);
  const word = (kk: string, ru: string, en: string) => (l === "en" ? en : l === "ru" ? ru : kk);
  if (day === ymd(now)) return `${word("бүгін", "сегодня", "today")} ${t}`;
  if (day === ymd(new Date(now.getTime() + 86400_000))) return `${word("ертең", "завтра", "tomorrow")} ${t}`;
  const m = Number(day.slice(5, 7)) - 1, dd = Number(day.slice(8, 10));
  return l === "en" ? `${MON_EN[m]} ${dd} ${t}` : `${dd} ${(l === "ru" ? MON_RU : MON)[m]} ${t}`;
}
export const whenL = (d: Date) => ({ kk: when(d, new Date(), "kk"), ru: when(d, new Date(), "ru"), en: when(d, new Date(), "en") });
export const dm = (d: Date) => { const x = ymd(d); const en = `${MON_EN[Number(x.slice(5, 7)) - 1]} ${Number(x.slice(8, 10))}`; const n = `${x.slice(8, 10)}.${x.slice(5, 7)}`; return { kk: n, ru: n, en }; };
export const head = (t: string) => t.split(" · ")[0];
export const titleEn = (title: string, ru?: string | null, en?: string | null) => loc("en", head(title), ru, en);
export const moneyEn = (n: number) => moneyIn("en", n);
export const money = (n: number) => n.toLocaleString("ru-RU").replace(/[\s,]/g, " ") + " ₸";
export const short = (f: string, l: string | null) => (l ? `${f} ${l.slice(0, 1)}.` : f);
export const hourAt = (d: Date) => Number(d.toLocaleString("en-GB", { hour: "2-digit", hour12: false, ...tz })) % 24;

export const venuePrefDefaults = { newOrder: true, newReview: true, daily: true, paymentSent: true, orderFailed: true, offerEnding: false, pin: false };
export type VenuePref = keyof typeof venuePrefDefaults;
export const clientPrefDefaults = { expiry: true, rating: true, offers: true, promo: false };
export const adminPrefDefaults = { complaint: true, payFail: true, pos: true, priceDrop: true, application: true, moderation: true, daily: true, weekly: false, quiet: true };
export type AdminPref = keyof typeof adminPrefDefaults;
export const URGENT: AdminPref[] = ["complaint", "payFail", "pos", "priceDrop"];
