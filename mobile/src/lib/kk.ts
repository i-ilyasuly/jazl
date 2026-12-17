// Қазақ тілінің шағын ережелері (экран мәтіндері үшін).

const FRONT = /[әеөүіэ]/i;
const BACK = /[аоұұыуяю]/i;
const VOICELESS = /[кқпстфхцчшщ]$/i;

/** Барыс септігі: «Әсем» → «Әсемге», «Айгерім» → «Айгерімге», «Нұрлан» → «Нұрланға», «Асқат» → «Асқатқа».
 *  Кириллицасыз сөзге (латынша есім) жалғау жалғанбайды — null. */
export function dativeKk(word: string): string | null {
  const w = word.trim();
  if (!w || !/[а-яәғқңөұүһі]$/i.test(w)) return null;
  const vowels = w.toLowerCase().match(/[аәеиоөұүыіэюя]/g) ?? [];
  const last = vowels[vowels.length - 1] ?? `а`;
  const front = FRONT.test(last) || (last === `и` && !BACK.test(w));
  const hard = VOICELESS.test(w);
  return w + (hard ? (front ? `ке` : `қа`) : front ? `ге` : `ға`);
}
