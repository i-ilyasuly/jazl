// Medeo Басқару маршруттары — домендер бойынша бөлінген.
import { Hono } from "hono";
import type { Env } from "../../app.js";
import type { Config } from "../../core/config.js";
import type { Db } from "../../db/client.js";
import type { Notifier } from "../../notify/index.js";
import { makeAdminCtx } from "./helpers.js";
import { registerAdminAuthRoutes } from "./auth.js";
import { registerAdminPulseRoutes } from "./pulse.js";
import { registerAdminVenueRoutes } from "./venues.js";
import { registerAdminOfferRoutes } from "./offers.js";
import { registerAdminPackRoutes } from "./packs.js";
import { registerAdminFinanceRoutes } from "./finance.js";
import { registerAdminComplaintRoutes } from "./complaints.js";
import { registerAdminSystemRoutes } from "./system.js";

export { adminSig, adminSigOk, pinLen } from "./helpers.js";
export { adminFileRoutes, adminWebRoutes } from "./web.js";

export function adminRoutes(cfg: Config, db: Db, notify?: Notifier) {
  const r = new Hono<Env>();
  const ctx = makeAdminCtx(cfg, db, notify);
  registerAdminAuthRoutes(r, ctx);
  registerAdminPulseRoutes(r, ctx);
  registerAdminVenueRoutes(r, ctx);
  registerAdminOfferRoutes(r, ctx);
  registerAdminPackRoutes(r, ctx);
  registerAdminFinanceRoutes(r, ctx);
  registerAdminComplaintRoutes(r, ctx);
  registerAdminSystemRoutes(r, ctx);
  return r;
}
