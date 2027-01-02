// Medeo Басқару ортақ көмекшілері: PIN, токен қолтаңбасы, кезеңдер, аудит-журнал.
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

export type Row = Record<string, unknown>;
/** Мекемеге төленетін тапсырыс күйлері: орындалды не клиент келмеді (бірлік жұмсалды, мекеме уақытын бөлді) */
export const PAYABLE = sql.raw("('done','missed')");
export const TOKEN_TTL = 4 * 3600; // аудит 2026-11-21: 12 → 4 сағат
export const LOCK_MIN = 15;
export const short = (f: string, l: string | null) => (l ? `${f} ${l.slice(0, 1)}.` : f);
export const head = (t: string) => t.split(" · ")[0];
export const kindName: Record<string, string> = { food: "Тағамдар", coffee: "Кофе", hair: "Шаштараз" };
export const almatyMidnight = () => new Date(`${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" })}T00:00:00+05:00`);
/** Кезең: today | 7 | 30 | all → [from, to) және алдыңғы тең кезең (өсімді есептеу үшін) */
export function periodOf(p: string) {
  const to = new Date();
  const from = p === "today" ? almatyMidnight() : p === "7" ? new Date(to.getTime() - 7 * 86400_000) : p === "30" ? new Date(to.getTime() - 30 * 86400_000) : new Date("2020-01-01");
  const len = to.getTime() - from.getTime();
  return { from, to, prevFrom: new Date(from.getTime() - (p === "today" ? 86400_000 : len)), prevTo: p === "today" ? new Date(to.getTime() - 86400_000) : from, all: p === "all" };
}
export const growth = (now: number, prev: number) => (prev > 0 ? Math.round(((now - prev) / prev) * 100) : null);

export function hashPin(pin: string) { const salt = randomBytes(16); return `v6:${salt.toString("hex")}:${scryptSync(pin, salt, 32).toString("hex")}`; }
export const pinLen = (stored?: string | null) => (stored && !stored.startsWith("v6:") ? 4 : 6);
export function pinOk(pin: string, stored: string) {
  const p = stored.split(":"); const [s, h] = p[0] === "v6" ? [p[1], p[2]] : [p[0], p[1]]; if (!s || !h) return false;
  if (pin.length !== pinLen(stored)) return false;
  const a = scryptSync(pin, Buffer.from(s, "hex"), 32); const b = Buffer.from(h, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

const admData = (userId: string, exp: number, pinVer = 1) => (pinVer <= 1 ? `adm:${userId}:${exp}` : `adm:${userId}:${exp}:v${pinVer}`);
export const adminSig = (cfg: Config, userId: string, exp: number, pinVer = 1) => hmac(signKey(cfg), admData(userId, exp, pinVer));
export const adminSigOk = (cfg: Config, userId: string, exp: number, sig: string, pinVer = 1) => sigOk(cfg, admData(userId, exp, pinVer), sig);
export const adminIds = (cfg: Config) => new Set(cfg.ADMIN_IDS.split(",").map((x) => x.trim()).filter(Boolean));

export async function checkPinDb(db: Db, userId: string, pin: string): Promise<{ ok: true } | { ok: false; error: string; left?: number; until?: Date }> {
  return db.transaction(async (tx) => {
    const [a] = (await tx.execute(sql`select user_id, pin_hash, failed, locked_until from app.admins where user_id = ${userId} for update`)).rows as
      { user_id: string; pin_hash: string | null; failed: number; locked_until: Date | null }[];
    if (!a?.pin_hash) return { ok: false as const, error: "no_pin" };
    if (a.locked_until && new Date(a.locked_until).getTime() > Date.now()) {
      return { ok: false as const, error: "locked", until: new Date(a.locked_until) };
    }
    if (pinOk(pin, a.pin_hash)) {
      await tx.update(admins).set({ failed: 0, lockedUntil: null }).where(eq(admins.userId, userId));
      return { ok: true as const };
    }
    const failed = Number(a.failed) + 1;
    const lock = failed >= 3 ? new Date(Date.now() + LOCK_MIN * 60_000) : null;
    await tx.update(admins).set({ failed: lock ? 0 : failed, lockedUntil: lock }).where(eq(admins.userId, userId));
    return lock ? { ok: false as const, error: "locked", until: lock } : { ok: false as const, error: "bad_pin", left: 3 - failed };
  });
}
export const weakPin = (p: string) => p.length !== 6 || /^(\d)\1{5}$/.test(p) || ["123456", "654321", "012345", "123123", "111222", "121212"].includes(p);
export const Pin = z.string().regex(/^(\d{4}|\d{6})$/);

export function makeAdminCtx(cfg: Config, db: Db, notify?: Notifier) {
  const ids = adminIds(cfg);
  const isAdmin = (c: Context<Env>) => ids.has(String(c.get("user").telegramId));
  const sign = (userId: string, exp: number, pinVer = 1) => adminSig(cfg, userId, exp, pinVer);
  const token = (userId: string, pinVer = 1) => { const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL; return `${exp}.${sign(userId, exp, pinVer)}`; };
  const tokenOk = async (c: Context<Env>) => {
    const [e, s] = (c.req.header("X-Admin-Token") ?? "").split(".");
    const exp = Number(e);
    if (!s || !(exp > Date.now() / 1000)) return false;
    const uid = c.get("user").id;
    const [a] = await db.select({ pinVersion: admins.pinVersion }).from(admins).where(eq(admins.userId, uid)).limit(1);
    return adminSigOk(cfg, uid, exp, s, a?.pinVersion ?? 1);
  };
  const rows = async <T = Row>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];
  const log = (c: Context<Env>, action: string, target: string, meta?: object) => db.insert(adminLog).values({ adminId: c.get("user").id, action, target, meta: meta ?? null });
  const checkPin = (userId: string, pin: string) => checkPinDb(db, userId, pin);
  const pinFail = (c: Context<Env>, p: { error: string; left?: number; until?: Date }) => c.json({ ok: false, error: p.error, left: p.left ?? null, until: p.until ?? null }, p.error === "locked" ? 423 : 403);
  /** Қауіпті әрекет: денесіндегі pin қайта тексеріледі (Figma «Әрекетті растаңыз») */
  const danger = async (c: Context<Env>, pin: unknown) => {
    if (typeof pin !== "string" || !/^(\d{4}|\d{6})$/.test(pin)) return c.json({ ok: false, error: "pin_required" }, 403);
    const p = await checkPin(c.get("user").id, pin);
    return p.ok ? null : pinFail(c, p);
  };
  const feeExpr = sql.raw(`coalesce(v.fee_pct, v.auto_fee_pct, ${Number(cfg.MEDEO_FEE_PCT)})`);
  const salesIn = async (from: Date, to: Date) => (await rows<{ sales: number; fee: number; packs: number }>(sql`
    select coalesce(sum(p.price_paid), 0)::int as sales,
      coalesce(sum(coalesce(
        (select (rc.internal->'money'->>'medeoFee')::int from app.receipts rc where rc.pack_id = p.id and rc.kind = 'purchase' order by rc.created_at limit 1),
        round(p.price_paid * ${feeExpr} / 100.0)
      )), 0)::int as fee,
      count(*)::int as packs
    from app.packs p join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id
    where p.status <> 'pending_payment' and p.source <> 'carry' and p.price_paid > 0 and p.created_at >= ${from} and p.created_at < ${to}`))[0];
  return { cfg, db, notify, ids, isAdmin, sign, token, tokenOk, rows, log, checkPin, pinFail, danger, feeExpr, salesIn };
}
export type AdminCtx = ReturnType<typeof makeAdminCtx>;
