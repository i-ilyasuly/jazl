// «Пакетке не кіреді» карточкасының мәтіні (Патша бекіткен, 2026-12-28): тақырыбы «10 кесе · Латте 300 мл», астында ✓ кіретіні, ✕ кірмейтіні.
// Дереккөзі: мекеме панельде жазған құрамы (composition) мен «кірмейдісі» (excludes) — әр жолы бөлек; үлгі карточкаларда — includes тізімі.
// Ескі деректе (excludes жоқ) «… кірмейді» деп аяқталған жол кіретіндердің арасында тұр — оны өзіміз танып, ✕-ке шығарамыз: «Сироп кірмейді» қасында ✓ тұрмауы керек.
import type { OfferDetails, Seg, SrvOffer } from '@/catalog/types';
import { packTexts } from '@/catalog/model';
import { content, translate, type Lang } from '@/i18n';
import { choiceItem, choiceTitle } from '@/packs/Choice';

/** Тақырып осыдан ұзын болса екі жолға түседі — онда құрамы ✓ жолына көшеді */
const TITLE_MAX = 34;
const NOT = [/кірмейді\.?$/i, /(^|\s)не (вход|включ)/i, /\bnot included\b|\bexcluded\b/i];
const isExcluded = (s: string) => NOT.some((r) => r.test(s));
const flat = (x: Seg) => (typeof x === 'string' ? x : 'g' in x ? x.g : x.b);
const lines = (s: string | null | undefined) => (s ?? '').split('\n').map((x) => x.replace(/^\s*[•\-–—]\s*/, '').trim()).filter(Boolean);
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Тізім ішінде кіші әріппен: «сиыр сүті, бадам сүті». Латын әрпі бар сөз (Coca-Cola) өзгермейді */
const lower = (s: string) => (/[A-Za-z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

export type OfferContents = { title: string; yes: string[]; no: string[] };

export function offerContents({ details, kind, units, word, lang }: { details: OfferDetails | null; kind: SrvOffer['kind']; units: number; /** «кесе», «чашек» — санына қарай */ word: string; lang: Lang }): OfferContents {
  const d = details ?? {};
  const tt = (key: string, v: readonly unknown[]) => translate(lang, key, v);
  const x = packTexts(d, lang);
  const comp = lines(content(lang, d.composition, d.compositionRu, d.compositionEn));
  const all = comp.length ? comp : (x.includes ?? []).map(flat);
  const yes = all.filter((s) => !isExcluded(s));
  const seenNo = new Set<string>();
  const no = [...all.filter(isExcluded), ...lines(x.excludes)].filter((s) => {
    const k = s.toLowerCase();
    if (seenNo.has(k)) return false;
    seenNo.add(k);
    return true;
  });

  let title = `${units} ${word}`;
  const p = d.portion;
  const unit = (u: string) => (u === 'g' ? translate(lang, 'г') : u === 'ml' ? translate(lang, 'мл') : u === 'min' ? translate(lang, 'мин') : u === 'kg' ? translate(lang, 'кг') : u === 'l' ? translate(lang, 'л') : u === 'cm' ? translate(lang, 'см') : u === 'pcs' ? translate(lang, 'дана') : u);
  const size = p ? `${String(p.value).replace('.', lang === 'en' ? '.' : ',')} ${unit(p.unit)}` : null;
  if (size && kind !== 'hair') title = `${title} · ${size}`;
  else if (yes[0] && `${title} · ${yes[0]}`.length <= TITLE_MAX) title = `${title} · ${yes.shift()}`;

  for (const ch of d.choices ?? []) yes.push(tt('{0} таңдауыңызша: {1}', [choiceTitle(ch, lang), ch.items.map((it, i) => lower(choiceItem(ch, i, lang) ?? it)).join(', ')]));
  if (kind === 'hair') {
    const time = x.duration || (size ? `≈ ${size}` : null);
    if (time) yes.push(tt('Бір келу {0}', [time]));
  } else {
    if (x.take) yes.push(upper(x.take));
    if (x.duration) yes.push(tt('Шамамен {0} ішінде дайын', [x.duration]));
  }
  return { title, yes, no };
}
