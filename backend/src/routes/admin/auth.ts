import { limitsOf, venueCapOf, venueOutstanding } from "../../services/limits.js";
import { hmac, safeEqual, sigOk, signKey, verifyKeys } from "../../core/secret.js";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../../app.js";
import type { Config } from "../../core/config.js";
import type { Db } from "../../db/client.js";
import { adminLog, admins, authSessions, branches, financeEntries, users, venueApplications, venueNotes, venuePayees, venuePayouts, venues, venueStaff } from "../../db/schema.js";
import { onPackChanged } from "../../bot/packCard.js";
import { accrued, almatyDayStart, balance, balances, earliestAccruedDay, lastPayoutOfGroup, payeesOf, payoutsOf } from "../../services/venueMoney.js";
import { metricsReport, snapshot } from "../../services/metrics.js";
import { ANALYTICS_LINES, offerNeedsCheck, pilotReport } from "../../services/pilot.js";
import { adminPrefDefaults, type Notifier } from "../../notify/index.js";
import { FEATURE_OFF, featureOn, getSettings, refreshFees, setFeature, setSetting, SETTING_DEFAULTS, type Feature, type Settings } from "../../core/settings.js";
import { leftValueSql } from "../../services/value.js";
import { pushRefund, rollbackRefund } from "../../services/refund.js";
import { admission, approve, bankOf, posName, validBin, validIban, type AppData } from "../apply.js";
import { decideComplaint } from "../complaints.js";
import { pruneUnusedPackRating } from "../../services/venueScore.js";
import { stickerUrl } from "../sticker.js";
import { photoMessage } from "../../services/photoMessages.js";
import type { PhotoCode } from "../../services/photoCheck.js";
import { offPeakPrice } from "../../services/offpeak.js";
import { isUuid } from "../../core/validate.js";

import { type AdminCtx, type Row, PAYABLE, TOKEN_TTL, LOCK_MIN, short, head, kindName, almatyMidnight, periodOf, growth, hashPin, pinLen, pinOk, adminSig, adminSigOk, checkPinDb, weakPin, Pin } from "./helpers.js";

export function registerAdminAuthRoutes(r: Hono<Env>, ctx: AdminCtx) {
  const { cfg, db, notify, isAdmin, token, tokenOk, rows, log, checkPin, pinFail, danger, feeExpr, salesIn } = ctx;
  // ── 01 · Кіру ───────────────────────────────────────────────────
  r.get("/admin/me", async (c) => {
    const u = c.get("user");
    if (!isAdmin(c)) return c.json({ ok: true, admin: false, telegramId: u.telegramId });
    await db.insert(admins).values({ userId: u.id }).onConflictDoNothing();
    const [a] = await db.select().from(admins).where(eq(admins.userId, u.id)).limit(1);
    return c.json({ ok: true, admin: true, telegramId: u.telegramId, name: u.firstName, hasPin: Boolean(a.pinHash), pinLen: pinLen(a.pinHash), upgrade: Boolean(a.pinHash) && pinLen(a.pinHash) === 4, lockedUntil: a.lockedUntil && a.lockedUntil.getTime() > Date.now() ? a.lockedUntil : null, session: await tokenOk(c) });
  });
  // PIN: алғаш — орнату (setup), кейін — кіру. Жауапта токен.
  r.post("/admin/pin", async (c) => {
    if (!isAdmin(c)) return c.json({ ok: false, error: "forbidden" }, 403);
    const b = z.object({ pin: Pin, setup: z.boolean().optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const u = c.get("user");
    await db.insert(admins).values({ userId: u.id }).onConflictDoNothing();
    const [a] = await db.select().from(admins).where(eq(admins.userId, u.id)).limit(1);
    if (!a.pinHash) {
      if (!b.data.setup) return c.json({ ok: false, error: "no_pin" }, 409);
      if (weakPin(b.data.pin)) return c.json({ ok: false, error: "weak_pin" }, 400);
      await db.update(admins).set({ pinHash: hashPin(b.data.pin) }).where(eq(admins.userId, u.id));
      await log(c, "PIN орнатылды", u.firstName);
      return c.json({ ok: true, token: token(u.id, a.pinVersion) });
    }
    const p = await checkPin(u.id, b.data.pin);
    if (!p.ok) return pinFail(c, p);
    return c.json({ ok: true, token: token(u.id, a.pinVersion), upgrade: pinLen(a.pinHash) === 4 });
  });
  // PIN ауыстыру (AUD-008): 4→6 ауысуында жарамды сеанс жеткілікті; 6 таңбалы PIN тұрса — oldPin міндетті.
  // Ауысқан соң pin_version +1 өсіп, бұрынғы барлық админ токендері бірден жарамсыз болады.
  r.post("/admin/pin/change", async (c) => {
    if (!isAdmin(c) || !(await tokenOk(c))) return c.json({ ok: false, error: "admin_session" }, 401);
    const b = z.object({ pin: z.string().regex(/^\d{6}$/), oldPin: Pin.optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const u = c.get("user");
    const [a] = await db.select().from(admins).where(eq(admins.userId, u.id)).limit(1);
    if (!a?.pinHash) return c.json({ ok: false, error: "no_pin" }, 409);
    if (pinLen(a.pinHash) !== 4) {
      if (!b.data.oldPin) return c.json({ ok: false, error: "old_pin_required" }, 403);
      const p = await checkPin(u.id, b.data.oldPin);
      if (!p.ok) return pinFail(c, p);
    }
    if (weakPin(b.data.pin)) return c.json({ ok: false, error: "weak_pin" }, 400);
    const [updated] = await db.update(admins).set({ pinHash: hashPin(b.data.pin), failed: 0, lockedUntil: null, pinVersion: sql`${admins.pinVersion} + 1` })
      .where(eq(admins.userId, u.id)).returning({ pinVersion: admins.pinVersion });
    const tok = token(u.id, updated.pinVersion);
    await log(c, "PIN 6 таңбаға ауыстырылды", u.firstName);
    return c.json({ ok: true, token: tok, webToken: `${u.id}.${tok}` });
  });
  // Қалған барлық маршрут — тек тізімдегі аккаунт + жарамды токен (нақты жолдармен, AUD-017)
  const ADMIN_OPEN_PATHS = new Set(["/v1/admin/me", "/v1/admin/pin", "/v1/admin/pin/change"]);
  const ADMIN_ID_RESOURCES = new Set(["finance", "payments", "venues", "applications", "docs", "offers", "packs", "users", "photo-reviews", "complaints"]);
  r.use("/admin/*", async (c, next) => {
    if (ADMIN_OPEN_PATHS.has(c.req.path)) return next();
    if (!isAdmin(c)) return c.json({ ok: false, error: "forbidden" }, 403);
    if (!(await tokenOk(c))) return c.json({ ok: false, error: "admin_session" }, 401);
    const parts = c.req.path.split("/");
    const res = parts[3];
    const id = parts[4];
    if (res && id && ADMIN_ID_RESOURCES.has(res) && !isUuid(id)) return c.json({ ok: false, error: "not_found" }, 404);
    if (res === "venues" && (parts[5] === "payees" || parts[5] === "payouts") && parts[6] && !isUuid(parts[6])) {
      return c.json({ ok: false, error: "not_found" }, 404);
    }
    await next();
  });
}
