// Клиент PIN-і серверде (Қауіпсіздік аудиті, Алтай, 2026-11-21). Бұрын PIN тек телефонда тексерілетін: Telegram Desktop/Web
// арқылы кірген адам PIN-сіз бірлік жұмсай алатын. Енді: PIN хэші (scrypt) серверде; бірлік жұмсау (redeem, тапсырыс, қайтару)
// алдында X-Pin-Token сұралады (PIN қойған пайдаланушыда ғана). Токен 3 минут жарамды (H5 · A7). 5 қате → 15 минут бұғат.
// Биометрия: PIN расталған соң сервер құпия береді, ол Telegram BiometricManager-де сақталады; саусақ ізі/Face ID сол құпияны
// ашады → сервер хэшпен салыстырып, токен береді.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../app.js";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import { authSessions, users } from "../db/schema.js";
import { hmac, sigOk, signKey } from "../core/secret.js";

/** H5 · A7 (2026-12-06): 10 → 3 минут — бір PIN-мен ұзақ уақыт бірлік жұмсауға болмайды. Мерзімі өткен токен → pin_required (клиент PIN-ді қайта сұрайды) */
export const PIN_TOKEN_TTL = 3 * 60;
const MAX_FAILS = 5;
const LOCK_MIN = 15;
const hashPin = (pin: string) => { const salt = randomBytes(16); return `s1:${salt.toString("hex")}:${scryptSync(pin, salt, 32).toString("hex")}`; };
function pinOk(pin: string, stored: string) {
  const [v, s, h] = stored.split(":");
  if (v !== "s1" || !s || !h) return false; // ескі пішім жоқ: серверде PIN тек осы нұсқадан басталды
  const a = scryptSync(pin, Buffer.from(s, "hex"), 32); const b = Buffer.from(h, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
const sha = (x: string) => createHash("sha256").update(x).digest("hex");
const pinToken = (cfg: Config, userId: string) => { const exp = Math.floor(Date.now() / 1000) + PIN_TOKEN_TTL; return `${exp}.${hmac(signKey(cfg), `upin:${userId}:${exp}`)}`; };
export const pinTokenOk = (cfg: Config, userId: string, t: string | undefined) => {
  const [e, s] = (t ?? "").split("."); const exp = Number(e);
  return Boolean(s && exp > Date.now() / 1000 && sigOk(cfg, `upin:${userId}:${exp}`, s));
};
/** Бірлік жұмсайтын маршруттар алдында: PIN қойылған болса — жарамды X-Pin-Token міндетті */
export const pinGuard = (cfg: Config): MiddlewareHandler<Env> => async (c, next) => {
  if (c.req.method === "OPTIONS" || c.req.method === "GET") return next();
  const u = c.get("user");
  if (u?.pinHash && !pinTokenOk(cfg, u.id, c.req.header("X-Pin-Token"))) return c.json({ ok: false, error: "pin_required" }, 403);
  await next();
};

const clearAllBio = async (db: Db, userId: string) => {
  await db.update(authSessions).set({ bioHash: null }).where(eq(authSessions.userId, userId));
};

const Pin = z.string().regex(/^\d{4}$/);
export function pinRoutes(cfg: Config, db: Db) {
  const r = new Hono<Env>();
  const fresh = async (id: string) => (await db.select().from(users).where(eq(users.id, id)).limit(1))[0];
  /** PIN-ді тексеру (транзакция + FOR UPDATE санағымен — параллель сұраулар бұғатты айналып өте алмайды). ok болса — санақ нөлденеді. */
  async function check(c: Context<Env>, pin: string): Promise<{ ok: true } | { ok: false; res: Response }> {
    const uid = c.get("user").id;
    return db.transaction(async (tx) => {
      const [u] = (await tx.execute(sql`select id, pin_hash, pin_failed, pin_locked_until from app.users where id = ${uid} for update`)).rows as
        { id: string; pin_hash: string | null; pin_failed: number; pin_locked_until: Date | null }[];
      if (!u?.pin_hash) return { ok: false as const, res: c.json({ ok: false, error: "no_pin" }, 409) };
      if (u.pin_locked_until && new Date(u.pin_locked_until).getTime() > Date.now()) {
        return { ok: false as const, res: c.json({ ok: false, error: "locked", until: new Date(u.pin_locked_until) }, 423) };
      }
      if (pinOk(pin, u.pin_hash)) {
        if (u.pin_failed) await tx.update(users).set({ pinFailed: 0, pinLockedUntil: null }).where(eq(users.id, u.id));
        return { ok: true as const };
      }
      const failed = Number(u.pin_failed) + 1;
      const lock = failed >= MAX_FAILS ? new Date(Date.now() + LOCK_MIN * 60_000) : null;
      await tx.update(users).set({ pinFailed: lock ? 0 : failed, pinLockedUntil: lock }).where(eq(users.id, u.id));
      return { ok: false as const, res: lock ? c.json({ ok: false, error: "locked", until: lock }, 423) : c.json({ ok: false, error: "bad_pin", left: MAX_FAILS - failed }, 403) };
    });
  }

  // Орнату не ауыстыру: бұрын қойылған болса — ескісі (old) міндетті
  r.post("/me/pin", async (c) => {
    const b = z.object({ pin: Pin, old: Pin.optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const u = await fresh(c.get("user").id);
    if (u.pinHash) {
      if (!b.data.old) return c.json({ ok: false, error: "old_required" }, 409);
      const ok = await check(c, b.data.old); if (!ok.ok) return ok.res;
    }
    await db.update(users).set({ pinHash: hashPin(b.data.pin), pinFailed: 0, pinLockedUntil: null, bioHash: null }).where(eq(users.id, u.id));
    await clearAllBio(db, u.id);
    return c.json({ ok: true, pinToken: pinToken(cfg, u.id) });
  });
  // Растау: PIN не биометрия құпиясы → 3 минуттық токен
  r.post("/me/pin/verify", async (c) => {
    const b = z.object({ pin: Pin.optional(), bio: z.string().min(32).max(128).optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success || (!b.data.pin && !b.data.bio)) return c.json({ ok: false, error: "bad_request" }, 400);
    const u = await fresh(c.get("user").id);
    if (b.data.bio) {
      if (u.pinLockedUntil && u.pinLockedUntil.getTime() > Date.now()) return c.json({ ok: false, error: "locked", until: u.pinLockedUntil }, 423);
      const sid = c.get("sessionId");
      let stored: string | null = u.bioHash;
      if (sid) {
        const [sess] = await db.select({ bioHash: authSessions.bioHash }).from(authSessions).where(and(eq(authSessions.id, sid), eq(authSessions.userId, u.id), isNull(authSessions.revokedAt))).limit(1);
        stored = sess?.bioHash ?? null; // нативті сессияда тек осы құрылғының bio_hash-ы (AUD-010)
      }
      if (!stored) return c.json({ ok: false, error: "bio_off" }, 403);
      const a = Buffer.from(sha(b.data.bio)), h = Buffer.from(stored);
      if (a.length !== h.length || !timingSafeEqual(a, h)) return c.json({ ok: false, error: "bio_off" }, 403);
      return c.json({ ok: true, pinToken: pinToken(cfg, u.id) });
    }
    const ok = await check(c, b.data.pin!); if (!ok.ok) return ok.res;
    return c.json({ ok: true, pinToken: pinToken(cfg, u.id) });
  });
  // Биометрия құпиясы (жарамды PIN токенімен ғана): нативті сессияда осы құрылғыға ғана байланады (#24)
  r.post("/me/pin/bio", async (c) => {
    const u = c.get("user");
    if (!u.pinHash || !pinTokenOk(cfg, u.id, c.req.header("X-Pin-Token"))) return c.json({ ok: false, error: "pin_required" }, 403);
    const raw = await c.req.json().catch(() => ({}));
    const parsed = z.object({ bio: z.string().min(32).max(128).optional() }).strict().safeParse(raw ?? {});
    if (!parsed.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const secret = parsed.data.bio ?? randomBytes(32).toString("hex");
    const sid = c.get("sessionId");
    if (sid) await db.update(authSessions).set({ bioHash: sha(secret) }).where(and(eq(authSessions.id, sid), eq(authSessions.userId, u.id), isNull(authSessions.revokedAt)));
    else await db.update(users).set({ bioHash: sha(secret) }).where(eq(users.id, u.id));
    return c.json({ ok: true, bio: secret });
  });
  // Биометрияны серверде өшіру: нативті сессияда осы құрылғыныкін және ескі users.bio_hash-ты тазалайды (AUD-010)
  r.delete("/me/pin/bio", async (c) => {
    const u = c.get("user");
    const sid = c.get("sessionId");
    if (sid) {
      await db.update(authSessions).set({ bioHash: null }).where(and(eq(authSessions.id, sid), eq(authSessions.userId, u.id)));
      await db.update(users).set({ bioHash: null }).where(eq(users.id, u.id));
    } else await db.update(users).set({ bioHash: null }).where(eq(users.id, u.id));
    return c.json({ ok: true });
  });
  // PIN-ді алып тастау (PIN-мен)
  r.delete("/me/pin", async (c) => {
    const b = z.object({ pin: Pin }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const ok = await check(c, b.data.pin); if (!ok.ok) return ok.res;
    await db.update(users).set({ pinHash: null, bioHash: null, pinFailed: 0, pinLockedUntil: null }).where(eq(users.id, c.get("user").id));
    await clearAllBio(db, c.get("user").id);
    return c.json({ ok: true });
  });
  return r;
}
