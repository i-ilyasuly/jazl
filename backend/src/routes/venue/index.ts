// Мекеме панелінің маршруттары — домендер бойынша бөлінген.
import { Hono } from "hono";
import type { Env } from "../../app.js";
import type { Config } from "../../core/config.js";
import { isUuid } from "../../core/validate.js";
import type { Db } from "../../db/client.js";
import type { Notifier } from "../../notify/index.js";
import { makeVenueCtx } from "./helpers.js";
import { registerVenueStaffRoutes } from "./staff.js";
import { registerVenueDashboardRoutes } from "./dashboard.js";
import { registerVenueOfferRoutes } from "./offers.js";
import { registerVenueBranchRoutes } from "./branches.js";
import { registerVenueReportRoutes } from "./reports.js";
import { registerVenueCashierRoutes } from "./cashier.js";

export { MIN_PACK_UNITS } from "./helpers.js";
export { insightTips } from "./reports.js";

export function venueRoutes(cfg: Config, db: Db, notify?: Notifier) {
  const r = new Hono<Env>();
  const VENUE_STATIC_SEGS = new Set(["me", "join", "qr", "orders", "redemptions", "branches", "application", "check", "dev-join"]);
  const VENUE_ID_SUBS = new Set(["staff", "orders", "offers", "branches", "reviews"]);
  r.use("/venue/*", async (c, next) => {
    const parts = c.req.path.split("/");
    const seg = parts[3];
    if (seg && !VENUE_STATIC_SEGS.has(seg) && !isUuid(seg)) return c.json({ ok: false, error: "not_found" }, 404);
    if (seg === "qr" && parts[4] && !isUuid(parts[4])) return c.json({ ok: false, error: "not_found" }, 404);
    if (seg && isUuid(seg) && parts[4] && VENUE_ID_SUBS.has(parts[4]) && parts[5] && parts[5] !== "suggest-category" && !isUuid(parts[5])) {
      return c.json({ ok: false, error: "not_found" }, 404);
    }
    await next();
  });

  const ctx = makeVenueCtx(cfg, db, notify);
  registerVenueStaffRoutes(r, ctx);
  registerVenueDashboardRoutes(r, ctx);
  registerVenueOfferRoutes(r, ctx);
  registerVenueBranchRoutes(r, ctx);
  registerVenueReportRoutes(r, ctx);
  registerVenueCashierRoutes(r, ctx);
  return r;
}
