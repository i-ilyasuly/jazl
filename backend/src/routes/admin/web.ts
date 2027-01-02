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

import { adminIds, adminSig, checkPinDb, hashPin, pinLen, TOKEN_TTL, weakPin } from "./helpers.js";

export function adminFileRoutes(cfg: Config, db: Db) {
  const r = new Hono();
  r.get("/admin-doc/:id", async (c) => {
    const id = c.req.param("id"); const e = Number(c.req.query("e")); const s = c.req.query("s") ?? "";
    const ok = e > Date.now() / 1000 && sigOk(cfg, `doc:${id}:${e}`, s);
    if (!ok || !/^[0-9a-f-]{36}$/.test(id)) return c.json({ ok: false, error: "not_found" }, 404);
    const [d] = (await db.execute(sql`select file_name, mime, bytes from app.venue_docs where id = ${id}`)).rows as { file_name: string; mime: string; bytes: Buffer }[];
    if (!d) return c.json({ ok: false, error: "not_found" }, 404);
    return c.body(new Uint8Array(d.bytes), 200, {
      "Content-Type": d.mime,
      "Content-Disposition": `inline; filename="${encodeURIComponent(d.file_name)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    });
  });
  return r;
}

/** Веб-кіру: Басқару тек веб арқылы ашылады. Жауаптағы token — «<userId>.<exp>.<sig>».
 *  Жолы — бот арқылы растау: POST /v1/auth/telegram/link → ботта «Иә, кіремін» → POST /admin-web/link {token} (admin/ сайты). PIN міндетті. */
export function adminWebRoutes(cfg: Config, db: Db) {
  const r = new Hono();
  const ids = adminIds(cfg);
  const PinS = z.string().regex(/^(\d{4}|\d{6})$/);
  type Tg = { id: number; first_name: string; last_name?: string | null; username?: string | null; photo_url?: string };
  /** Telegram арқылы расталған адам → PIN қадамы (pin жоқ — тек күйі) не токен */
  async function finish(c: Context, u: Tg, pin: string | undefined, setup: boolean | undefined, via: string, onSuccess?: () => Promise<boolean>) {
    if (!ids.has(String(u.id))) return c.json({ ok: false, error: "forbidden", telegramId: u.id }, 403);
    const [row] = await db.insert(users).values({ telegramId: u.id, firstName: u.first_name, lastName: u.last_name ?? undefined, username: u.username ?? undefined, photoUrl: u.photo_url })
      .onConflictDoUpdate({ target: users.telegramId, set: { firstName: u.first_name, lastName: u.last_name ?? null, username: u.username ?? null, lastSeenAt: sql`now()` } }).returning();
    await db.insert(admins).values({ userId: row.id }).onConflictDoNothing();
    const [a] = await db.select().from(admins).where(eq(admins.userId, row.id)).limit(1);
    if (!pin) return c.json({ ok: true, hasPin: Boolean(a.pinHash), pinLen: pinLen(a.pinHash), name: row.firstName, lockedUntil: a.lockedUntil && a.lockedUntil.getTime() > Date.now() ? a.lockedUntil : null });
    if (!a.pinHash) {
      if (!setup) return c.json({ ok: false, error: "no_pin" }, 409);
      if (weakPin(pin)) return c.json({ ok: false, error: "weak_pin" }, 400);
    } else {
      const p = await checkPinDb(db, row.id, pin);
      if (!p.ok) return c.json({ ok: false, error: p.error, left: p.left ?? null, until: p.until ?? null }, p.error === "locked" ? 423 : 403);
    }
    // Бір реттік кілт (бот жолы): PIN дұрыс болғанда ғана жұмсалады — қатар екі сұраудың біреуі ғана токен алады
    if (onSuccess && !(await onSuccess())) return c.json({ ok: false, error: "expired" }, 410);
    if (!a.pinHash) {
      await db.update(admins).set({ pinHash: hashPin(pin) }).where(eq(admins.userId, row.id));
      await db.insert(adminLog).values({ adminId: row.id, action: "PIN орнатылды", target: `${row.firstName} · веб` });
    }
    const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL;
    await db.insert(adminLog).values({ adminId: row.id, action: "Вебке кірді", target: `${row.firstName} · ${via}` });
    return c.json({ ok: true, token: `${row.id}.${exp}.${adminSig(cfg, row.id, exp, a.pinVersion)}`, name: row.firstName, upgrade: Boolean(a.pinHash) && pinLen(a.pinHash) === 4 && setup !== true });
  }

  // Бот арқылы: кілт ботта расталған соң 5 минут жарамды; PIN дұрыс болғанша қайта қолдануға болады, сосын жұмсалады
  const Link = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,60}$/), pin: PinS.optional(), setup: z.boolean().optional() }).strict();
  r.post("/link", async (c) => {
    const b = Link.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const h = createHash("sha256").update(b.data.token).digest("hex");
    const row = (await db.execute(sql`select id, tg_user, expires_at, confirmed_at, consumed_at from app.tg_logins where token_hash = ${h} limit 1`)).rows[0] as
      { id: string; tg_user: Tg | null; expires_at: Date; confirmed_at: Date | null; consumed_at: Date | null } | undefined;
    if (!row || row.consumed_at || (!row.confirmed_at && new Date(row.expires_at).getTime() <= Date.now())) return c.json({ ok: false, error: "expired" }, 410);
    if (!row.confirmed_at || !row.tg_user) return c.json({ ok: false, error: "pending" }, 202);
    if (new Date(row.confirmed_at).getTime() < Date.now() - 5 * 60_000) return c.json({ ok: false, error: "expired" }, 410);
    const consume = async () => (await db.execute(sql`update app.tg_logins set consumed_at = now() where id = ${row.id} and consumed_at is null returning id`)).rows.length > 0;
    return finish(c, row.tg_user, b.data.pin, b.data.setup, "бот", consume);
  });
  return r;
}
