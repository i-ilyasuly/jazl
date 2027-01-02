// Мекеме жапсырмасы (Патша, 2026-11-22). QR ішінде — біздің сервердің тұрақты сілтемесі <API>/b/<код>.
// Сервер әр сканерлеуді санайды да, клиентті «Қосымшада ашу» бетіне (/app/b_<код>) апарады; қосымшаның өз сканері QR мәтінін
// тікелей оқиды (qr.ts). Жапсырма ешқашан ауыстырылмайды.
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { branches, stickerScans, venues } from "../db/schema.js";
import type { Config } from "../core/config.js";
import { appUrl, DEFAULT_BASE } from "../core/links.js";

/** Басып шығаратын QR мазмұны: домен жоқ кезде — Cloud Run мекенжайы (тұрақты, сервер өзгерсе де жұмыс істейді) */
export const stickerUrl = (cfg: Config, code: string) => `${(cfg.STICKER_BASE_URL ?? cfg.PUBLIC_URL ?? DEFAULT_BASE).replace(/\/$/, "")}/b/${code}`;

export function stickerRoutes(cfg: Config, db: Db) {
  const r = new Hono();
  r.get("/b/:code", async (c) => {
    const code = c.req.param("code").toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(code)) return c.redirect(appUrl(cfg), 302);
    const [br] = await db.select({ id: branches.id, active: branches.active, venueStatus: venues.status })
      .from(branches).innerJoin(venues, eq(branches.venueId, venues.id))
      .where(eq(branches.stickerCode, code)).limit(1);
    if (!br || !br.active || br.venueStatus === "closed") return c.redirect(appUrl(cfg), 302);
    // Сканерлеу санағы — бағыттауды кідіртпейміз
    void db.insert(stickerScans).values({ branchId: br.id }).catch(() => null);
    c.header("Cache-Control", "no-store");
    return c.redirect(appUrl(cfg, `b_${code}`), 302);
  });
  return r;
}
