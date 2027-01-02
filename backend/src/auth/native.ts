// Нативті қосымша (iOS/Android, Expo) сессиялары мен кіру жолдары (Патша, 2026-11-29).
//
// Сессия: қысқа access токені «m1.<sessionId>.<exp>.<қолтаңба>» (APP_SECRET-пен HMAC, дерекқорсыз тексеріледі, бірақ сессия жабылғанын
// тексеру үшін әр сұрауда сессия жолы оқылады) + ұзақ refresh токені «<sessionId>.<құпия>» (дерекқорда тек sha256-сы).
// Refresh әр қолданылғанда ауысады; ескісі қайта келсе (ұрланған токен) — сессия бірден жабылады.
import { createHash, createHmac, randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import { authSessions, userIdentities, users } from "../db/schema.js";
import { safeEqual, signKey, verifyKeys } from "../core/secret.js";
import { parseSource, type UserSource } from "../core/source.js";

export type User = typeof users.$inferSelect;
export type Provider = "phone" | "apple" | "google" | "telegram";
export type ClientInfo = { platform: "ios" | "android" | "web"; device?: string; appVersion?: string };

// phone — иесінің өзіне ғана (Figma 06: «+7 701 ••• 45 12»), notify — хабарландыру баптаулары (Figma 19-C), әдепкімен толықтырылған
export const publicUser = (u: User) => ({ id: u.id, firstName: u.firstName, lastName: u.lastName, username: u.username, photoUrl: u.photoUrl, lang: u.lang, city: u.city, hasPin: Boolean(u.pinHash),
  phone: u.phone ? u.phone.replace(/^(\+7)(\d{3})(\d{3})(\d{2})(\d{2})$/, "$1 $2 ••• $4 $5") : null, telegram: Boolean(u.telegramId),
  notify: { expiry: true, rating: true, offers: true, promo: false, ...((u.notify ?? {}) as Record<string, boolean>) } });

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const accSig = (key: string, sid: string, exp: number) => createHmac("sha256", key).update(`m1acc:${sid}.${exp}`).digest("base64url");

export function accessToken(cfg: Config, sid: string, exp: number) { return `m1.${sid}.${exp}.${accSig(signKey(cfg), sid, exp)}`; }

/** Access токенін тексеру (тек қолтаңба мен мерзім). Сессияның жабылмағанын authenticate() тексереді. */
export function parseAccess(cfg: Config, token: string, now = Math.floor(Date.now() / 1000)): { sid: string; exp: number } | null {
  const [v, sid, e, sig] = token.split(".");
  const exp = Number(e);
  if (v !== "m1" || !sid || !UUID.test(sid) || !Number.isInteger(exp) || exp <= now || !sig) return null;
  return verifyKeys(cfg).some((k) => safeEqual(accSig(k, sid, exp), sig)) ? { sid, exp } : null;
}

export type Tokens = { accessToken: string; accessExpiresAt: string; refreshToken: string; refreshExpiresAt: string };
function issue(cfg: Config, sid: string) {
  const secret = randomBytes(32).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + cfg.AUTH_ACCESS_TTL;
  const refreshExpires = new Date(Date.now() + cfg.AUTH_REFRESH_DAYS * 86400_000);
  const tokens: Tokens = { accessToken: accessToken(cfg, sid, exp), accessExpiresAt: new Date(exp * 1000).toISOString(), refreshToken: `${sid}.${secret}`, refreshExpiresAt: refreshExpires.toISOString() };
  return { tokens, hash: sha256(secret), refreshExpires };
}

export async function createSession(db: Db, cfg: Config, userId: string, provider: Provider, client: ClientInfo, ip: string | null): Promise<Tokens> {
  const sid = (await db.execute(sql`select gen_random_uuid() as id`)).rows[0].id as string;
  const { tokens, hash, refreshExpires } = issue(cfg, sid);
  await db.insert(authSessions).values({ id: sid, userId, provider, refreshHash: hash, platform: client.platform, device: client.device?.slice(0, 80) ?? null, appVersion: client.appVersion?.slice(0, 20) ?? null, ip, expiresAt: refreshExpires });
  return tokens;
}

export type RefreshResult = { ok: true; tokens: Tokens; userId: string } | { ok: false; error: "invalid" | "expired" | "revoked" | "reused" | "race" };
/** Refresh: жаңа жұп береді. Ескі (алдыңғы) refresh келсе — ұрлық белгісі: сессия жабылады. Бір мезгілдегі екі сұрау (30 с ішінде) — тек «race». */
export async function refreshSession(db: Db, cfg: Config, token: string): Promise<RefreshResult> {
  const [sid, secret] = token.split(".");
  if (!sid || !UUID.test(sid) || !secret || secret.length < 20) return { ok: false, error: "invalid" };
  const [s] = await db.select().from(authSessions).where(eq(authSessions.id, sid)).limit(1);
  if (!s) return { ok: false, error: "invalid" };
  if (s.revokedAt) return { ok: false, error: "revoked" };
  if (s.expiresAt.getTime() <= Date.now()) return { ok: false, error: "expired" };
  const h = sha256(secret);
  if (safeEqual(h, s.refreshHash)) {
    const { tokens, hash, refreshExpires } = issue(cfg, sid);
    // Бәсекелес жаңартудан қорғаныс: хэш әлі сол болса ғана ауыстырамыз
    const now = new Date();
    const upd = await db.update(authSessions).set({ prevHash: s.refreshHash, refreshHash: hash, expiresAt: refreshExpires, lastUsedAt: now, rotatedAt: now })
      .where(and(eq(authSessions.id, sid), eq(authSessions.refreshHash, s.refreshHash), isNull(authSessions.revokedAt))).returning({ id: authSessions.id });
    if (!upd.length) return { ok: false, error: "race" };
    return { ok: true, tokens, userId: s.userId };
  }
  if (s.prevHash && safeEqual(h, s.prevHash)) {
    if (s.rotatedAt && Date.now() - s.rotatedAt.getTime() < 30_000) return { ok: false, error: "race" };
    await db.update(authSessions).set({ revokedAt: new Date(), revokeReason: "refresh_reused", bioHash: null }).where(eq(authSessions.id, sid));
    return { ok: false, error: "reused" };
  }
  return { ok: false, error: "invalid" };
}

export async function revokeSession(db: Db, sid: string, reason: string, userId?: string) {
  const where = userId ? and(eq(authSessions.id, sid), eq(authSessions.userId, userId), isNull(authSessions.revokedAt)) : and(eq(authSessions.id, sid), isNull(authSessions.revokedAt));
  return (await db.update(authSessions).set({ revokedAt: new Date(), revokeReason: reason, bioHash: null }).where(where).returning({ id: authSessions.id })).length > 0;
}

/** «Authorization: Bearer m1…» — пайдаланушы мен сессия, не null. last_used_at 5 минутта бір рет жаңарады. */
export async function authenticate(db: Db, cfg: Config, token: string): Promise<{ user: User; sid: string; exp: number } | null> {
  const p = parseAccess(cfg, token);
  if (!p) return null;
  const rows = (await db.execute(sql`select s.revoked_at, s.expires_at, s.last_used_at, s.user_id from app.auth_sessions s where s.id = ${p.sid}`)).rows as { revoked_at: Date | null; expires_at: Date; last_used_at: Date; user_id: string }[];
  const s = rows[0];
  if (!s || s.revoked_at || new Date(s.expires_at).getTime() <= Date.now()) return null;
  const [user] = await db.select().from(users).where(eq(users.id, s.user_id)).limit(1);
  if (!user || user.deletedAt) return null;
  if (Date.now() - new Date(s.last_used_at).getTime() > 300_000) {
    await db.update(authSessions).set({ lastUsedAt: new Date() }).where(eq(authSessions.id, p.sid));
    await db.update(users).set({ lastSeenAt: sql`now()` }).where(eq(users.id, user.id));
  }
  return { user, sid: p.sid, exp: p.exp };
}

// ── Кіру жолы бойынша пайдаланушыны табу не жасау ──

export type Profile = { firstName?: string | null; lastName?: string | null; email?: string | null; photoUrl?: string | null; telegram?: { id: number; username?: string; photoUrl?: string } };

/** Кіру жолы берген сурет (Google / Telegram): тек https. Google 96 нүктелік кішісін береді — профильдегі дөңгелекке жететін 256 сұраймыз */
export const photoOf = (p: Profile): string | null => {
  const url = p.telegram?.photoUrl ?? p.photoUrl;
  if (!url || url.length > 2000 || !/^https:\/\/[^\s"'<>]+$/i.test(url)) return null;
  return url.replace(/^(https:\/\/[a-z0-9-]+\.googleusercontent\.com\/.+)=s96-c$/i, "$1=s256-c");
};

/** Провайдер+subject бойынша пайдаланушы. Суреті — соңғы кірген жолынікі (Патша, 2026-12-26): Telegram-нан кірсе Telegram-дағысы, Google-дан кірсе
 *  Google-дағысы; жол сурет бермесе (бот арқылы растау, Apple, жабық сурет) — бұрынғысы қалады. Жоқ болса: Telegram — бұрынғы аккаунтқа (telegram_id) байланады; әйтпесе жаңа пайдаланушы. */
export async function signInIdentity(db: Db, provider: Provider, subject: string, profile: Profile, client: ClientInfo, from: UserSource = parseSource(null)): Promise<{ user: User; isNew: boolean }> {
  const photo = photoOf(profile);
  for (let attempt = 0; attempt < 2; attempt++) {
    const [idn] = await db.select().from(userIdentities).where(and(eq(userIdentities.provider, provider), eq(userIdentities.subject, subject))).limit(1);
    if (idn) {
      await db.update(userIdentities).set({ lastUsedAt: new Date(), ...(profile.email ? { email: profile.email } : {}) }).where(eq(userIdentities.id, idn.id));
      const [u] = photo
        ? await db.update(users).set({ photoUrl: photo }).where(eq(users.id, idn.userId)).returning()
        : await db.select().from(users).where(eq(users.id, idn.userId)).limit(1);
      return { user: u, isNew: false };
    }
    try {
      return await db.transaction(async (tx) => {
        let existing: User | undefined;
        if (provider === "telegram" && profile.telegram) [existing] = await tx.select().from(users).where(eq(users.telegramId, profile.telegram.id)).limit(1);
        let user = existing;
        if (!user) {
          [user] = await tx.insert(users).values({
            firstName: (profile.firstName ?? "").trim().slice(0, 60), lastName: profile.lastName?.trim().slice(0, 60) || null,
            telegramId: provider === "telegram" ? profile.telegram!.id : null, username: profile.telegram?.username ?? null,
            photoUrl: photo,
            phone: null, ...from, firstPlatform: client.platform,
          }).returning();
        } else if (photo) [user] = await tx.update(users).set({ photoUrl: photo }).where(eq(users.id, user.id)).returning();
        await tx.insert(userIdentities).values({ userId: user.id, provider, subject, email: profile.email ?? null });
        return { user, isNew: !existing };
      });
    } catch (e) {
      // Бір мезгілде екі сұрау (бірегей индекс): қайта іздейміз
      if (attempt === 0 && /unique|duplicate/i.test(String((e as Error).message) + String((e as { cause?: Error }).cause?.message ?? ""))) continue;
      throw e;
    }
  }
  throw new Error("signInIdentity: unreachable");
}

export type LinkResult = { ok: true } | { ok: false; error: "identity_in_use" | "telegram_mismatch" | "already_linked" };
/** Кірген пайдаланушыға жаңа кіру жолын қосу. Басқа аккаунтқа тиесілі болса — 409. */
export async function linkIdentity(db: Db, user: User, provider: Provider, subject: string, profile: Profile): Promise<LinkResult> {
  const [idn] = await db.select().from(userIdentities).where(and(eq(userIdentities.provider, provider), eq(userIdentities.subject, subject))).limit(1);
  if (idn) return idn.userId === user.id ? { ok: true } : { ok: false, error: "identity_in_use" };
  const [mine] = await db.select({ subject: userIdentities.subject }).from(userIdentities).where(and(eq(userIdentities.userId, user.id), eq(userIdentities.provider, provider))).limit(1);
  if (mine && mine.subject !== subject) return { ok: false, error: provider === "telegram" ? "telegram_mismatch" : "already_linked" };
  if (provider === "telegram") {
    const tgId = profile.telegram!.id;
    if (user.telegramId && user.telegramId !== tgId) return { ok: false, error: "telegram_mismatch" };
    const [other] = await db.select({ id: users.id }).from(users).where(eq(users.telegramId, tgId)).limit(1);
    if (other && other.id !== user.id) return { ok: false, error: "identity_in_use" };
  }
  try {
    await db.transaction(async (tx) => {
      await tx.insert(userIdentities).values({ userId: user.id, provider, subject, email: profile.email ?? null });
      if (provider === "telegram") await tx.update(users).set({ telegramId: profile.telegram!.id, username: profile.telegram!.username ?? user.username }).where(eq(users.id, user.id));
      // Суреті жоқ аккаунтқа жаңа жолдың суреті қойылады; бар суретті байлау ауыстырмайды
      const photo = photoOf(profile);
      if (photo && !user.photoUrl) await tx.update(users).set({ photoUrl: photo }).where(eq(users.id, user.id));
    });
  } catch (e) {
    if (/unique|duplicate/i.test(String((e as Error).message) + String((e as { cause?: Error }).cause?.message ?? ""))) return { ok: false, error: "identity_in_use" };
    throw e;
  }
  return { ok: true };
}

// ── Телефон (Kaspi Pay, сыйлық нөмірлері және ескі жазбаларды көрсету үшін; телефонмен кіру алынып тасталған) ──

/** Қазақстан ұялы нөмірі → +77XXXXXXXXX. */
export function normalizePhone(raw: string): string | null {
  let d = String(raw ?? "").replace(/[^\d]/g, "");
  if (d.length === 11 && d.startsWith("8")) d = "7" + d.slice(1);
  if (d.length === 10 && d.startsWith("7")) d = "7" + d;
  return /^77\d{9}$/.test(d) ? "+" + d : null;
}
export const maskPhone = (p: string) => p.replace(/^(\+7)(\d{3})(\d{3})(\d{2})(\d{2})$/, "$1 $2 ••• •• $5");
