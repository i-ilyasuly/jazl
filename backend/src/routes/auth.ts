// Нативті қосымшаның кіру маршруттары (0044). Ашық (кірусіз): /v1/auth/*. Кіргеннен кейін: /v1/me/identities, /v1/me/sessions, /v1/me/push-token.
import { Hono, type Context } from "hono";
import { and, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Config } from "../config.js";
import type { Db } from "../db/client.js";
import { authSessions, otpCodes, pushTokens, userIdentities, users } from "../db/schema.js";
import type { Env } from "../app.js";
import { clientIp } from "../rateLimit.js";
import { safeEqual, signKey } from "../secret.js";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { deleteAccount, deletePreview, isEmptyAccount, mergeEmptyInto } from "../account.js";
import type { Notifier } from "../notify.js";
import { pinTokenOk } from "./pin.js";
import { APPLE, GOOGLE, TELEGRAM, jwksCache, truthy, verifyIdToken, type JwksFetcher, type KeyFor } from "../auth/oidc.js";
import {
  codeHash, createSession, linkIdentity, maskPhone, newCode, normalizePhone, publicUser, refreshSession, revokeSession, signInIdentity,
  testSms, type ClientInfo, type Profile, type Provider, type SmsSender, type User,
} from "../auth/native.js";

import { makeCodeSender, type CodeSender } from "../auth/sms.js";
import { parseSource, SOURCE_HEADER } from "../source.js";
export type AuthDeps = { jwks?: JwksFetcher; sms?: SmsSender; /** SMS провайдерінің HTTP шақыруы (тесттерге) */ fetch?: typeof fetch; notify?: Notifier };

const Client = z.object({ platform: z.enum(["ios", "android", "web"]), device: z.string().trim().max(80).optional(), appVersion: z.string().trim().max(20).optional() }).strict();
const Name = z.string().trim().max(60).optional();
const PhoneStart = z.object({ phone: z.string().min(5).max(24), /** «sms» — Telegram-ға келмесе, SMS-пен қайта сұрау */ channel: z.enum(["auto", "telegram", "whatsapp", "sms"]).optional(), /** WhatsApp үлгісінің тілі (қосымша тілі) */ lang: z.enum(["kk", "ru", "en"]).optional() }).strict();
const PhoneVerify = z.object({ phone: z.string().min(5).max(24), code: z.string().regex(/^\d{6}$/), client: Client,
  /** Тек бар аккаунтқа кіру (веб-жою беті): нөмірге аккаунт болмаса — жаңасын ашпай, account_not_found */ existingOnly: z.boolean().optional() }).strict();
const PhoneLink = z.object({ phone: z.string().min(5).max(24), code: z.string().regex(/^\d{6}$/) }).strict();
const IdTok = z.object({ idToken: z.string().min(20).max(4096), nonce: z.string().min(8).max(128).optional(), firstName: Name, lastName: Name });
const Refresh = z.object({ refreshToken: z.string().min(40).max(200) }).strict();
const Push = z.object({ token: z.string().min(10).max(300), platform: z.enum(["ios", "android"]), kind: z.enum(["expo", "apns", "fcm"]).default("expo") }).strict();

const OTP_TTL_SEC = 300, OTP_RESEND_SEC = 60, OTP_MAX_ATTEMPTS = 5, OTP_PER_HOUR = 5, OTP_PER_DAY = 10;

export function authRoutes(cfg: Config, db: Db, deps: AuthDeps = {}) {
  const r = new Hono<Env>();
  const keyFor: KeyFor = jwksCache(deps.jwks);
  // Код жіберуші: тестте — deps.sms (жадта), test режимінде — ештеңе жібермейді, әйтпесе нақты провайдер (auth/sms.ts)
  const legacy: SmsSender | null = deps.sms ?? (cfg.SMS_PROVIDER === "test" ? testSms().send : null);
  const sms: CodeSender | null = legacy ? async ({ phone, text }) => { await legacy(phone, text); return { channel: "sms" as const }; } : makeCodeSender(cfg, { fetch: deps.fetch });
  const appleIds = cfg.APPLE_CLIENT_IDS.split(",").map((s) => s.trim()).filter(Boolean);
  const googleIds = cfg.GOOGLE_CLIENT_IDS.split(",").map((s) => s.trim()).filter(Boolean);
  const isReview = (phone: string) => Boolean(cfg.AUTH_REVIEW_PHONE && cfg.AUTH_REVIEW_CODE && phone === cfg.AUTH_REVIEW_PHONE);
  const body = async <T extends z.ZodTypeAny>(c: Context<Env>, s: T) => s.safeParse(await c.req.json().catch(() => null));
  const bad = (c: Context<Env>, error = "bad_request") => c.json({ ok: false, error }, 400);

  const signedIn = async (c: Context<Env>, provider: Provider, subject: string, profile: Profile, client: ClientInfo) => {
    const { user, isNew } = await signInIdentity(db, provider, subject, profile, client, parseSource(c.req.header(SOURCE_HEADER)));
    const session = await createSession(db, cfg, user.id, provider, client, clientIp(c));
    return c.json({ ok: true, isNew, user: publicUser(user), session });
  };

  // ── Телефон: SMS-код ──
  /** Код жіберу. Шектер: 60 с сайын бір, сағатына 5, тәулігіне 10 (нөмір бойынша) + IP шегі (app.ts). */
  async function sendOtpForPhone(c: Context<Env>, phone: string, prefer: "auto" | "telegram" | "whatsapp" | "sms" = "auto", lang?: "kk" | "ru" | "en") {
    if (isReview(phone)) return c.json({ ok: true, phone: maskPhone(phone), ttl: OTP_TTL_SEC, resendIn: OTP_RESEND_SEC });
    if (!sms) return c.json({ ok: false, error: "phone_disabled" }, 503);
    const [st] = (await db.execute(sql`select
        count(*) filter (where created_at > now() - interval '1 hour')::int as hour,
        count(*)::int as day,
        coalesce(extract(epoch from now() - max(created_at)), 1e9)::int as since
      from app.otp_codes where phone = ${phone} and created_at > now() - interval '1 day'`)).rows as { hour: number; day: number; since: number }[];
    if (st.since < OTP_RESEND_SEC) return c.json({ ok: false, error: "too_soon", retryIn: OTP_RESEND_SEC - st.since }, 429);
    if (st.hour >= OTP_PER_HOUR || st.day >= OTP_PER_DAY) return c.json({ ok: false, error: "too_many" }, 429);
    const code = newCode();
    // Жаңа код ескілерін жарамсыз етеді
    await db.update(otpCodes).set({ consumedAt: new Date() }).where(and(eq(otpCodes.phone, phone), isNull(otpCodes.consumedAt)));
    const [row] = await db.insert(otpCodes).values({ phone, codeHash: codeHash(cfg, phone, code), ip: clientIp(c), expiresAt: new Date(Date.now() + OTP_TTL_SEC * 1000) }).returning({ id: otpCodes.id });
    let channel: "telegram" | "whatsapp" | "sms";
    try { ({ channel } = await sms({ phone, code, prefer, lang, text: lang === "en" ? `Medeo code: ${code}. Don't share it with anyone.` : `Medeo коды: ${code}. Ешкімге айтпаңыз. / Код Medeo: ${code}. Никому не сообщайте.` })); }
    catch (e) {
      // Код жетпеді — жазбаны өшіреміз: сәтсіз жіберу 60 с күтуге де, сағаттық/тәуліктік шекке де есептелмейді (шолу, 2026-11-30)
      await db.delete(otpCodes).where(eq(otpCodes.id, row.id));
      // Сұралған арна бапталмаған — клиент қатесі
      if ((e as { code?: string }).code === "channel_unavailable") return c.json({ ok: false, error: "channel_unavailable" }, 400);
      console.warn(`sms: ${(e as Error).message}`); return c.json({ ok: false, error: "sms_failed" }, 502);
    }
    // Код жауапта ТЕК сынақ провайдерінде және production емес ортада қайтады
    const dev = cfg.SMS_PROVIDER === "test" && cfg.NODE_ENV !== "production" ? { devCode: code } : {};
    // channel: қайда кетті — қосымша «Кодты Telegram-ға / WhatsApp-қа жібердік · басқа жолмен алу» көрсетеді (қайта сұрау: channel: "sms" т.б.)
    return c.json({ ok: true, phone: maskPhone(phone), channel, ttl: OTP_TTL_SEC, resendIn: OTP_RESEND_SEC, ...dev });
  }
  async function startOtp(c: Context<Env>) {
    const b = await body(c, PhoneStart);
    if (!b.success) return bad(c);
    const phone = normalizePhone(b.data.phone);
    if (!phone) return bad(c, "bad_phone");
    return sendOtpForPhone(c, phone, b.data.channel ?? "auto", b.data.lang);
  }
  /** Кодты тексеру: ok | қате себебі. Қате әрекет санағы кодқа жазылады (5-тен кейін код жабылады). */
  async function checkOtp(phone: string, code: string): Promise<{ ok: true } | { ok: false; status: 400 | 429; error: string; left?: number }> {
    if (isReview(phone)) return safeEqual(code, cfg.AUTH_REVIEW_CODE!) ? { ok: true } : { ok: false, status: 400, error: "bad_code" };
    const [row] = await db.select().from(otpCodes).where(and(eq(otpCodes.phone, phone), isNull(otpCodes.consumedAt), gt(otpCodes.expiresAt, new Date())))
      .orderBy(desc(otpCodes.createdAt)).limit(1);
    if (!row) return { ok: false, status: 400, error: "code_expired" };
    if (row.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, status: 429, error: "too_many_attempts" };
    if (!safeEqual(codeHash(cfg, phone, code), row.codeHash)) {
      const [u] = await db.update(otpCodes).set({ attempts: sql`${otpCodes.attempts} + 1` }).where(eq(otpCodes.id, row.id)).returning({ a: otpCodes.attempts });
      const left = Math.max(0, OTP_MAX_ATTEMPTS - u.a);
      return left > 0 ? { ok: false, status: 400, error: "bad_code", left } : { ok: false, status: 429, error: "too_many_attempts" };
    }
    // Бір рет қана: бәсекелес екі тексерудің біреуі ғана өтеді
    const used = await db.update(otpCodes).set({ consumedAt: new Date() }).where(and(eq(otpCodes.id, row.id), isNull(otpCodes.consumedAt))).returning({ id: otpCodes.id });
    return used.length ? { ok: true } : { ok: false, status: 400, error: "code_expired" };
  }

  r.post("/auth/phone/start", startOtp);
  r.post("/auth/phone/verify", async (c) => {
    const b = await body(c, PhoneVerify);
    if (!b.success) return bad(c);
    const phone = normalizePhone(b.data.phone);
    if (!phone) return bad(c, "bad_phone");
    if (!sms && !isReview(phone)) return c.json({ ok: false, error: "phone_disabled" }, 503);
    const ch = await checkOtp(phone, b.data.code);
    if (!ch.ok) return c.json({ ok: false, error: ch.error, ...(ch.left !== undefined ? { left: ch.left } : {}) }, ch.status);
    // Веб-жою беті: нөмірге аккаунт жоқ болса жаңасын ашпаймыз (бұрын бос аккаунт ашылып, «жойылды» деп көрсетілетін). Код тексерілгеннен кейін ғана айтамыз.
    if (b.data.existingOnly && !(await ownerOf("phone", phone))) return c.json({ ok: false, error: "account_not_found" }, 404);
    return signedIn(c, "phone", phone, {}, b.data.client);
  });

  // ── Apple / Google: ID токені ──
  type Oidc = { ok: true; subject: string; profile: Profile } | { ok: false; res: Response };
  async function oidc(c: Context<Env>, which: "apple" | "google", d: z.infer<typeof IdTok>): Promise<Oidc> {
    const ids = which === "apple" ? appleIds : googleIds;
    if (!ids.length) return { ok: false, res: c.json({ ok: false, error: `${which}_disabled` }, 503) };
    const v = await verifyIdToken(d.idToken, { ...(which === "apple" ? APPLE : GOOGLE), audiences: ids, nonce: d.nonce, keyFor });
    if (!v.ok) return { ok: false, res: c.json({ ok: false, error: "bad_token", reason: v.reason }, v.reason === "jwks" ? 502 : 401) };
    const cl = v.claims;
    const email = cl.email && truthy(cl.email_verified ?? (which === "apple")) ? cl.email.toLowerCase().slice(0, 120) : null;
    // Apple аты-жөнін тек бірінші кіргенде қосымшаға береді (токенде жоқ) — клиент жібереді
    const profile: Profile = which === "apple" ? { firstName: d.firstName ?? null, lastName: d.lastName ?? null, email }
      : { firstName: d.firstName ?? cl.given_name ?? null, lastName: d.lastName ?? cl.family_name ?? null, email };
    return { ok: true, subject: cl.sub, profile };
  }
  for (const which of ["apple", "google"] as const) {
    r.post(`/auth/${which}`, async (c) => {
      const b = await body(c, IdTok.extend({ client: Client }).strict());
      if (!b.success) return bad(c);
      const o = await oidc(c, which, b.data);
      if (!o.ok) return o.res;
      return signedIn(c, which, o.subject, o.profile, b.data.client);
    });
  }

  // ── Telegram-ның ресми кіруі (OpenID Connect): қосымша Telegram-да растатып, id_token әкеледі ──
  const TgIdTok = z.object({ idToken: z.string().min(20).max(4096) });
  async function tgOidc(c: Context<Env>, idToken: string): Promise<Oidc> {
    if (!cfg.TELEGRAM_LOGIN_CLIENT_ID) return { ok: false, res: c.json({ ok: false, error: "telegram_login_disabled" }, 503) };
    const v = await verifyIdToken(idToken, { ...TELEGRAM, audiences: [cfg.TELEGRAM_LOGIN_CLIENT_ID], keyFor });
    if (!v.ok) return { ok: false, res: c.json({ ok: false, error: "bad_token", reason: v.reason }, v.reason === "jwks" ? 502 : 401) };
    // Аккаунттар нөмірлі Telegram ID-мен танылады (бот, бұрынғы аккаунттар). Ол жоқ болса кіргізбейміз: sub-пен бөтен бос аккаунт ашылып кетер еді
    const cl = v.claims, id = Number(cl.id);
    if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, res: c.json({ ok: false, error: "bad_token", reason: "no_id" }, 401) };
    return { ok: true, subject: String(id), profile: { firstName: cl.given_name ?? cl.name ?? null, lastName: cl.family_name ?? null, telegram: { id, username: cl.preferred_username, photoUrl: cl.picture } } };
  }
  r.post("/auth/telegram/oidc", async (c) => {
    const b = await body(c, TgIdTok.extend({ client: Client }).strict());
    if (!b.success) return bad(c);
    const o = await tgOidc(c, b.data.idToken);
    return o.ok ? signedIn(c, "telegram", o.subject, o.profile, b.data.client) : o.res;
  });

  // ── Telegram арқылы кіру — бот арқылы (бұрынғы мини апп клиенттері де осылай өз аккаунтына, пакеттеріне кіреді — telegram_id бойынша):
  // 1) POST /auth/telegram/link → кілт + t.me/<бот>?start=login_<кілт>  2) клиент ботта «Иә, кіремін» басады (bot/handler.ts)
  // 3) қосымша POST /auth/telegram/link/poll {token} → расталса — сессия (бір рет). Кілт базада тек sha256 түрінде, 5 минут.
  const tlHash = (t: string) => createHash("sha256").update(t).digest("hex");
  r.post("/auth/telegram/link", async (c) => {
    const token = randomBytes(24).toString("base64url");
    await db.execute(sql`insert into app.tg_logins (token_hash, expires_at) values (${tlHash(token)}, now() + interval '5 minutes')`);
    await db.execute(sql`delete from app.tg_logins where created_at < now() - interval '1 day'`);
    return c.json({ ok: true, token, url: `https://t.me/${cfg.MINIAPP_BOT_USERNAME}?start=login_${token}`, app: `tg://resolve?domain=${cfg.MINIAPP_BOT_USERNAME}&start=login_${token}`, expiresIn: 300 });
  });
  r.post("/auth/telegram/link/poll", async (c) => {
    const b = await body(c, z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,60}$/), client: Client }).strict());
    if (!b.success) return bad(c);
    const h = tlHash(b.data.token);
    const row = (await db.execute(sql`select id, tg_user, expires_at, confirmed_at, consumed_at from app.tg_logins where token_hash = ${h} limit 1`)).rows[0] as { id: string; tg_user: { id: number; first_name: string; last_name: string | null; username: string | null } | null; expires_at: Date; confirmed_at: Date | null; consumed_at: Date | null } | undefined;
    if (!row || row.consumed_at || (!row.confirmed_at && new Date(row.expires_at).getTime() <= Date.now())) return c.json({ ok: false, error: "expired" }, 410);
    if (!row.confirmed_at || !row.tg_user) return c.json({ ok: false, error: "pending" }, 202);
    // Расталған соң 5 минут ішінде ғана алынады, бір рет
    const took = (await db.execute(sql`update app.tg_logins set consumed_at = now() where id = ${row.id} and consumed_at is null and confirmed_at > now() - interval '5 minutes' returning id`)).rows.length > 0;
    if (!took) return c.json({ ok: false, error: "expired" }, 410);
    const u = row.tg_user;
    return signedIn(c, "telegram", String(u.id), { firstName: u.first_name, lastName: u.last_name ?? null, telegram: { id: u.id, username: u.username ?? undefined } }, b.data.client);
  });

  // ── Сессия ──
  r.post("/auth/refresh", async (c) => {
    const b = await body(c, Refresh);
    if (!b.success) return bad(c);
    const res = await refreshSession(db, cfg, b.data.refreshToken);
    if (!res.ok) return c.json({ ok: false, error: `refresh_${res.error}` }, res.error === "race" ? 409 : 401);
    return c.json({ ok: true, session: res.tokens });
  });
  r.post("/auth/logout", async (c) => {
    const b = await body(c, Refresh);
    if (!b.success) return bad(c);
    // Refresh токені иесінікі екенін тексереміз (басқаның сессиясын жабуға болмайды), содан кейін жабамыз
    const [sid, secret] = b.data.refreshToken.split(".");
    const [s] = sid && /^[0-9a-f-]{36}$/.test(sid) ? await db.select().from(authSessions).where(eq(authSessions.id, sid)).limit(1) : [];
    if (s && secret && safeEqual(createHash("sha256").update(secret).digest("hex"), s.refreshHash)) {
      await revokeSession(db, sid, "logout");
      await db.delete(pushTokens).where(eq(pushTokens.sessionId, sid));
    }
    return c.json({ ok: true });
  });

  // ── Кірген пайдаланушы: кіру жолдары ──
  const me = (c: Context<Env>) => c.get("user") as User;
  r.get("/me/identities", async (c) => {
    const u = me(c);
    const rows = await db.select().from(userIdentities).where(eq(userIdentities.userId, u.id)).orderBy(userIdentities.createdAt);
    const list = rows.map((x) => ({ provider: x.provider, label: x.provider === "phone" ? maskPhone(x.subject) : x.provider === "telegram" ? (u.username ? "@" + u.username : "Telegram") : (x.email ?? null), createdAt: x.createdAt }));
    // Бұрынғы мини апп арқылы ғана кірген (Telegram ID бар, бірақ жол жазылмаған) — Telegram да кіру жолы
    if (u.telegramId && !rows.some((x) => x.provider === "telegram")) list.unshift({ provider: "telegram", label: u.username ? "@" + u.username : "Telegram", createdAt: u.createdAt });
    return c.json({ ok: true, identities: list });
  });
  r.post("/me/identities/phone/start", startOtp);
  // Байлау нәтижесі. Кіру жолы басқа аккаунтқа тиесілі болса — 409 + (қазіргі аккаунт бос болса) 10 минуттық біріктіру билеті:
  // клиент «Бұл Telegram-да бұрынғы аккаунтыңыз бар — соған өтесіз бе?» деп сұрап, POST /v1/me/merge {ticket, client} шақырады.
  const linked = async (c: Context<Env>, provider: Provider, subject: string, profile: Profile) => {
    const u = me(c);
    const l = await linkIdentity(db, u, provider, subject, profile);
    if (l.ok) return c.json({ ok: true });
    const owner = l.error === "identity_in_use" ? await ownerOf(provider, subject) : null;
    const mergeable = Boolean(owner && owner !== u.id && await isEmptyAccount(db, u.id));
    return c.json({ ok: false, error: l.error, mergeable, ...(mergeable ? { ticket: mergeTicket(u.id, owner!, provider, subject) } : {}) }, 409);
  };
  async function ownerOf(provider: Provider, subject: string): Promise<string | null> {
    const [i] = await db.select({ u: userIdentities.userId }).from(userIdentities).innerJoin(users, eq(users.id, userIdentities.userId))
      .where(and(eq(userIdentities.provider, provider), eq(userIdentities.subject, subject), isNull(users.deletedAt))).limit(1);
    if (i) return i.u;
    if (provider === "telegram") { const [x] = await db.select({ id: users.id }).from(users).where(and(eq(users.telegramId, Number(subject)), isNull(users.deletedAt))).limit(1); return x?.id ?? null; }
    if (provider === "phone") { const [x] = await db.select({ id: users.id }).from(users).where(and(eq(users.phone, subject), isNull(users.deletedAt))).limit(1); return x?.id ?? null; }
    return null;
  }
  const ticketSig = (data: string) => createHmac("sha256", signKey(cfg)).update(`merge:${data}`).digest("base64url");
  function mergeTicket(from: string, to: string, provider: Provider, subject: string) {
    const data = Buffer.from(JSON.stringify({ from, to, provider, subject, exp: Math.floor(Date.now() / 1000) + 600 })).toString("base64url");
    return `${data}.${ticketSig(data)}`;
  }
  function readTicket(t: string): { from: string; to: string; provider: Provider; subject: string; exp: number } | null {
    const [data, sig] = t.split(".");
    if (!data || !sig || !safeEqual(ticketSig(data), sig)) return null;
    try { const x = JSON.parse(Buffer.from(data, "base64url").toString("utf8")); return x.exp > Date.now() / 1000 ? x : null; } catch { return null; }
  }

  r.post("/me/identities/phone", async (c) => {
    const b = await body(c, PhoneLink);
    if (!b.success) return bad(c);
    const phone = normalizePhone(b.data.phone);
    if (!phone) return bad(c, "bad_phone");
    const ch = await checkOtp(phone, b.data.code);
    if (!ch.ok) return c.json({ ok: false, error: ch.error, ...(ch.left !== undefined ? { left: ch.left } : {}) }, ch.status);
    return linked(c, "phone", phone, {});
  });
  for (const which of ["apple", "google"] as const) {
    r.post(`/me/identities/${which}`, async (c) => {
      const b = await body(c, IdTok.strict());
      if (!b.success) return bad(c);
      const o = await oidc(c, which, b.data);
      if (!o.ok) return o.res;
      return linked(c, which, o.subject, o.profile);
    });
  }
  r.post("/me/identities/telegram/oidc", async (c) => {
    const b = await body(c, TgIdTok.strict());
    if (!b.success) return bad(c);
    const o = await tgOidc(c, b.data.idToken);
    return o.ok ? linked(c, "telegram", o.subject, o.profile) : o.res;
  });
  /** Telegram-ды бот арқылы байлау (H4, 2026-12-04): кілт — POST /auth/telegram/link (кірумен бірдей), ботта «Растау»,
   *  содан кейін кірген қосымша осы жерде сұрайды. Telegram басқа аккаунтта болса — 409 identity_in_use (біріктіру жоқ). */
  r.post("/me/identities/telegram/poll", async (c) => {
    const b = await body(c, z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,60}$/) }).strict());
    if (!b.success) return bad(c);
    const h = tlHash(b.data.token);
    const row = (await db.execute(sql`select id, tg_user, expires_at, confirmed_at, consumed_at from app.tg_logins where token_hash = ${h} limit 1`)).rows[0] as { id: string; tg_user: { id: number; username: string | null } | null; expires_at: Date; confirmed_at: Date | null; consumed_at: Date | null } | undefined;
    if (!row || row.consumed_at || (!row.confirmed_at && new Date(row.expires_at).getTime() <= Date.now())) return c.json({ ok: false, error: "expired" }, 410);
    if (!row.confirmed_at || !row.tg_user) return c.json({ ok: false, error: "pending" }, 202);
    const took = (await db.execute(sql`update app.tg_logins set consumed_at = now() where id = ${row.id} and consumed_at is null and confirmed_at > now() - interval '5 minutes' returning id`)).rows.length > 0;
    if (!took) return c.json({ ok: false, error: "expired" }, 410);
    return linked(c, "telegram", String(row.tg_user.id), { telegram: { id: row.tg_user.id, username: row.tg_user.username ?? undefined } });
  });
  /** Бос аккаунтты бұрынғы аккаунтқа біріктіру (билет — байлау кезіндегі 409 жауабынан). Жаңа сессия бұрынғы аккаунтқа беріледі. */
  r.post("/me/merge", async (c) => {
    const b = await body(c, z.object({ ticket: z.string().min(20).max(1000), client: Client }).strict());
    if (!b.success) return bad(c);
    const t = readTicket(b.data.ticket);
    const u = me(c);
    if (!t || t.from !== u.id) return c.json({ ok: false, error: "bad_ticket" }, 400);
    // Билет берілгеннен кейін жағдай өзгермеді ме: кіру жолы әлі сол аккаунттікі, қазіргі аккаунт әлі бос
    if ((await ownerOf(t.provider, t.subject)) !== t.to) return c.json({ ok: false, error: "bad_ticket" }, 400);
    if (!(await isEmptyAccount(db, u.id))) return c.json({ ok: false, error: "not_empty" }, 409);
    await mergeEmptyInto(db, u.id, t.to);
    // Бұрынғы мини апп арқылы ғана кірген (жол жазылмаған) Telegram аккаунты: енді жолы жазылады
    if (t.provider === "telegram") await db.insert(userIdentities).values({ userId: t.to, provider: "telegram", subject: t.subject }).onConflictDoNothing();
    if (t.provider === "phone") await db.insert(userIdentities).values({ userId: t.to, provider: "phone", subject: t.subject }).onConflictDoNothing();
    const [target] = await db.select().from(users).where(eq(users.id, t.to)).limit(1);
    const session = await createSession(db, cfg, t.to, t.provider, b.data.client, clientIp(c));
    return c.json({ ok: true, user: publicUser(target), session });
  });

  /** Аккаунтты жою алдындағы нақты көрініс (#26): пакеттер, 3 күндік көшіру, сыйлық, тапсырыс, қайтару, бонус, бұғаттаушылар */
  r.get("/me/delete-preview", async (c) => c.json(await deletePreview(db, me(c).id)));

  /** Аккаунтты жою (Патша, 2026-11-29; #26 A нұсқасы). PIN қойылған болса — PIN растауы міндетті. */
  r.delete("/me", async (c) => {
    const b = await body(c, z.object({ confirm: z.literal("DELETE") }).strict());
    if (!b.success) return bad(c, "confirm_required");
    const u = me(c);
    if (u.pinHash && !pinTokenOk(cfg, u.id, c.req.header("X-Pin-Token"))) return c.json({ ok: false, error: "pin_required" }, 403);
    const res = await deleteAccount(db, u.id, { cfg, notify: deps.notify });
    if (!res.ok) return c.json({ ok: false, error: res.error }, res.error === "not_found" ? 404 : 409);
    return c.json({ ok: true, forfeited: res.forfeited });
  });

  /** Кіру жолын алып тастау: телефон, Apple, Google. Соңғы жол алынбайды; Telegram алынбайды (бұрынғы аккаунттар соған байланған). */
  r.delete("/me/identities/:provider", async (c) => {
    const p = c.req.param("provider");
    if (!["phone", "apple", "google"].includes(p)) return bad(c, p === "telegram" ? "telegram_fixed" : "bad_request");
    const u = me(c);
    const rows = await db.select({ provider: userIdentities.provider }).from(userIdentities).where(eq(userIdentities.userId, u.id));
    const methods = rows.length + (u.telegramId && !rows.some((x) => x.provider === "telegram") ? 1 : 0);
    if (!rows.some((x) => x.provider === p)) return c.json({ ok: false, error: "not_found" }, 404);
    if (methods <= 1) return c.json({ ok: false, error: "last_method" }, 409);
    await db.delete(userIdentities).where(and(eq(userIdentities.userId, u.id), eq(userIdentities.provider, p as Provider)));
    if (p === "phone") await db.update(users).set({ phone: null }).where(eq(users.id, u.id));
    return c.json({ ok: true });
  });

  // ── PIN-кодты ұмытқанда қалпына келтіру (Патша, 2026-12-25) ──
  // Байланған телефон (SMS/OTP), Telegram (бот немесе OIDC), Google немесе Apple арқылы өз аккаунты екенін растап, PIN-ді тастайды.
  const clearUserPin = async (userId: string) => {
    await db.update(users).set({ pinHash: null, bioHash: null, pinFailed: 0, pinLockedUntil: null }).where(eq(users.id, userId));
  };
  const userPhone = async (u: User): Promise<string | null> => {
    const [row] = await db.select({ s: userIdentities.subject }).from(userIdentities).where(and(eq(userIdentities.userId, u.id), eq(userIdentities.provider, "phone"))).limit(1);
    return row?.s ?? (u.phone ? normalizePhone(u.phone) : null);
  };
  r.get("/me/pin/reset-options", async (c) => {
    const u = me(c);
    const rows = await db.select({ provider: userIdentities.provider }).from(userIdentities).where(eq(userIdentities.userId, u.id));
    const has = (p: string) => rows.some((x) => x.provider === p);
    const phone = await userPhone(u);
    return c.json({
      ok: true,
      hasPin: Boolean(u.pinHash),
      methods: {
        phone: phone ? maskPhone(phone) : null,
        phoneEnabled: Boolean(sms || (phone && isReview(phone))),
        telegram: Boolean(u.telegramId || has("telegram")),
        google: has("google") && googleIds.length > 0,
        apple: has("apple") && appleIds.length > 0,
      },
    });
  });
  r.post("/me/pin/reset/phone/start", async (c) => {
    const b = await body(c, z.object({ channel: z.enum(["auto", "telegram", "whatsapp", "sms"]).optional(), lang: z.enum(["kk", "ru", "en"]).optional() }).strict());
    if (!b.success) return bad(c);
    const phone = await userPhone(me(c));
    if (!phone) return c.json({ ok: false, error: "no_phone" }, 409);
    return sendOtpForPhone(c, phone, b.data.channel ?? "auto", b.data.lang);
  });
  const PinResetBody = z.discriminatedUnion("method", [
    z.object({ method: z.literal("phone"), code: z.string().regex(/^\d{6}$/) }).strict(),
    z.object({ method: z.literal("google"), idToken: z.string().min(20).max(4096), nonce: z.string().min(8).max(128).optional() }).strict(),
    z.object({ method: z.literal("apple"), idToken: z.string().min(20).max(4096), nonce: z.string().min(8).max(128).optional() }).strict(),
    z.object({ method: z.literal("telegram_oidc"), idToken: z.string().min(20).max(4096) }).strict(),
  ]);
  r.post("/me/pin/reset", async (c) => {
    const b = await body(c, PinResetBody);
    if (!b.success) return bad(c);
    const u = me(c);
    if (b.data.method === "phone") {
      const phone = await userPhone(u);
      if (!phone) return c.json({ ok: false, error: "no_phone" }, 409);
      if (!sms && !isReview(phone)) return c.json({ ok: false, error: "phone_disabled" }, 503);
      const ch = await checkOtp(phone, b.data.code);
      if (!ch.ok) return c.json({ ok: false, error: ch.error, ...(ch.left !== undefined ? { left: ch.left } : {}) }, ch.status);
      const owner = await ownerOf("phone", phone);
      if (owner && owner !== u.id) return c.json({ ok: false, error: "wrong_account" }, 403);
    } else if (b.data.method === "telegram_oidc") {
      const o = await tgOidc(c, b.data.idToken);
      if (!o.ok) return o.res;
      if ((await ownerOf("telegram", o.subject)) !== u.id) return c.json({ ok: false, error: "wrong_account" }, 403);
    } else {
      const o = await oidc(c, b.data.method, b.data);
      if (!o.ok) return o.res;
      if ((await ownerOf(b.data.method, o.subject)) !== u.id) return c.json({ ok: false, error: "wrong_account" }, 403);
    }
    await clearUserPin(u.id);
    return c.json({ ok: true });
  });
  r.post("/me/pin/reset/telegram/poll", async (c) => {
    const b = await body(c, z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,60}$/) }).strict());
    if (!b.success) return bad(c);
    const h = tlHash(b.data.token);
    const row = (await db.execute(sql`select id, tg_user, expires_at, confirmed_at, consumed_at from app.tg_logins where token_hash = ${h} limit 1`)).rows[0] as { id: string; tg_user: { id: number; username: string | null } | null; expires_at: Date; confirmed_at: Date | null; consumed_at: Date | null } | undefined;
    if (!row || row.consumed_at || (!row.confirmed_at && new Date(row.expires_at).getTime() <= Date.now())) return c.json({ ok: false, error: "expired" }, 410);
    if (!row.confirmed_at || !row.tg_user) return c.json({ ok: false, error: "pending" }, 202);
    const took = (await db.execute(sql`update app.tg_logins set consumed_at = now() where id = ${row.id} and consumed_at is null and confirmed_at > now() - interval '5 minutes' returning id`)).rows.length > 0;
    if (!took) return c.json({ ok: false, error: "expired" }, 410);
    const u = me(c);
    if ((await ownerOf("telegram", String(row.tg_user.id))) !== u.id) return c.json({ ok: false, error: "wrong_account" }, 403);
    await clearUserPin(u.id);
    return c.json({ ok: true });
  });

  // ── Құрылғылар (сессиялар) ──
  r.get("/me/sessions", async (c) => {
    const rows = await db.select().from(authSessions).where(and(eq(authSessions.userId, me(c).id), isNull(authSessions.revokedAt), gt(authSessions.expiresAt, new Date()))).orderBy(desc(authSessions.lastUsedAt));
    const cur = c.get("sessionId");
    return c.json({ ok: true, sessions: rows.map((s) => ({ id: s.id, provider: s.provider, platform: s.platform, device: s.device, appVersion: s.appVersion, createdAt: s.createdAt, lastUsedAt: s.lastUsedAt, current: s.id === cur })) });
  });
  r.delete("/me/sessions/:id", async (c) => {
    const id = c.req.param("id");
    if (!/^[0-9a-f-]{36}$/.test(id)) return bad(c);
    const ok = await revokeSession(db, id, "user", me(c).id);
    if (ok) await db.delete(pushTokens).where(eq(pushTokens.sessionId, id));
    return ok ? c.json({ ok: true }) : c.json({ ok: false, error: "not_found" }, 404);
  });

  // H5 · A2 (2026-12-06): «Басқа құрылғылардан шығу» — осы құрылғыдан басқа барлық сессия жабылады, олардың push токені де өшеді
  r.post("/me/sessions/revoke-others", async (c) => {
    const cur = c.get("sessionId");
    if (!cur) return bad(c, "no_session");
    const gone = (await db.update(authSessions).set({ revokedAt: new Date(), revokeReason: "user_others" })
      .where(and(eq(authSessions.userId, me(c).id), isNull(authSessions.revokedAt), ne(authSessions.id, cur)))
      .returning({ id: authSessions.id })).map((x) => x.id);
    if (gone.length) await db.delete(pushTokens).where(inArray(pushTokens.sessionId, gone));
    return c.json({ ok: true, revoked: gone.length });
  });

  // ── Push токені (жіберу: src/push.ts) ──
  r.post("/me/push-token", async (c) => {
    const b = await body(c, Push);
    if (!b.success) return bad(c);
    const u = me(c);
    const sid = c.get("sessionId") ?? null;
    // Бір құрылғы басқа аккаунтпен кірсе — токен жаңа иесіне ауысады
    await db.insert(pushTokens).values({ token: b.data.token, userId: u.id, platform: b.data.platform, kind: b.data.kind, sessionId: sid })
      .onConflictDoUpdate({ target: pushTokens.token, set: { userId: u.id, platform: b.data.platform, kind: b.data.kind, sessionId: sid, lastSeenAt: new Date() } });
    return c.json({ ok: true });
  });
  r.delete("/me/push-token", async (c) => {
    const b = await body(c, Push.pick({ token: true }).strict());
    if (!b.success) return bad(c);
    await db.delete(pushTokens).where(and(eq(pushTokens.token, b.data.token), eq(pushTokens.userId, me(c).id)));
    return c.json({ ok: true });
  });

  return r;
}
