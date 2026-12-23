// Сайт беттерінің мекенжайлары. Орысшасы — /ru/..., ағылшыншасы — /en/... Келесі кезеңде жасалатын беттер де осында тұр (сілтемелер бір жерден).
import { APP_URL, BOT_URL, VENUE_APPLY_URL } from "./config";

const PATHS = {
  home: "/",
  offers: "/offers",
  how: "/#how",
  venues: "/venues",
  about: "/about",
  buy: "/how-to-buy",
  places: "/places",
  gift: "/#faq",
  faq: "/#faq",
  terms: "/venues#terms",
  apply: "/venues#apply",
  // Банк талап ететін беттер (Figma 69:2230)
  payment: "/payment",
  security: "/payment-security",
  personal: "/personal-data",
  service: "/service-terms",
  // Заңды құжаттар (мәтіні мини апптағы miniapp/src/legal/texts.ts-тен алынады)
  offer: "/docs/offer",
  privacy: "/docs/privacy",
  refund: "/docs/refund",
  use: "/docs/terms",
  venueContract: "/docs/venue",
} as const;

export type PageKey = keyof typeof PATHS | "cabinet";

export function href(lang: string, key: PageKey): string {
  if (key === "cabinet") return BOT_URL;
  const p: string = PATHS[key];
  if (lang !== "ru" && lang !== "en") return p;
  const pre = "/" + lang;
  return p === "/" ? pre + "/" : p.startsWith("/#") ? pre + "/" + p.slice(1) : pre + p;
}

/** Мекенжайдың тіл белгісіз бөлігі: /ru/offers → /offers, /en/ → / */
const bare = (path: string) => path.replace(/^\/(ru|en)(\/|$)/, "/") || "/";

/** Осы беттің басқа тілдегі мекенжайы (қазақшасы — белгісіз, орысшасы — /ru, ағылшыншасы — /en) */
export function langPath(path: string, to: string): string {
  const b = bare(path);
  if (to !== "ru" && to !== "en") return b;
  return b === "/" ? `/${to}/` : `/${to}${b}`;
}

/** Осы беттің екінші тілдегі мекенжайы (бұрынғы екі тілдік қолдану: қаз ↔ орыс) */
export function otherLang(path: string, lang: string): string {
  return langPath(path, lang === "kk" ? "ru" : "kk");
}

export { APP_URL, VENUE_APPLY_URL };
