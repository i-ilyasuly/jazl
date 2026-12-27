// Ұсыныстар каталогы (қосымшамен бір API: GET /v1/catalog). Сайт құрастырылғанда алынады (беттің HTML-і толық болуы үшін),
// бет ашылғанда браузер қайта сұрап жаңартады (CORS: ALLOWED_ORIGINS-та сайт домені болса).
import { API_URL } from "./config";

export type SiteOffer = {
  slug: string; venue: string; kind: string; title: string; titleRu: string | null; titleEn: string | null; units: number; unitName: string; unitsEn: string;
  price: number; oldPrice: number | null; off: number; validDays: number; photo: string | null;
};

type RawOffer = { slug: string; venueSlug: string; title: string; titleRu: string | null; titleEn?: string | null; kind: string; unitName: string; units: number; price: number; regularUnitPrice: number | null; validDays: number; status: string; photos: string[] | null };
type RawVenue = { slug: string; name: string };

/** Бірлік сөзінің ағылшыншасы (мобиль catalog/dict.ts UNIT_EN, сервер i18n.ts unitEn сияқты): «3 cups», «1 visit» */
const UNIT_EN: Record<string, [string, string]> = {
  дана: ["item", "items"], рет: ["visit", "visits"], кесе: ["cup", "cups"], стақан: ["glass", "glasses"], стакан: ["glass", "glasses"],
  донер: ["doner", "doners"], пицца: ["pizza", "pizzas"], комбо: ["combo", "combos"], бургер: ["burger", "burgers"], қию: ["haircut", "haircuts"], бірлік: ["use", "uses"],
  кофе: ["coffee", "coffees"], шаурма: ["shawarma", "shawarmas"], самса: ["samsa", "samsas"], латте: ["latte", "lattes"], американо: ["americano", "americanos"], капучино: ["cappuccino", "cappuccinos"], порция: ["portion", "portions"], сет: ["set", "sets"],
};
export function unitsEn(n: number, word: string): string {
  const w = (word ?? "").toLowerCase(), f = UNIT_EN[w] ?? (/^[a-z ]+$/i.test(w) && w ? [w, w] : UNIT_EN["бірлік"]);
  return `${n} ${Math.abs(n) === 1 ? f[0] : f[1]}`;
}

/** Ұсыныс атауы тілге қарай: ағылшынша жоқ болса — орысшасы, ол да жоқ болса — қазақшасы (мобильдегі content() сияқты) */
export function offerTitle(o: SiteOffer, lang: string): string {
  if (lang === "en") return o.titleEn || o.titleRu || o.title;
  if (lang === "ru") return o.titleRu || o.title;
  return o.title;
}

/** Каталог жауабын сайт карточкасына айналдыру (браузердегі жаңартуда да осы логика — Offers.astro ішінде қайталанған) */
export function toSiteOffers(j: { offers: RawOffer[]; venues: RawVenue[] }): SiteOffer[] {
  const name = new Map(j.venues.map((v) => [v.slug, v.name]));
  return j.offers.filter((o) => o.status === "active").map((o) => {
    const old = o.regularUnitPrice ? o.regularUnitPrice * o.units : null;
    return {
      slug: o.slug, venue: name.get(o.venueSlug) ?? "", kind: o.kind, title: o.title.split(" · ")[0], titleRu: o.titleRu, titleEn: o.titleEn ?? null,
      units: o.units, unitName: o.unitName, unitsEn: unitsEn(o.units, o.unitName), price: o.price, oldPrice: old && old > o.price ? old : null,
      off: old && old > o.price ? Math.round((1 - o.price / old) * 100) : 0, validDays: o.validDays, photo: o.photos?.[0] ?? null,
    };
  });
}

export async function loadOffers(): Promise<SiteOffer[]> {
  try {
    const r = await fetch(`${API_URL}/v1/catalog`, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return [];
    return toSiteOffers(await r.json());
  } catch {
    return [];
  }
}

/** Дүкен сілтемелері: сервердің баптауы (APP_STORE_URL, PLAY_STORE_URL). Шыққанша — null, бет «жақында» дейді */
export async function loadStores(): Promise<{ ios: string | null; android: string | null }> {
  try {
    const r = await fetch(`${API_URL}/v1/app/config`, { signal: AbortSignal.timeout(10_000) });
    const u = r.ok ? ((await r.json()) as { storeUrls?: { ios?: string | null; android?: string | null } }).storeUrls : null;
    return { ios: u?.ios ?? null, android: u?.android ?? null };
  } catch {
    return { ios: null, android: null };
  }
}
