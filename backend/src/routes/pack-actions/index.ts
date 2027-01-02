// Пакет әрекеттері: сыйлық, мерзімді ұзарту, автожаңарту, қайтару, бағалау.
import { Hono } from "hono";
import type { Env } from "../../app.js";
import type { Config } from "../../core/config.js";
import type { Db } from "../../db/client.js";
import type { Notifier } from "../../notify/index.js";
import { registerExtendRoutes } from "./extend.js";
import { registerGiftRoutes } from "./gifts.js";
import { registerRefundRoutes } from "./refund.js";
import { registerReviewRoutes } from "./reviews.js";

export { EXTEND, extendedDays } from "./shared.js";
export { finalizeExtend } from "./extend.js";
export { returnPendingGifts } from "./gifts.js";

export function packActionRoutes(cfg: Config, db: Db, notify?: Notifier) {
  const r = new Hono<Env>();
  registerReviewRoutes(r, cfg, db, notify);
  registerExtendRoutes(r, cfg, db, notify);
  registerRefundRoutes(r, cfg, db, notify);
  registerGiftRoutes(r, cfg, db, notify);
  return r;
}
