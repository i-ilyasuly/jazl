// Тіл (42-құжат, 2026-12-23): қазақша (негізгі), орысша, ағылшынша. Пайдаланушы тілі — users.lang ('kk' | 'ru' | 'en').
// Мекеме мазмұны (атау, сипаттама) және хабарлама мәтіні бір ережемен: ағылшыншасы жоқ болса — орысшасы, ол да жоқ болса — қазақшасы.
export type Lang = "kk" | "ru" | "en";

/** users.lang → тіл (белгісіз мән — қазақша) */
export const langOf = (v: unknown): Lang => (v === "ru" || v === "en" ? v : "kk");

const ok = (s: string | null | undefined): s is string => typeof s === "string" && s.trim() !== "";

/** Тілге қарай мәтін: en → en ?? ru ?? kk; ru → ru ?? kk; kk → kk. Бос жол «жоқ» саналады. */
export function loc(lang: Lang, kk: string, ru?: string | null, en?: string | null): string {
  if (lang === "en") return ok(en) ? en : ok(ru) ? ru : kk;
  if (lang === "ru") return ok(ru) ? ru : kk;
  return kk;
}

/** Ақша: қазақша/орысша 6 000 ₸, ағылшынша 6,000 ₸ */
export const moneyIn = (lang: Lang, n: number) => `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, lang === "en" ? "," : " ")} ₸`;

/** Бірлік сөзінің ағылшыншасы (1 / қалғаны), мобиль қосымшадағыдай (mobile/src/catalog/dict.ts UNIT_EN). «бірлік» клиентке «unit» деп жазылмайды → use / uses */
const UNIT_EN: Record<string, [string, string]> = {
  дана: ["item", "items"], рет: ["visit", "visits"], кесе: ["cup", "cups"], стақан: ["glass", "glasses"], стакан: ["glass", "glasses"],
  донер: ["doner", "doners"], пицца: ["pizza", "pizzas"], комбо: ["combo", "combos"], бургер: ["burger", "burgers"], қию: ["haircut", "haircuts"], бірлік: ["use", "uses"],
  кофе: ["coffee", "coffees"], шаурма: ["shawarma", "shawarmas"], самса: ["samsa", "samsas"], латте: ["latte", "lattes"], американо: ["americano", "americanos"], капучино: ["cappuccino", "cappuccinos"], порция: ["portion", "portions"], сет: ["set", "sets"],
};
/** «3 doners», «1 use»: белгісіз кириллица сөз ағылшынша хабарға шықпайды */
export function unitEn(word: string | null | undefined, n: number): string {
  const w = (word ?? "").toLowerCase(), f = UNIT_EN[w] ?? (/^[a-z ]+$/i.test(w) && w ? [w, w] : UNIT_EN["бірлік"]);
  return Math.abs(n) === 1 ? f[0] : f[1];
}
/** Ай атаулары: «Dec 23», «in December» */
export const MON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTH_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
