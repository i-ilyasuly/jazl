// Сілтемелер бір жерде (2026-12-24, Telegram мини аппы жойылды): бот батырмасы, чек QR-ы, жапсырма, сыйлық, шақыру → қайда ашылады.
//   клиенттің кілті (pk_, or_, offer_, venue_, gift_, rc_, pay_, b_, p_…) → <API>/app/<кілт>: «Қосымшада ашу» беті (routes/share.ts), ол medeo://open?start=<кілт> ашады;
//   мекеменің кілті (staff_, vo_, vc_, v_…) → мекеме панелі (panel/); басқару хабарының жолы → Басқару сайты (admin/).
// Telegram батырмасы тек https қабылдайды, сондықтан medeo:// ешқашан тікелей берілмейді.
import type { Config } from "./config.js";

export const DEFAULT_BASE = "https://medeo-api-595435045772.europe-west3.run.app";
const trim = (u: string) => u.replace(/\/+$/, "");
/** API-дің ашық мекенжайы */
export const apiBase = (cfg: Config) => trim(cfg.PUBLIC_URL ?? DEFAULT_BASE);
/** Қосымшаны ашатын бет: <API>/app немесе <API>/app/<кілт> */
export const appUrl = (cfg: Config, start = "") => `${apiBase(cfg)}/app${start ? "/" + encodeURIComponent(start) : ""}`;
/** Сыйлық беті: суреті мен атауы бар (routes/share.ts), ішінде «Сыйлықты ашу» */
export const giftUrl = (cfg: Config, code: string) => `${apiBase(cfg)}/gift/${code}`;
export const panelUrl = (cfg: Config, path = "/") => trim(cfg.PANEL_URL) + path;
export const botUrl = (cfg: Config) => `https://t.me/${cfg.MINIAPP_BOT_USERNAME}`;
/** Мекеме қызметкерінің шақыру сілтемесі */
export const inviteUrl = (cfg: Config, code: string) => panelUrl(cfg, `/join/${code}`);

/** Мекеме кілті → панельдің беті; клиенттің кілті болса — null */
export function panelPath(start: string, venueId?: string): string | null {
  const id = /^(staff|vo|vc)_([\w-]{1,60})$/.exec(start);
  const withV = (p: string) => (!venueId || p.startsWith("/join/") || p === "/apply" ? p : `${p}${p.includes("?") ? "&" : "?"}v=${encodeURIComponent(venueId)}`);
  if (id) return withV(id[1] === "staff" ? `/join/${id[2]}` : id[1] === "vo" ? `/orders?o=${id[2]}` : `/complaints?c=${id[2]}`);
  if (!start.startsWith("v_")) return null;
  const p = ({ v_report: "/money", v_team: "/staff", v_reviews: "/reviews", v_complaints: "/complaints", v_offers: "/offers", v_iiko: "/iiko", v_new: "/apply", v_apply: "/apply" } as Record<string, string>)[start] ?? "/";
  return withV(p);
}
/** Бот хабарламасындағы батырманың мекенжайы */
export function startUrl(cfg: Config, start: string, venueId?: string): string {
  const p = panelPath(start, venueId);
  return p ? panelUrl(cfg, p) : appUrl(cfg, start);
}
