// Каталог → экран деректері (Figma 02 «Басты + Дүкен», 03 «Карточкалар», 14 «Іздеу», 21 «Карта»). Таза функциялар — тестіленеді.
// Ережелер (жұмыс уақыты — backend hours.ts-пен бірдей):
// • Карточка атауы — пакет атауы (details.packName; орысшасы packNameRu, ағылшыншасы packNameEn; жоқ болса i18n content() ережесімен). Пакет атауы жоқ болса — өнім атауы.
// • Өнім жолы — «Тауық донері · 4 дана» (орысшада titleRu не өнім сөздігі + орысша бірлік: «Куриный донер · 4 шт.»; ағылшыншада titleEn не сөздік: «Chicken doner · 4 items»).
// • Ескі баға = бір бірліктің қалыпты бағасы × бірлік саны; жеңілдік % және бір бірлік бағасы осыдан.
// • Ақылы белгілер тек екеу: «Ыстық» (hot) және «ТОП» (top) — Патша шешімі (2026-11-29), жүйелік белгілер көрсетілмейді.
// • Қашықтық — ең жақын белсенді филиалға дейін (гаверсинус), орналасу рұқсаты болса ғана.
// • Іздеу — каталогтың өзінен (пакет атауы, өнім, санат+кілт сөздер, құрам, мекеме; екі тілде, қазақ әріптері бірдейленеді).
//   Ағылшынша іздеу: «coffee», «haircut», «burger» — өнім сөздігінің ағылшынша атауы және санат сөздері (KIND_WORDS) арқылы қазақша/орысша ұсынысты да табады.
//   Сервердегі /v1/catalog/search пакет атауы мен кілт сөздерді іздемейді — сондықтан клиентте (каталог шағын, пилотқа жеткілікті).
import { byLang, content, currentLang, decimal, plural, pluralEn, translate, type Lang } from '@/i18n';
import { cityKey } from '@/onboarding/cities';
import { DOW_KK, DOW_RU, KIND_WORDS, LETTERS, LOC_DIGIT, LOC_TENS, MON_S_EN, MON_S_KK, MON_S_RU, PRODUCTS, UNIT_EN, UNIT_RU, WEEKDAY_EN } from './dict';
import type { Catalog, Day, Hours, Kind, OfferDetails, Seg, SrvBranch, SrvOffer, SrvVenue } from './types';

export type LatLng = { lat: number; lng: number };
export type Promo = 'hot' | 'top' | null;

export type OfferVM = {
  slug: string; kind: Kind; venueSlug: string; venueName: string; city?: string;
  name: string; product: string; base: string; qty: string; unitWord: string; units: number;
  /** «4 донер», «10 американо» (орысшада көпше түрімен) — Duet 16 «Сізге ұнауы мүмкін» жолы */
  unitsText: string;
  price: number; oldPrice: number; discount: number; unitPrice: number;
  /** sold — барлық сатылған пакет («48 адам алды»); active — қазір белсенді пакеттер (карточкадағы 👥 белгісі) */
  promo: Promo; photo: string | null; sold: number; active: number; km: number | null; createdAt: string; order: number; validDays: number;
  /** Айлық лимиттен қалғаны (null — лимитсіз) және бөліп төлеу айлары (Figma 03 1Б/2Б белгілері, Патша 2026-12-01) */
  left: number | null; monthly: number | null; installment: number[] | null;
  /** Мекеменің рейтингі мен пікір саны (карточкадағы ★ белгісі — тек 4,7+ және ≥10 пікір, catalog/badges.ts) */
  rating: number | null; reviews: number;
  /** Шектелген филиал ID тізімі (null — барлық филиалда жарамды) */
  branches?: string[] | null;
  /** Рұқсат етілген филиалдар бойынша ашық күйі мен жеткізу (#22) */
  open?: boolean | null;
  courier?: boolean;
  search: { name: string; title: string; cat: string; comp: string; venue: string };
};
export type VenueVM = {
  slug: string; name: string; kind: Kind; city?: string; rating: number | null; reviews: number;
  branch: SrvBranch | null; km: number | null; open: boolean | null; offers: number; fromPrice: number | null; maxDiscount: number | null;
  /** Белгі/тізім суреті: мекеме логотипі каталогта жоқ — бірінші ұсынысының фотосы (жоқ болса — санат суреті) */
  photo: string | null;
};

/** Таңдалған қала бойынша сүзу (city өрісі жоқ ескі мок деректерге де қауіпсіз) */
export const inCity = <T extends { city?: string }>(list: T[], city: string) => {
  const k = cityKey(city);
  return list.filter((x) => !x.city || cityKey(x.city) === k);
};

const norm1 = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const product = (kk: string) => PRODUCTS.find((p) => norm1(p[0]) === norm1(kk));
export const ruOf = (kk: string) => product(kk)?.[1] ?? null;
export const enOf = (kk: string) => product(kk)?.[3] ?? null;
/** Өнім атауы тілге қарай: сөздікте бар болса — сөздіктен, әйтпесе content() ережесі (en → ru → kk) */
export const productName = (kk: string, lang: Lang) => byLang(lang, { kk, ru: ruOf(kk) ?? kk, en: enOf(kk) ?? ruOf(kk) ?? kk });

/** Сервер мәтініндегі атау (сыйлық, тапсырыс, чек): «Тауық донері · 4 дана» → «Тауық донері» / titleRu / titleEn не сөздік (en → ru → kk) */
export function nameOf(o: { title?: string | null; titleRu?: string | null; titleEn?: string | null }, lang: Lang) {
  const base = (o.title ?? '').split(' · ')[0];
  return byLang(lang, { kk: base, ru: o.titleRu || base, en: o.titleEn?.trim() || enOf(base) || o.titleRu || base });
}

/** Бірлік сөзі санға қарай: «донер» → «донера» / «doners». Ағылшыншада белгісіз кириллица сөз клиентке шықпайды: use / uses. */
export function unitWord(w: string, n: number, lang: Lang) {
  if (lang === 'kk') return w;
  if (lang === 'ru') { const f = UNIT_RU[w.toLowerCase()]; return f ? plural(n, ...f) : w; }
  const e = UNIT_EN[w.toLowerCase()];
  return e ? pluralEn(n, ...e) : /[а-яёәғқңөұүһі]/i.test(w) ? pluralEn(n, 'use', 'uses') : w;
}

/** «Тауық донері · 4 дана» → орысшада «Куриный донер · 4 шт.», ағылшыншада «Chicken doner · 4 items» */
export function productLine(o: Pick<SrvOffer, 'title' | 'titleRu'> & { titleEn?: string | null }, lang: Lang) {
  const m = / · (\d+) (\S+)$/.exec(o.title);
  const base = o.title.split(' · ')[0];
  if (lang === 'kk') return o.title;
  const name = byLang(lang, {
    kk: base,
    ru: o.titleRu?.trim() || ruOf(base) || base,
    en: o.titleEn?.trim() || enOf(base) || o.titleRu?.trim() || ruOf(base) || base,
  });
  return m ? `${name} · ${m[1]} ${unitWord(m[2], Number(m[1]), lang)}` : name;
}

export const discountOf = (price: number, oldPrice: number) => (oldPrice > 0 ? Math.max(0, Math.round((1 - price / oldPrice) * 100)) : 0);

export function distanceKm(a: LatLng, b: LatLng) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
/** 1,2 км (бір ондық, үтірмен — Figma); ағылшыншада 1.2 km */
export const fmtKm = (km: number, lang: Lang = currentLang()) => `${decimal((Math.round(km * 10) / 10).toFixed(1), lang)} ${translate(lang, 'км')}`;

export function allowedBranches(v: SrvVenue, o: Pick<SrvOffer, 'rules'>): SrvBranch[] {
  const ids = o.rules?.branches;
  if (Array.isArray(ids) && ids.length > 0) {
    const f = v.branches.filter((b) => ids.includes(b.id));
    if (f.length > 0) return f;
  }
  return v.branches;
}

function nearestIn(list: SrvBranch[], here: LatLng | null): { branch: SrvBranch | null; km: number | null } {
  const bs = list.filter((b) => b.lat !== null && b.lng !== null);
  if (!bs.length) return { branch: list[0] ?? null, km: null };
  if (!here) return { branch: bs[0], km: null };
  let best = bs[0], d = Infinity;
  for (const b of bs) { const x = distanceKm(here, { lat: b.lat!, lng: b.lng! }); if (x < d) { d = x; best = b; } }
  return { branch: best, km: Math.round(d * 10) / 10 };
}

// Жұмыс уақыты — Алматы уақытымен (UTC+5, packs/time.ts пен backend hours.ts-пен бірдей).
const KZ_MS = 300 * 60_000;
const pad2 = (n: number) => String(n).padStart(2, '0');
const HM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const isHm = (t: unknown): t is string => typeof t === 'string' && HM_RE.test(t);
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const inRange = (min: number, open: string, close: string) => { const a = toMin(open), b = toMin(close); return b > a ? min >= a && min < b : min >= a || min < b; };
export function almaty(now: Date) {
  const x = new Date(now.getTime() + KZ_MS);
  return {
    date: `${x.getUTCFullYear()}-${pad2(x.getUTCMonth() + 1)}-${pad2(x.getUTCDate())}`,
    min: x.getUTCHours() * 60 + x.getUTCMinutes(),
    dow: (x.getUTCDay() + 6) % 7,
  };
}
const isBranch = (x: SrvBranch | Hours): x is SrvBranch => Boolean(x && typeof x === 'object' && 'id' in x && 'address' in x);

export const isOfferSaleExpired = (o: Pick<SrvOffer, 'saleUntil'>, now = new Date()) => Boolean(o.saleUntil && o.saleUntil < almaty(now).date);
export const isOfferSoldOut = (o: Pick<SrvOffer, 'limit'>) => o.limit?.monthly != null && (o.limit.left ?? 0) <= 0;

export type BranchOpenStatus = { open: boolean | null; reason?: 'closed_until' | 'holiday' | '247' | 'schedule' | 'unknown'; until?: string | null; closes?: string | null };
export function branchOpenStatus(b: SrvBranch, now = new Date()): BranchOpenStatus {
  if (b.closedUntil && new Date(b.closedUntil).getTime() > now.getTime()) {
    return { open: false, reason: 'closed_until', until: b.closedUntil };
  }
  const p = almaty(now);
  const yDate = almaty(new Date(now.getTime() - 86_400_000)).date;
  const hols = Array.isArray(b.holidays) ? b.holidays : [];
  const yHol = hols.find((x) => x.from <= yDate && yDate <= x.to);
  if (yHol && !yHol.closed && isHm(yHol.open) && isHm(yHol.close) && toMin(yHol.close) <= toMin(yHol.open) && p.min < toMin(yHol.close)) {
    return { open: true, reason: 'holiday', closes: yHol.close };
  }
  const tHol = hols.find((x) => x.from <= p.date && p.date <= x.to);
  if (tHol) {
    if (tHol.closed || !isHm(tHol.open) || !isHm(tHol.close)) return { open: false, reason: 'holiday' };
    const open = inRange(p.min, tHol.open, tHol.close) && !(toMin(tHol.close) <= toMin(tHol.open) && p.min < toMin(tHol.close));
    return { open, reason: 'holiday', closes: open ? tHol.close : null };
  }
  if (b.is247) return { open: true, reason: '247', closes: null };
  const h = b.hours;
  if (!h) return { open: false, reason: 'unknown' };
  if (Array.isArray(h.days) && h.days.length === 7) {
    const d: Day = h.days[p.dow], y: Day = h.days[(p.dow + 6) % 7];
    if (!yHol && y?.on && isHm(y.open) && isHm(y.close) && toMin(y.close) <= toMin(y.open) && p.min < toMin(y.close)) return { open: true, reason: 'schedule', closes: y.close };
    const open = Boolean(d?.on && isHm(d.open) && isHm(d.close)) && inRange(p.min, d.open, d.close) && !(toMin(d.close) <= toMin(d.open) && p.min < toMin(d.close));
    return { open, reason: 'schedule', closes: open ? d.close : null };
  }
  if (Array.isArray(h.daily) && h.daily.length === 2 && isHm(h.daily[0]) && isHm(h.daily[1])) {
    if (!yHol && toMin(h.daily[1]) <= toMin(h.daily[0]) && p.min < toMin(h.daily[1])) {
      return { open: true, reason: 'schedule', closes: h.daily[1] };
    }
    const open = inRange(p.min, h.daily[0], h.daily[1]) && !(toMin(h.daily[1]) <= toMin(h.daily[0]) && p.min < toMin(h.daily[1]));
    return { open, reason: 'schedule', closes: open ? h.daily[1] : null };
  }
  return { open: false, reason: 'unknown' };
}

export function isOpen(target: SrvBranch | Hours, now = new Date()): boolean | null {
  if (isBranch(target)) return branchOpenStatus(target, now).open;
  const h = target;
  if (!h) return null;
  const p = almaty(now);
  if (Array.isArray(h.days) && h.days.length === 7) {
    const d: Day = h.days[p.dow], y: Day = h.days[(p.dow + 6) % 7];
    if (y?.on && isHm(y.open) && isHm(y.close) && toMin(y.close) <= toMin(y.open) && p.min < toMin(y.close)) return true;
    return Boolean(d?.on && isHm(d.open) && isHm(d.close)) && inRange(p.min, d.open, d.close) && !(toMin(d.close) <= toMin(d.open) && p.min < toMin(d.close));
  }
  if (Array.isArray(h.daily) && h.daily.length === 2 && isHm(h.daily[0]) && isHm(h.daily[1])) return inRange(p.min, h.daily[0], h.daily[1]);
  return null;
}

export function pickOfferBranch(list: SrvBranch[], here: LatLng | null, now = new Date()): { branch: SrvBranch | null; km: number | null } {
  if (!list.length) return { branch: null, km: null };
  if (here) {
    const withCoords = list.filter((b) => b.lat !== null && b.lng !== null);
    if (withCoords.length) return nearestIn(withCoords, here);
  }
  const openList = list.filter((b) => branchOpenStatus(b, now).open === true);
  return nearestIn(openList.length ? openList : list, null);
}

export function buildOfferVM(o: SrvOffer, v: SrvVenue, lang: Lang, here: LatLng | null, order = 0, now = new Date()): OfferVM {
  const allowed = allowedBranches(v, o);
  const { km } = pickOfferBranch(allowed, here, now);
  const statuses = allowed.map((b) => branchOpenStatus(b, now).open);
  const open = !statuses.length ? null : statuses.some((s) => s === true) ? true : statuses.some((s) => s === false) ? false : null;
  const courier = allowed.some((b) => Boolean(b.allowsCourier));
  const d = o.details ?? {};
  const pkKk = d.packName?.trim() || '', pkRu = d.packNameRu?.trim() || '', pkEn = d.packNameEn?.trim() || '';
  const product = productLine(o, lang);
  const base = o.title.split(' · ')[0];
  const oldPrice = o.regularUnitPrice * o.units;
  return {
    slug: o.slug, kind: o.kind, venueSlug: o.venueSlug, venueName: v.name, city: v.city,
    name: content(lang, pkKk, pkRu, pkEn) || product.split(' · ')[0],
    product, base: product.split(' · ')[0], qty: product.split(' · ')[1] ?? `${o.units} ${unitWord(o.unitName, o.units, lang)}`,
    unitWord: unitWord(o.unitName, 1, lang), units: o.units, unitsText: `${o.units} ${unitWord(o.unitName, o.units, lang)}`,
    price: o.price, oldPrice, discount: discountOf(o.price, oldPrice), unitPrice: Math.round(o.price / Math.max(1, o.units)),
    promo: d.promo === 'hot' || d.promo === 'top' ? d.promo : null,
    photo: o.photos?.[0] ?? null, sold: o.stats?.sold ?? 0, active: o.stats?.active ?? 0, km, validDays: o.validDays, createdAt: o.createdAt, order,
    left: o.limit?.monthly != null ? (o.limit.left ?? 0) : null, monthly: o.limit?.monthly ?? null, installment: o.rules?.installment?.length ? o.rules.installment : null,
    rating: v.rating, reviews: v.reviewsCount,
    branches: Array.isArray(o.rules?.branches) && o.rules!.branches!.length > 0 ? o.rules!.branches : null,
    open, courier,
    search: {
      name: [pkKk, pkRu, pkEn].filter(Boolean).join(' '), title: [base, o.titleRu, ruOf(base), o.titleEn, enOf(base)].filter(Boolean).join(' '),
      cat: [o.category, ...(d.keywords ?? []), KIND_WORDS[o.kind]].filter(Boolean).join(' '),
      comp: [d.composition, d.compositionRu, d.compositionEn].filter(Boolean).join(' '), venue: v.name,
    },
  };
}

export function buildOffers(cat: Catalog, lang: Lang, here: LatLng | null, now = new Date()): OfferVM[] {
  const venues = new Map(cat.venues.map((v) => [v.slug, v]));
  return cat.offers
    .filter((o) => o.status === 'active' && !isOfferSaleExpired(o, now) && !isOfferSoldOut(o) && venues.has(o.venueSlug))
    .map((o, i) => buildOfferVM(o, venues.get(o.venueSlug)!, lang, here, i, now));
}

export function buildVenues(cat: Catalog, offers: OfferVM[], here: LatLng | null, now = new Date()): VenueVM[] {
  return cat.venues.map((v) => {
    const statuses = v.branches.map((b) => ({ b, s: branchOpenStatus(b, now).open }));
    const openBranches = statuses.filter((x) => x.s === true).map((x) => x.b);
    const { branch, km } = nearestIn(openBranches.length ? openBranches : v.branches, here);
    const open = !statuses.length ? null : openBranches.length > 0 ? true : statuses.some((x) => x.s === false) ? false : null;
    const mine = offers.filter((o) => o.venueSlug === v.slug);
    return {
      slug: v.slug, name: v.name, kind: v.kind, city: v.city, rating: v.rating, reviews: v.reviewsCount, branch, km,
      open, offers: mine.length,
      fromPrice: mine.length ? Math.min(...mine.map((o) => o.price)) : null,
      maxDiscount: mine.length ? Math.max(...mine.map((o) => o.discount)) : null,
      photo: mine.find((o) => o.photo)?.photo ?? null,
    };
  }).filter((v) => v.offers > 0);
}

// ── Іздеу ──
const MAP: Record<string, string> = Object.fromEntries(LETTERS.split(' ').map((p) => [p[0], p[1]]));
export function norm(s: string) {
  let out = '';
  for (const ch of s.toLowerCase()) { const m = MAP[ch] ?? ch; out += /[\p{L}\p{N}]/u.test(m) ? m : ' '; }
  return out;
}
const words = (q: string) => norm(q).split(' ').filter(Boolean);
const W = { name: 100, title: 50, cat: 35, comp: 15, venue: 25 } as const;
/** 0 — сәйкес емес; көп болған сайын маңыздырақ. Әр сөз әйтеуір бір өрісте табылуы керек. */
export function score(o: OfferVM, q: string): number {
  const ws = words(q); if (!ws.length) return 0;
  const f = { name: norm(o.search.name), title: norm(o.search.title), cat: norm(o.search.cat), comp: norm(o.search.comp), venue: norm(o.search.venue) };
  let total = 0;
  for (const w of ws) {
    let best = 0;
    for (const k of Object.keys(W) as (keyof typeof W)[]) {
      const t = f[k]; if (!t.includes(w)) continue;
      const toks = t.split(' ').filter(Boolean);
      best = Math.max(best, W[k] * (toks.includes(w) ? 1 : toks.some((x) => x.startsWith(w)) ? 0.8 : 0.5));
    }
    if (!best) return 0;
    total += best;
  }
  const nq = ws.join(' '), nn = norm(o.search.name).split(' ').filter(Boolean).join(' ');
  if (nn && nn === nq) total += 1000;
  return total;
}

// ── Сұрыптау ── Дүкен: Жақын / Арзан / Тиімді / Жаңа (02-3). Іздеу: Сәйкестігі / Жақын / Бағасы төмен / Үнемі көп / Жаңа (14-E).
export type SortKey = 'relevance' | 'near' | 'cheap' | 'best' | 'new' | 'rating';
export function sortOffers(list: OfferVM[], key: SortKey, q = ''): OfferVM[] {
  const a = [...list];
  const byOrder = (x: OfferVM, y: OfferVM) => x.order - y.order;
  if (key === 'near') a.sort((x, y) => (x.km ?? Infinity) - (y.km ?? Infinity) || byOrder(x, y));
  else if (key === 'cheap') a.sort((x, y) => x.price - y.price || byOrder(x, y));
  else if (key === 'best') a.sort((x, y) => y.discount - x.discount || byOrder(x, y));
  else if (key === 'new') a.sort((x, y) => y.createdAt.localeCompare(x.createdAt) || byOrder(x, y));
  // «Рейтингі жоғары» (Duet 13, сұрыптау парағы v1-a): мекеме рейтингі, тең болса — пікір саны көбі; рейтингсіздер соңында
  else if (key === 'rating') a.sort((x, y) => (y.rating ?? -1) - (x.rating ?? -1) || y.reviews - x.reviews || byOrder(x, y));
  else if (q) a.sort((x, y) => score(y, q) - score(x, q) || byOrder(x, y));
  else a.sort(byOrder);
  return a;
}

/** «Апта ұсынысы»: ТОП белгілі ұсыныстардың ең көп сатылғаны; ТОП жоқ болса — жеңілдігі ең үлкені */
export function weekPick(list: OfferVM[]): OfferVM | null {
  const top = list.filter((o) => o.promo === 'top').sort((a, b) => b.sold - a.sold || a.order - b.order);
  return top[0] ?? [...list].sort((a, b) => b.discount - a.discount || a.order - b.order)[0] ?? null;
}

/** Келесі ашылу уақыты (жабық кезде): inDays 0 — бүгін, 1 — ертең, 2..7 — апта күні (Алматы уақыты) */
export function nextOpen(target: SrvBranch | Hours, now = new Date()): { inDays: number; dow: number; time: string } | null {
  const b = isBranch(target) ? target : null;
  if (b?.closedUntil && new Date(b.closedUntil).getTime() > now.getTime()) return null;
  const h = b ? b.hours : (target as Hours);
  const hols = b && Array.isArray(b.holidays) ? b.holidays : [];
  const p = almaty(now);
  for (let k = 0; k <= 7; k++) {
    const dp = k === 0 ? p : almaty(new Date(now.getTime() + k * 86_400_000));
    const hol = hols.find((x) => x.from <= dp.date && dp.date <= x.to);
    if (hol) {
      if (hol.closed || !isHm(hol.open) || !isHm(hol.close)) continue;
      if (k === 0 && toMin(hol.open) <= p.min) continue;
      return { inDays: k, dow: dp.dow, time: hol.open };
    }
    if (b?.is247) return { inDays: k, dow: dp.dow, time: '00:00' };
    if (!h) return null;
    if (Array.isArray(h.days) && h.days.length === 7) {
      const d = h.days[dp.dow];
      if (!d?.on || !isHm(d.open) || !isHm(d.close) || (k === 0 && toMin(d.open) <= p.min)) continue;
      return { inDays: k, dow: dp.dow, time: d.open };
    }
    if (Array.isArray(h.daily) && h.daily.length === 2 && isHm(h.daily[0]) && isHm(h.daily[1])) {
      if (k === 0 && toMin(h.daily[0]) <= p.min) continue;
      return { inDays: k, dow: dp.dow, time: h.daily[0] };
    }
    return null;
  }
  return null;
}

// Қазақша жатыс септігі: уақыттың соңғы оқылатын санына қарай (10:00-да, 09:00-да, 08:30-да, 11:15-те)
function locSuffix(time: string): string {
  const [hh, mm] = time.split(':').map(Number);
  const n = mm ? mm : hh;
  return n % 10 ? LOC_DIGIT[n % 10] : LOC_TENS[n] ?? LOC_DIGIT[1];
}
/** Ашық кезде бүгін жабылатын уақыт (түнгі ауысымда — кешегі күннің жабылуы), Алматы уақыты */
export function closesAt(target: SrvBranch | Hours, now = new Date()): string | null {
  if (isBranch(target)) return branchOpenStatus(target, now).closes ?? null;
  const h = target;
  if (!h || !isOpen(h, now)) return null;
  const p = almaty(now);
  if (Array.isArray(h.days) && h.days.length === 7) {
    const d: Day = h.days[p.dow], y: Day = h.days[(p.dow + 6) % 7];
    if (y?.on && isHm(y.open) && isHm(y.close) && toMin(y.close) <= toMin(y.open) && p.min < toMin(y.close)) return y.close;
    return isHm(d?.close) ? d.close : null;
  }
  if (Array.isArray(h.daily) && h.daily.length === 2 && isHm(h.daily[1])) return h.daily[1];
  return null;
}
// Барыс септігі жатыстан: -да → -ға, -де → -ге, -та → -қа, -те → -ке (22:00-ге, 10:00-ға, 14:40-қа)
const DAT: Record<string, string> = { да: `ға`, де: `ге`, та: `қа`, те: `ке` };
/** «19:00-ға дейін» / «до 19:00» / «until 19:00» (дұрыс қазақ барыс септігі) */
export function timeUntilText(time: string, lang: Lang): string {
  return byLang(lang, { kk: `${time}-${DAT[locSuffix(time)] ?? `ге`} дейін`, ru: `до ${time}`, en: `until ${time}` });
}
/** «10:00-да ашылады» / «откроется в 10:00» / «opens at 10:00» (дұрыс қазақ жатыс септігі) */
export function timeOpenText(time: string, lang: Lang): string {
  return byLang(lang, { kk: `${time}-${locSuffix(time)} ашылады`, ru: `откроется в ${time}`, en: `opens at ${time}` });
}
/** Сервердің until мәнін («10:00» не «2026-12-29 10:00») үш тілде адам оқитын түрге келтіреді */
export function formatClosedUntil(until: string, lang: Lang): string {
  if (isHm(until)) return timeOpenText(until, lang);
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/.exec(until);
  if (m) {
    const mon = Math.max(0, Math.min(11, Number(m[2]) - 1));
    const day = Number(m[3]);
    const hm = m[4];
    if (isHm(hm)) {
      return byLang(lang, {
        kk: `${day} ${MON_S_KK[mon]}, ${timeUntilText(hm, 'kk')}`,
        ru: `до ${day} ${MON_S_RU[mon]}, ${hm}`,
        en: `until ${MON_S_EN[mon]} ${day}, ${hm}`,
      });
    }
  }
  return translate(lang, '{0} дейін', [until]);
}
/** Duet 2 · 05 v2-a «Орын»: «бүгін 22:00-ге дейін» / «сегодня до 22:00» / «today until 22:00» / «24/7» */
export function untilText(target: SrvBranch | Hours, lang: Lang, now = new Date()): string | null {
  if (isBranch(target) && branchOpenStatus(target, now).reason === '247') return '24/7';
  const t = closesAt(target, now);
  if (!t) return null;
  return byLang(lang, { kk: `бүгін ${timeUntilText(t, 'kk')}`, ru: `сегодня ${timeUntilText(t, 'ru')}`, en: `today ${timeUntilText(t, 'en')}` });
}

/** Duet 2 · 05 v2-a «Пакетке не кіреді»: аптаның 7 күні бірдей уақытта ашық болса — [ашылу, жабылу], әйтпесе null */
export function dailyHours(target: SrvBranch | Hours): [string, string] | null {
  if (isBranch(target) && target.is247) return null;
  const h = isBranch(target) ? target.hours : target;
  if (!h) return null;
  if (Array.isArray(h.days) && h.days.length === 7) {
    const f = h.days[0];
    return h.days.every((x) => x.on && x.open === f.open && x.close === f.close) ? [f.open, f.close] : null;
  }
  return Array.isArray(h.daily) ? h.daily : null;
}

/** «Жабық» орнына: «10:00-да ашылады» / «Ертең 10:00-да ашылады» / «Откроется в 10:00» / «Opens tomorrow at 10:00» */
export function closedText(target: SrvBranch | Hours, lang: Lang, now = new Date()): string | null {
  if (isBranch(target) && target.closedUntil) {
    const untilDate = new Date(target.closedUntil);
    if (untilDate.getTime() > now.getTime()) {
      const u = almaty(untilDate);
      const p = almaty(now);
      if (u.date === p.date) {
        const hhmm = `${pad2(Math.floor(u.min / 60))}:${pad2(u.min % 60)}`;
        return byLang(lang, { kk: `${hhmm} дейін жабық`, ru: `Закрыто до ${hhmm}`, en: `Closed until ${hhmm}` });
      }
      return translate(lang, 'Уақытша жабық');
    }
  }
  const n = nextOpen(target, now);
  if (!n) return null;
  const at = `${n.time}-${locSuffix(n.time)} ашылады`;
  const pick = <T,>(today: T, tomorrow: T, other: T) => (n.inDays === 0 ? today : n.inDays === 1 ? tomorrow : other);
  return byLang(lang, {
    kk: pick(at, `Ертең ${at}`, `${DOW_KK[n.dow]} ${at}`),
    ru: pick(`Откроется в ${n.time}`, `Откроется завтра в ${n.time}`, `Откроется ${DOW_RU[n.dow]} в ${n.time}`),
    en: pick(`Opens at ${n.time}`, `Opens tomorrow at ${n.time}`, `Opens ${WEEKDAY_EN[n.dow]} at ${n.time}`),
  });
}

/** Ұсыныс бетінің рейтинг жолындағы күй (Патша, 2026-12-28): «Ашық 22:00-ге дейін», «Жабық, ертең 10:00-да ашылады», «Уақытша жабық».
 *  label — түсті қалың сөз, rest — қасындағы сұр жалғасы. Жұмыс уақыты белгісіз болса — null. */
export function statusLine(b: SrvBranch, lang: Lang, now = new Date()): { open: boolean; label: string; rest: string | null } | null {
  const st = branchOpenStatus(b, now);
  if (st.open == null) return null;
  if (st.open) {
    const at = st.reason === '247' ? '24/7' : st.closes ? timeUntilText(st.closes, lang) : null;
    return { open: true, label: translate(lang, 'Ашық|ctx:status'), rest: at };
  }
  const text = closedText(b, lang, now);
  if (st.reason === 'closed_until' && text) return { open: false, label: text, rest: null }; // «12:00 дейін жабық» — өзі толық сөйлем
  return { open: false, label: translate(lang, 'Жабық|ctx:status') + (text ? ',' : ''), rest: text ? text.charAt(0).toLowerCase() + text.slice(1) : null };
}

/** «Ыстық» белгісі қатар тұрмасын (Патша, 2026-12-02): тізім реті сақталады, қатар келген ыстық келесі қарапайым карточкадан кейін жылжиды */
export function spacePromos<T extends { promo: Promo }>(list: T[]): T[] {
  const out: T[] = [], wait: T[] = [];
  for (const o of list) {
    if (o.promo === 'hot' && out[out.length - 1]?.promo === 'hot') { wait.push(o); continue; }
    out.push(o);
    if (o.promo !== 'hot' && wait.length) out.push(wait.shift()!);
  }
  return out.concat(wait);
}

/** Мекеме жазған пакет мәтіндері тілге қарай (42-құжат, Патша 2026-12-24): ағылшыншасы жоқ болса — орысшасы, ол да жоқ болса — қазақшасы.
 *  Бос жол мен бос тізім «жоқ» саналады. Қазақша режимде — тек қазақшасы (бұрынғыдай). */
export function packTexts(d: OfferDetails, lang: Lang) {
  const seg = (v: string | Seg[] | null | undefined) => (v && (typeof v !== 'string' || v.trim()) ? v : null);
  const list = (v: Seg[] | null | undefined) => (v?.length ? v : null);
  return {
    about: byLang(lang, { kk: d.about ?? null, ru: seg(d.aboutRu) ?? d.about ?? null, en: seg(d.aboutEn) ?? seg(d.aboutRu) ?? d.about ?? null }),
    take: content(lang, d.take, d.takeRu, d.takeEn), use: content(lang, d.use, d.useRu, d.useEn),
    service: content(lang, d.service, d.serviceRu, d.serviceEn), duration: content(lang, d.duration, d.durationRu, d.durationEn),
    excludes: content(lang, d.excludes, d.excludesRu, d.excludesEn),
    includes: byLang(lang, { kk: d.includes ?? null, ru: list(d.includesRu) ?? d.includes ?? null, en: list(d.includesEn) ?? list(d.includesRu) ?? d.includes ?? null }),
  };
}
