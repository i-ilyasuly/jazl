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

export function registerAdminSystemRoutes(r: Hono<Env>, ctx: AdminCtx) {
  const { cfg, db, notify, isAdmin, token, tokenOk, rows, log, checkPin, pinFail, danger, feeExpr, salesIn } = ctx;
  // ── 15 · Баптаулар, журнал ─────────────────────────────────────
  r.get("/admin/settings", async (c) => c.json({ ok: true, settings: await getSettings(db, true), defaults: SETTING_DEFAULTS, feePct: cfg.MEDEO_FEE_PCT, paymentsMode: cfg.PAYMENTS_MODE }));
  const SetBody = z.object({ key: z.enum(["maintenance", "maintenanceText", "moderation", "graceDays", "complaintHours", "maxDiscount", "offPeakMaxDiscount", "refusedPauseAt"]), value: z.union([z.boolean(), z.number().int().min(1).max(90), z.string().trim().min(5).max(200)]), pin: z.string().optional() });
  // Қосымша мүмкіндіктер (settings.features): бес қосқыш. PIN-мен, журналға жазылады; қосымша жаңа APK-сыз, келесі ашылғанда көреді
  const FEATURE_NAMES: Record<Feature, string> = { gifts: "Сыйлау", bonus: "Medeo бонусы", extendPaid: "Ақылы ұзарту", extendFree: "Тегін ұзарту", installment: "Бөліп төлеу" };
  r.post("/admin/features", async (c) => {
    const b = z.object({ key: z.enum(["gifts", "bonus", "extendPaid", "extendFree", "installment"]), on: z.boolean(), pin: z.string().optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const before = (await getSettings(db, true)).features[b.data.key];
    await setFeature(db, b.data.key, b.data.on);
    const st = (v: boolean) => (v ? "қосулы" : "өшірулі");
    if (before !== b.data.on) await log(c, `${FEATURE_NAMES[b.data.key]} ${b.data.on ? "қосылды" : "өшірілді"}`, `Қосымша мүмкіндіктер · ${st(before)} → ${st(b.data.on)}`, { feature: b.data.key, on: b.data.on });
    return c.json({ ok: true, features: (await getSettings(db)).features });
  });
  r.post("/admin/settings", async (c) => {
    const b = SetBody.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const expect = typeof SETTING_DEFAULTS[b.data.key];
    if (typeof b.data.value !== expect) return c.json({ ok: false, error: "bad_value" }, 400);
    if (b.data.key === "graceDays" && Number(b.data.value) > 14) return c.json({ ok: false, error: "bad_value" }, 400);
    if (b.data.key === "complaintHours" && ![12, 24, 48, 72].includes(Number(b.data.value))) return c.json({ ok: false, error: "bad_value" }, 400);
    if (b.data.key === "maxDiscount" && ![20, 30, 40, 50].includes(Number(b.data.value))) return c.json({ ok: false, error: "bad_value" }, 400);
    if (b.data.key === "offPeakMaxDiscount" && ![30, 40, 50, 60].includes(Number(b.data.value))) return c.json({ ok: false, error: "bad_value" }, 400);
    if (b.data.key === "refusedPauseAt" && ![3, 5, 7, 10].includes(Number(b.data.value))) return c.json({ ok: false, error: "bad_value" }, 400);
    // Техникалық жұмыстар мен ережелер — қауіпті: PIN
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const cur = await getSettings(db, true);
    if (b.data.key === "offPeakMaxDiscount" && Number(b.data.value) < cur.maxDiscount) return c.json({ ok: false, error: "bad_value" }, 400);
    const before = cur[b.data.key];
    await setSetting(db, b.data.key, b.data.value as Settings[typeof b.data.key]);
    const names: Record<string, string> = { maintenance: "Техникалық жұмыстар", maintenanceText: "Техникалық жұмыстар мәтіні", moderation: "Модерация", graceDays: "Күту кезеңі", complaintHours: "Шағымға жауап мерзімі", maxDiscount: "Жеңілдік шегі", offPeakMaxDiscount: "Бос сағат жеңілдік шегі", refusedPauseAt: "«Қабылдамады» шегі" };
    const fmt = (v: unknown) => (typeof v === "boolean" ? (v ? "қосулы" : "өшірулі") : String(v));
    await log(c, b.data.key === "maintenance" ? (b.data.value ? "Техникалық жұмыстар қосылды" : "Техникалық жұмыстар өшірілді") : `${names[b.data.key]} өзгерді`, `Бизнес-ережелер · ${fmt(before)} → ${fmt(b.data.value)}`);
    return c.json({ ok: true });
  });
  // Figma «18 · Хабарлама баптаулары»
  r.get("/admin/prefs", async (c) => {
    const [a] = await db.select({ p: admins.prefs }).from(admins).where(eq(admins.userId, c.get("user").id)).limit(1);
    return c.json({ ok: true, prefs: { ...adminPrefDefaults, ...((a?.p as object) ?? {}) } });
  });
  r.put("/admin/prefs", async (c) => {
    const b = z.object(Object.fromEntries(Object.keys(adminPrefDefaults).map((k) => [k, z.boolean()])) as Record<keyof typeof adminPrefDefaults, z.ZodBoolean>).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    await db.update(admins).set({ prefs: b.data }).where(eq(admins.userId, c.get("user").id));
    return c.json({ ok: true });
  });
  r.get("/admin/log", async (c) => {
    const venueQ = c.req.query("venue") ?? "";
    const venueFilter = venueQ && isUuid(venueQ) ? sql`where l.meta->>'venueId' = ${venueQ}` : sql``;
    return c.json({ ok: true, log: await rows(sql`select l.id, l.action, l.target, l.created_at as at, l.meta->>'venueId' as "venueId", u.first_name as author from app.admin_log l join app.users u on u.id = l.admin_id ${venueFilter} order by l.created_at desc limit 200`) });
  });

}
