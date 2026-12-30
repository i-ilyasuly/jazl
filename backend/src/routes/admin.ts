// Medeo Басқару (Figma «Medeo Басқару» 14060:7998): платформа иесінің беттері.
// Кіру: ADMIN_IDS тізіміндегі Telegram аккаунты (initData) + жеке PIN → 12 сағаттық X-Admin-Token.
// Қауіпті әрекеттер (комиссия, тоқтату, қолмен қайтару, ұзарту, техникалық жұмыстар) PIN-мен қайта расталады. Әр өзгеріс — admin_log.
import { limitsOf, venueCapOf, venueOutstanding } from "../limits.js";
import { hmac, safeEqual, sigOk, signKey, verifyKeys } from "../secret.js";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../app.js";
import type { Config } from "../config.js";
import type { Db } from "../db/client.js";
import { adminLog, admins, authSessions, branches, financeEntries, users, venueApplications, venueNotes, venuePayees, venuePayouts, venues, venueStaff } from "../db/schema.js";
import { onPackChanged } from "../bot/packCard.js";
import { accrued, almatyDayStart, balance, balances, earliestAccruedDay, lastPayoutOfGroup, payeesOf, payoutsOf } from "../venueMoney.js";
import { metricsReport, snapshot } from "../metrics.js";
import { ANALYTICS_LINES, offerNeedsCheck, pilotReport } from "../pilot.js";
import { adminPrefDefaults, type Notifier } from "../notify.js";
import { FEATURE_OFF, featureOn, getSettings, refreshFees, setFeature, setSetting, SETTING_DEFAULTS, type Feature, type Settings } from "../settings.js";
import { leftValueSql } from "../value.js";
import { pushRefund, rollbackRefund } from "../refund.js";
import { admission, approve, bankOf, posName, validBin, validIban, type AppData } from "./apply.js";
import { decideComplaint } from "./complaints.js";
import { pruneUnusedPackRating } from "../venueScore.js";
import { stickerUrl } from "./sticker.js";
import { photoMessage } from "../photoMessages.js";
import type { PhotoCode } from "../photoCheck.js";
import { offPeakPrice } from "../offpeak.js";
import { isUuid } from "../validate.js";

type Row = Record<string, unknown>;
/** Мекемеге төленетін тапсырыс күйлері: орындалды не клиент келмеді (бірлік жұмсалды, мекеме уақытын бөлді) */
const PAYABLE = sql.raw("('done','missed')");
const TOKEN_TTL = 4 * 3600; // аудит 2026-11-21: 12 → 4 сағат
const LOCK_MIN = 15;
const short = (f: string, l: string | null) => (l ? `${f} ${l.slice(0, 1)}.` : f);
const head = (t: string) => t.split(" · ")[0];
const kindName: Record<string, string> = { food: "Тағамдар", coffee: "Кофе", hair: "Шаштараз" };
const almatyMidnight = () => new Date(`${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" })}T00:00:00+05:00`);
/** Кезең: today | 7 | 30 | all → [from, to) және алдыңғы тең кезең (өсімді есептеу үшін) */
function periodOf(p: string) {
  const to = new Date();
  const from = p === "today" ? almatyMidnight() : p === "7" ? new Date(to.getTime() - 7 * 86400_000) : p === "30" ? new Date(to.getTime() - 30 * 86400_000) : new Date("2020-01-01");
  const len = to.getTime() - from.getTime();
  return { from, to, prevFrom: new Date(from.getTime() - (p === "today" ? 86400_000 : len)), prevTo: p === "today" ? new Date(to.getTime() - 86400_000) : from, all: p === "all" };
}
const growth = (now: number, prev: number) => (prev > 0 ? Math.round(((now - prev) / prev) * 100) : null);

// Аудит 2026-11-21: жаңа PIN — 6 таңба («v6:» белгісімен). Ескі 4 таңбалы PIN кіруге жарайды, бірақ кірген соң 6-ға ауыстыру сұралады.
function hashPin(pin: string) { const salt = randomBytes(16); return `v6:${salt.toString("hex")}:${scryptSync(pin, salt, 32).toString("hex")}`; }
export const pinLen = (stored?: string | null) => (stored && !stored.startsWith("v6:") ? 4 : 6);
function pinOk(pin: string, stored: string) {
  const p = stored.split(":"); const [s, h] = p[0] === "v6" ? [p[1], p[2]] : [p[0], p[1]]; if (!s || !h) return false;
  if (pin.length !== pinLen(stored)) return false;
  const a = scryptSync(pin, Buffer.from(s, "hex"), 32); const b = Buffer.from(h, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Басқару токенінің қолтаңбасы («Authorization: adm <userId>.<exp>.<sig>», PIN растауы — X-Admin-Token). pinVer=1 ескі форматпен үйлесімді. */
const admData = (userId: string, exp: number, pinVer = 1) => (pinVer <= 1 ? `adm:${userId}:${exp}` : `adm:${userId}:${exp}:v${pinVer}`);
export const adminSig = (cfg: Config, userId: string, exp: number, pinVer = 1) => hmac(signKey(cfg), admData(userId, exp, pinVer));
/** Админ қолтаңбасын тексеру: уақыт бойынша салыстырусыз, өтпелі кезеңде ескі кілт те */
export const adminSigOk = (cfg: Config, userId: string, exp: number, sig: string, pinVer = 1) => sigOk(cfg, admData(userId, exp, pinVer), sig);
const adminIds = (cfg: Config) => new Set(cfg.ADMIN_IDS.split(",").map((x) => x.trim()).filter(Boolean));

/** PIN тексеру (кіру мен қауіпті әрекет үшін ортақ; транзакция + FOR UPDATE — жарыссыз, AUD-009): 3 қате → 15 минут бұғат */
async function checkPinDb(db: Db, userId: string, pin: string): Promise<{ ok: true } | { ok: false; error: string; left?: number; until?: Date }> {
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
const weakPin = (p: string) => p.length !== 6 || /^(\d)\1{5}$/.test(p) || ["123456", "654321", "012345", "123123", "111222", "121212"].includes(p);

export function adminRoutes(cfg: Config, db: Db, notify?: Notifier) {
  const r = new Hono<Env>();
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
  const Pin = z.string().regex(/^(\d{4}|\d{6})$/);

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
  /** Қауіпті әрекет: денесіндегі pin қайта тексеріледі (Figma «Әрекетті растаңыз») */
  const danger = async (c: Context<Env>, pin: unknown) => {
    if (typeof pin !== "string" || !/^(\d{4}|\d{6})$/.test(pin)) return c.json({ ok: false, error: "pin_required" }, 403);
    const p = await checkPin(c.get("user").id, pin);
    return p.ok ? null : pinFail(c, p);
  };

  // ── 02 · Пульс ──────────────────────────────────────────────────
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
  const usedIn = async (from: Date, to: Date) => (await rows<{ units: number }>(sql`
    select (coalesce((select sum(units) from app.redemptions where cancelled_at is null and created_at >= ${from} and created_at < ${to}), 0)
      + (select count(*) from app.orders where status in ('done','missed') and coalesce(done_at, scheduled_at, created_at) >= ${from} and coalesce(done_at, scheduled_at, created_at) < ${to}))::int as units`))[0].units;
  const attention = async () => {
    const s = await getSettings(db);
    const [x] = await rows<{ apps: number; oldest: Date | null; offers_new: number; offers_changed: number; complaints: number; photos: number; due_today: number; failed: number; grace: number; sold: number; refund_failed: number; app_errors: number; fiscal_problems: number }>(sql`select
      (select count(*) from app.venue_applications where status = 'review')::int as apps,
      (select min(submitted_at) from app.venue_applications where status = 'review') as oldest,
      (select count(*) from app.offers o where o.status = 'review' and not exists (select 1 from app.packs p where p.offer_id = o.id))::int as offers_new,
      (select count(*) from app.offers o where o.status = 'review' and exists (select 1 from app.packs p where p.offer_id = o.id))::int as offers_changed,
      (select count(*) from app.complaints where status = 'new')::int as complaints,
      (select count(*) from app.photo_reviews where status = 'pending')::int as photos,
      (select count(*) from app.complaints where status = 'new' and created_at + make_interval(hours => ${s.complaintHours}) < now() + interval '6 hours')::int as due_today,
      (select count(*) from app.payments where status = 'failed' and created_at > now() - interval '1 day')::int as failed,
      (select count(*) from app.packs where units_left > 0 and valid_until < now() and valid_until > now() - make_interval(days => ${s.graceDays}) and valid_until + make_interval(days => ${s.graceDays}) < now() + interval '1 day')::int as grace,
      (select count(*) from app.packs where status <> 'pending_payment' and source <> 'carry')::int as sold,
      (select count(*) from app.payments where refund_status = 'failed' or (refund_status = 'pending' and coalesce((meta->>'refundAt')::timestamptz, created_at) < now() - interval '15 minutes'))::int as refund_failed,
      (select count(distinct user_id) from app.client_events where kind = 'error' and created_at > now() - interval '1 day')::int as app_errors,
      (select count(*) from app.fiscal_receipts where status in ('failed','reconcile') or (status = 'pending' and created_at < now() - interval '1 hour'))::int as fiscal_problems`);
    return { ...x, tickAt: s.lastTick || null, fiscalAlert: s.fiscalAlert || null };
  };
  r.get("/admin/pulse", async (c) => {
    const p = periodOf(c.req.query("period") ?? "today");
    const [now, prev, used, usedPrev] = await Promise.all([salesIn(p.from, p.to), salesIn(p.prevFrom, p.prevTo), usedIn(p.from, p.to), usedIn(p.prevFrom, p.prevTo)]);
    const [cl] = await rows<{ now: number; prev: number; active: number; total: number; paused: number }>(sql`select
      (select count(*) from app.users where created_at >= ${p.from})::int as now, (select count(*) from app.users where created_at >= ${p.prevFrom} and created_at < ${p.prevTo})::int as prev,
      (select count(*) from app.venues where status = 'active')::int as active, (select count(*) from app.venues where status in ('active','paused'))::int as total,
      (select count(*) from app.venues where status = 'paused')::int as paused`);
    const days = await rows<{ d: string; sales: number }>(sql`select to_char(g.d, 'YYYY-MM-DD') as d, coalesce(sum(p.price_paid), 0)::int as sales
      from generate_series((now() at time zone 'Asia/Almaty')::date - 6, (now() at time zone 'Asia/Almaty')::date, interval '1 day') g(d)
      left join app.packs p on (p.created_at at time zone 'Asia/Almaty')::date = g.d::date and p.status <> 'pending_payment' and p.source <> 'carry'
      group by g.d order by g.d`);
    const feed = await rows<{ kind: string; at: Date; first_name: string; last_name: string | null; title: string; venue: string; amount: number; units: number }>(sql`select * from (
        select 'buy' as kind, p.created_at as at, u.first_name, u.last_name, o.title, v.name as venue, p.price_paid as amount, p.units_total::int as units from app.packs p join app.users u on u.id = p.user_id join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id where p.status <> 'pending_payment' and p.source = 'purchase'
        union all select 'use', r.created_at, u.first_name, u.last_name, o.title, v.name, 0, r.units::int from app.redemptions r join app.packs p on p.id = r.pack_id join app.users u on u.id = p.user_id join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id where r.cancelled_at is null
        union all select case when od.type = 'plan' then 'plan' else 'order' end, od.created_at, u.first_name, u.last_name, o.title, v.name, 0, 1 from app.orders od join app.users u on u.id = od.user_id join app.packs p on p.id = od.pack_id join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id
        ${(await featureOn(db, "gifts")) ? sql`union all select 'gift', p.created_at, u.first_name, u.last_name, o.title, v.name, 0, 1 from app.packs p join app.users u on u.id = p.user_id join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id where p.source = 'gift'` : sql``}
        union all select 'complaint', cm.created_at, u.first_name, u.last_name, o.title, v.name, 0, 0 from app.complaints cm join app.users u on u.id = cm.user_id join app.packs p on p.id = cm.pack_id join app.offers o on o.id = p.offer_id join app.venues v on v.id = cm.venue_id
      ) x order by at desc limit 12`);
    return c.json({ ok: true, pulse: {
      sales: now.sales, salesGrowth: growth(now.sales, prev.sales), fee: now.fee, feeGrowth: growth(now.fee, prev.fee), packs: now.packs, packsDelta: now.packs - prev.packs,
      units: used, unitsGrowth: growth(used, usedPrev), clients: cl.now, clientsDelta: cl.now - cl.prev, venuesActive: cl.active, venuesTotal: cl.total, venuesPaused: cl.paused,
      week: days, weekTotal: days.reduce((a, d) => a + d.sales, 0),
      feed: feed.map((x) => ({ kind: x.kind, at: x.at, who: short(x.first_name, x.last_name), title: head(x.title), venue: x.venue, amount: x.amount, units: x.units })),
    }, attention: await attention() });
  });
  // Пилот воронкасы (Патша, 2026-11-21): ашты → ұсынысты көрді → сатып алуды бастады → сатып алды → қолданды → қайта алды.
  // Алғашқы үшеуі — қосымша оқиғаларынан (client_events), қалғаны — дерекқордың өзінен. Әр қадам — бірегей адам саны.
  r.get("/admin/funnel", async (c) => {
    const days = [7, 30, 90].includes(Number(c.req.query("days"))) ? Number(c.req.query("days")) : 30;
    const from = sql`now() - make_interval(days => ${days})`;
    const [f] = await rows<{ opened: number; viewed: number; started: number; bought: number; used: number; repeat: number }>(sql`
      with b as (select user_id from app.packs where status <> 'pending_payment' and source = 'purchase' and created_at > ${from})
      select (select count(distinct user_id) from app.client_events where kind = 'open' and created_at > ${from})::int as opened,
        (select count(distinct user_id) from app.client_events where kind = 'view' and created_at > ${from})::int as viewed,
        (select count(distinct user_id) from app.client_events where kind = 'buy_start' and created_at > ${from})::int as started,
        (select count(distinct user_id) from b)::int as bought,
        (select count(distinct p.user_id) from app.redemptions r join app.packs p on p.id = r.pack_id where r.cancelled_at is null and r.created_at > ${from})::int as used,
        (select count(*) from (select user_id from b group by user_id having count(*) >= 2) t)::int as repeat`);
    // Ең көп қаралған ұсыныстар: қанша адам көрді, қаншасы сатып алды
    const top = await rows<{ slug: string; title: string; viewers: number; buyers: number }>(sql`
      with v as (select ref, count(distinct user_id)::int as viewers from app.client_events where kind = 'view' and ref is not null and created_at > ${from} group by ref order by viewers desc limit 8)
      select v.ref as slug, coalesce(o.title, v.ref) as title, v.viewers,
        (select count(distinct p.user_id) from app.packs p where p.offer_id = o.id and p.status <> 'pending_payment' and p.source = 'purchase' and p.created_at > ${from})::int as buyers
      from v left join app.offers o on o.slug = v.ref order by v.viewers desc`);
    return c.json({ ok: true, days, funnel: f, top: top.map((x) => ({ ...x, check: offerNeedsCheck(x.viewers, x.buyers) })), lines: ANALYTICS_LINES.offerCheck });
  });
  // Пилот көрсеткіштері (Патша, 2026-11-27; 30-құжат): екінші пакет, жаңа клиент үлесі, сыйлық, кассадағы уақыт, арналар — «өтті / өзгерту керек» белгісімен
  r.get("/admin/pilot", async (c) => {
    const days = [7, 14, 30, 60, 90].includes(Number(c.req.query("days"))) ? Number(c.req.query("days")) : 30;
    return c.json({ ok: true, pilot: await pilotReport(db, days) });
  });
  // Қосымша қателері (соңғы 7 күн): бірдей хабарламалар топталады — неше рет, неше адамда, соңғысы қашан, қай бетте
  r.get("/admin/errors", async (c) => {
    const list = await rows<{ msg: string; n: number; users: number; last_at: Date; route: string | null; ver: string | null; platform: string | null; stack: string | null }>(sql`
      select coalesce(meta->>'msg', '?') as msg, count(*)::int as n, count(distinct user_id)::int as users, max(created_at) as last_at,
        (array_agg(meta->>'route' order by created_at desc))[1] as route, (array_agg(meta->>'ver' order by created_at desc))[1] as ver,
        (array_agg(meta->>'platform' order by created_at desc))[1] as platform, (array_agg(meta->>'stack' order by created_at desc))[1] as stack
      from app.client_events where kind = 'error' and created_at > now() - interval '7 days' group by 1 order by max(created_at) desc limit 30`);
    const [d] = await rows<{ day: number; users: number }>(sql`select count(*)::int as day, count(distinct user_id)::int as users from app.client_events where kind = 'error' and created_at > now() - interval '24 hours'`);
    return c.json({ ok: true, day: d.day, dayUsers: d.users, items: list });
  });
  // Клиентті ұстау көрсеткіштері (Хормози: өлшенбейтін нәрсе жақсармайды; Патша, 2026-11-19). Соңғы 90 күн.
  r.get("/admin/retention", async (c) => {
    const [x] = await rows<{ first_use_h: number | null; first_used: number; bought: number; buyers: number; repeat: number; revenue: number; cust: number }>(sql`
      with b as (select p.id, p.user_id, p.created_at, p.price_paid from app.packs p where p.status <> 'pending_payment' and p.source = 'purchase' and p.created_at > now() - interval '90 days'),
        f as (select b.id, min(e.created_at) as first_at from b join app.pack_events e on e.pack_id = b.id and e.units_delta < 0 group by b.id)
      select (select percentile_cont(0.5) within group (order by extract(epoch from f.first_at - b.created_at) / 3600) from f join b on b.id = f.id)::float as first_use_h,
        (select count(*) from f)::int as first_used, (select count(*) from b)::int as bought,
        (select count(distinct user_id) from b)::int as buyers,
        (select count(*) from (select user_id from b group by user_id having count(*) >= 2) t)::int as repeat,
        (select coalesce(sum(p.price_paid), 0) from app.packs p where p.status <> 'pending_payment' and p.source <> 'carry' and p.price_paid > 0)::int as revenue,
        (select count(distinct p.user_id) from app.packs p where p.status <> 'pending_payment' and p.source <> 'carry' and p.price_paid > 0)::int as cust`);
    const reasons = await rows<{ reason: string; n: number }>(sql`select reason, count(*)::int as n from app.feedback where kind = 'renew_off' and created_at > now() - interval '90 days' group by reason order by n desc`);
    return c.json({ ok: true, retention: {
      firstUseHours: x.first_use_h == null ? null : Math.round(x.first_use_h * 10) / 10,
      firstUseShare: x.bought ? Math.round((x.first_used / x.bought) * 100) : null,
      repeatShare: x.buyers ? Math.round((x.repeat / x.buyers) * 100) : null, buyers: x.buyers,
      ltv: x.cust ? Math.round(x.revenue / x.cust) : null,
      renewOff: reasons,
    } });
  });
  r.get("/admin/attention", async (c) => c.json({ ok: true, attention: await attention() }));
  // Метрикалар (Патша, 2026-11-22): барлық стартап көрсеткіштері бір жерде (src/metrics.ts)
  r.get("/admin/metrics", async (c) => {
    const days = [7, 30, 90, 365].includes(Number(c.req.query("days"))) ? Number(c.req.query("days")) : 30;
    await snapshot(db).catch(() => null); // бүгінгі күндік сурет
    return c.json({ ok: true, metrics: await metricsReport(db, Number(cfg.MEDEO_FEE_PCT), days) });
  });
  // Қаржы жазбалары: жарнама шығыны (CAC), басқа шығын (burn), қолдағы ақша (runway) — қолмен енгізіледі
  const Fin = z.object({ kind: z.enum(["marketing", "cost", "cash"]), category: z.string().trim().min(1).max(40), amount: z.number().int().min(0).max(1_000_000_000), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: z.string().max(200).optional() });
  r.get("/admin/finance", async (c) => c.json({ ok: true, entries: await rows(sql`select id, kind, category, amount, to_char(day, 'YYYY-MM-DD') as day, note, created_at as at from app.finance_entries order by day desc, created_at desc limit 200`) }));
  r.post("/admin/finance", async (c) => {
    const b = Fin.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [row] = await db.insert(financeEntries).values({ ...b.data, note: b.data.note ?? null, createdBy: c.get("user").id }).returning({ id: financeEntries.id });
    await log(c, "finance_add", row.id, b.data);
    return c.json({ ok: true, id: row.id });
  });
  r.post("/admin/finance/:id/delete", async (c) => {
    const id = c.req.param("id");
    if (!/^[0-9a-f-]{36}$/.test(id)) return c.json({ ok: false, error: "bad_request" }, 400);
    const body = (await c.req.json().catch(() => ({}))) as { pin?: unknown };
    const bad = await danger(c, body?.pin); if (bad) return bad; // ақшаға қатысты — PIN (Патша, 2026-12-06)
    await db.delete(financeEntries).where(sql`${financeEntries.id} = ${id}`);
    await log(c, "finance_delete", id);
    return c.json({ ok: true });
  });
  // Сәтсіз қайтарулар (провайдер қабылдамаған не 15 мин асқан pending): тізім, «Қайта жіберу» және «Пакетті босату» (src/refund.ts, 47-құжат №5)
  r.get("/admin/refunds/failed", async (c) => {
    const list = await rows<Row>(sql`select p.id, p.amount, p.refunded, p.refund_status, p.refund_failure, p.meta->>'lastRefund' as last, p.meta->>'refundAt' as at, (p.meta ? 'pendingRefund') as has_pending, u.first_name, u.last_name from app.payments p join app.users u on u.id = p.user_id
      where p.refund_status = 'failed' or (p.refund_status = 'pending' and coalesce((p.meta->>'refundAt')::timestamptz, p.created_at) < now() - interval '15 minutes') order by p.created_at desc limit 100`);
    return c.json({ ok: true, refunds: list.map((x) => ({ id: x.id, amount: Number(x.last ?? x.refunded), status: x.refund_status, reason: x.refund_failure, at: x.at, hasPendingPack: Boolean(x.has_pending), customer: short(String(x.first_name), x.last_name as string | null) })) });
  });
  r.post("/admin/payments/:id/refund-retry", async (c) => {
    const body = await c.req.json().catch(() => ({})) as { pin?: unknown };
    const bad = await danger(c, body.pin); if (bad) return bad; // ақша әрекеті — PIN-мен
    // Жолды бір сұраумен «алып қоямыз» (failed не >15 мин pending → pending): екі рет басылса да ақша екі рет қайтарылмайды
    const [x] = await rows<{ id: string }>(sql`update app.payments set refund_status = 'pending', refund_failure = null,
        meta = coalesce(meta, '{}'::jsonb) || jsonb_build_object('refundAt', now())
      where id = ${c.req.param("id")}
        and (refund_status = 'failed' or (refund_status = 'pending' and coalesce((meta->>'refundAt')::timestamptz, created_at) < now() - interval '15 minutes'))
      returning id`);
    if (!x) return c.json({ ok: false, error: "not_failed" }, 409);
    const st = await pushRefund(db, cfg, x.id);
    await log(c, "Қайтару қайта жіберілді", `${x.id.slice(0, 8)} · ${st}`, { paymentId: x.id, result: st });
    return c.json({ ok: st === "done", refundStatus: st });
  });
  r.post("/admin/payments/:id/refund-rollback", async (c) => {
    const body = await c.req.json().catch(() => ({})) as { pin?: unknown };
    const bad = await danger(c, body.pin); if (bad) return bad; // ақша әрекеті — PIN-мен
    const [ok] = await rows<{ id: string }>(sql`select id from app.payments
      where id = ${c.req.param("id")} and (meta ? 'pendingRefund')
        and (refund_status = 'failed' or (refund_status = 'pending' and coalesce((meta->>'refundAt')::timestamptz, created_at) < now() - interval '15 minutes'))`);
    if (!ok) return c.json({ ok: false, error: "not_rollbackable" }, 409);
    await rollbackRefund(db, ok.id, "admin_rollback");
    await log(c, "Қайтару пакеті босатылды", ok.id.slice(0, 8), { paymentId: ok.id });
    return c.json({ ok: true });
  });

  // ── 03 · Мекемелер ──────────────────────────────────────────────
  r.get("/admin/venues", async (c) => {
    const q = (c.req.query("q") ?? "").trim();
    const like = `%${q}%`;
    const list = await rows<Row>(sql`select v.id, v.name, v.kind, v.city, v.status, v.rating, v.reviews_count as reviews, v.created_at,
        (select count(*) from app.branches b where b.venue_id = v.id and b.active)::int as branches,
        coalesce((select sum(p.price_paid) from app.packs p join app.offers o on o.id = p.offer_id where o.venue_id = v.id and p.status <> 'pending_payment' and p.created_at > now() - interval '30 days'), 0)::int as sales30
      from app.venues v where v.status in ('active','paused','closed') and (${q} = '' or v.name ilike ${like} or v.city ilike ${like}) order by sales30 desc, v.name`);
    const apps = await rows<Row>(sql`select a.id, a.data->>'name' as name, a.data->>'kind' as kind, a.data->>'bin' as bin, a.submitted_at from app.venue_applications a
      where a.status = 'review' and (${q} = '' or a.data->>'name' ilike ${like} or a.data->>'bin' like ${like}) order by a.submitted_at`);
    return c.json({ ok: true, venues: list.map((v) => ({ ...v, kindName: kindName[v.kind as string] })), applications: apps.map((a) => ({ ...a, kindName: kindName[a.kind as string] ?? "—" })) });
  });

  // Мекеме жапсырмалары (Патша, 2026-11-22): әр филиалдың тұрақты QR-ы, сканер/қолдану саны (30 күн), жапсырма режимі
  r.get("/admin/venues/:id/stickers", async (c) => {
    const id = c.req.param("id");
    const [v] = await rows<{ name: string; sticker_enabled: boolean }>(sql`select name, sticker_enabled from app.venues where id = ${id}`);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    // Кодсыз филиалдар (миграциядан кейін қосылғандар) — код береміз
    await db.execute(sql`update app.branches set sticker_code = upper(substr(md5(random()::text || id::text), 1, 6)) where venue_id = ${id} and sticker_code is null`);
    const list = await rows<{ id: string; address: string; active: boolean; code: string; scans30: number; uses30: number }>(sql`
      select b.id, b.address, b.active, b.sticker_code as code,
        (select count(*) from app.sticker_scans s where s.branch_id = b.id and s.created_at > now() - interval '30 days')::int as scans30,
        (select count(*) from app.redemptions r where r.branch_id = b.id and r.cancelled_at is null and r.created_at > now() - interval '30 days')::int as uses30
      from app.branches b where b.venue_id = ${id} order by b.created_at`);
    return c.json({ ok: true, venue: { id, name: v.name, enabled: v.sticker_enabled }, branches: list.map((b) => ({ ...b, url: stickerUrl(cfg, b.code) })) });
  });
  r.post("/admin/venues/:id/stickers", async (c) => {
    const b = z.object({ enabled: z.boolean() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const id = c.req.param("id");
    const res = await db.update(venues).set({ stickerEnabled: b.data.enabled }).where(eq(venues.id, id)).returning({ name: venues.name });
    if (!res[0]) return c.json({ ok: false, error: "not_found" }, 404);
    await log(c, b.data.enabled ? "Жапсырма режимі қосылды" : "Жапсырма режимі өшірілді", res[0].name);
    return c.json({ ok: true, enabled: b.data.enabled });
  });
  r.get("/admin/venues/:id", async (c) => {
    const id = c.req.param("id");
    const [v] = await rows<Row & { fee_pct: number | null }>(sql`select v.*, v.reviews_count as reviews from app.venues v where v.id = ${id}`);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    const [s] = await rows<{ sales30: number; prev30: number; fee30: number; uses30: number; complaints30: number; branches: number; offers: number; team: number; complaints: number; notes: number; active_packs: number }>(sql`select
      coalesce((select sum(p.price_paid) from app.packs p join app.offers o on o.id = p.offer_id where o.venue_id = ${id} and p.status <> 'pending_payment' and p.created_at > now() - interval '30 days'), 0)::int as sales30,
      coalesce((select sum(p.price_paid) from app.packs p join app.offers o on o.id = p.offer_id where o.venue_id = ${id} and p.status <> 'pending_payment' and p.created_at between now() - interval '60 days' and now() - interval '30 days'), 0)::int as prev30,
      coalesce((select sum(coalesce(
        (select (rc.internal->'money'->>'medeoFee')::int from app.receipts rc where rc.pack_id = p.id and rc.kind = 'purchase' order by rc.created_at limit 1),
        round(p.price_paid * ${feeExpr} / 100.0)
      )) from app.packs p join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id where o.venue_id = ${id} and p.status <> 'pending_payment' and p.created_at > now() - interval '30 days'), 0)::int as fee30,
      ((select count(*) from app.redemptions r join app.branches b on b.id = r.branch_id where b.venue_id = ${id} and r.cancelled_at is null and r.created_at > now() - interval '30 days')
        + (select count(*) from app.orders o join app.branches b on b.id = o.branch_id where b.venue_id = ${id} and o.status = 'done' and o.created_at > now() - interval '30 days'))::int as uses30,
      (select count(*) from app.complaints c join app.packs p on p.id = c.pack_id where c.venue_id = ${id} and p.status in ('active','used','expired') and c.created_at > now() - interval '30 days' and not (c.status = 'rejected' and exists (select 1 from app.admins a where a.user_id = c.decided_by)))::int as complaints30,
      (select count(*) from app.branches where venue_id = ${id} and active)::int as branches,
      (select count(*) from app.offers where venue_id = ${id} and status = 'active')::int as offers,
      (select count(*) from app.venue_staff where venue_id = ${id} and status = 'active')::int as team,
      (select count(*) from app.complaints where venue_id = ${id})::int as complaints,
      (select count(*) from app.venue_notes where venue_id = ${id})::int as notes,
      (select count(*) from app.packs p join app.offers o on o.id = p.offer_id where o.venue_id = ${id} and p.status = 'active' and p.units_left > 0 and p.valid_until > now())::int as active_packs`);
    // Айла белгілері (Патша, 2026-11-17): күйген бірлік үлесі (90 күн, платформа орташасымен) және «мекеме қабылдамады» шағымдары (30 күн, түрлі клиент)
    const [g] = await rows<{ burned: number; sold: number; burned_all: number; sold_all: number; refused: number }>(sql`select
      (coalesce((select sum(b.units) from app.bonuses b join app.packs p on p.id = b.pack_id join app.offers o on o.id = p.offer_id where o.venue_id = ${id} and b.created_at > now() - interval '90 days'), 0)
        + coalesce((select -sum(e.units_delta) from app.pack_events e join app.packs p on p.id = e.pack_id join app.offers o on o.id = p.offer_id where o.venue_id = ${id} and e.type = 'burn' and e.created_at > now() - interval '90 days'), 0))::int as burned,
      coalesce((select sum(p.units_total) from app.packs p join app.offers o on o.id = p.offer_id where o.venue_id = ${id} and p.status <> 'pending_payment' and p.source <> 'carry' and p.created_at > now() - interval '120 days'), 0)::int as sold,
      (coalesce((select sum(b.units) from app.bonuses b where b.pack_id is not null and b.created_at > now() - interval '90 days'), 0)
        + coalesce((select -sum(e.units_delta) from app.pack_events e where e.type = 'burn' and e.created_at > now() - interval '90 days'), 0))::int as burned_all,
      coalesce((select sum(p.units_total) from app.packs p where p.status <> 'pending_payment' and p.source <> 'carry' and p.created_at > now() - interval '120 days'), 0)::int as sold_all,
      (select count(distinct c.user_id) from app.complaints c join app.packs p on p.id = c.pack_id where c.venue_id = ${id} and p.status in ('active','used','expired') and c.reason = 'refused' and c.created_at > now() - interval '30 days' and not (c.status = 'rejected' and exists (select 1 from app.admins a where a.user_id = c.decided_by)))::int as refused`);
    const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
    const [{ unique_raters: uniqueRaters }] = await rows<{ unique_raters: number }>(sql`select count(distinct user_id)::int as unique_raters from app.ratings where venue_id = ${id}`);
    const fee = (v.fee_pct ?? (v.auto_fee_pct as number | null) ?? cfg.MEDEO_FEE_PCT);
    const complaintShare = s.uses30 ? Math.round((s.complaints30 / s.uses30) * 1000) / 10 : (s.complaints30 > 0 ? 100 : 0);
    return c.json({ ok: true, venue: { id: v.id, name: v.name, kind: v.kind, kindName: kindName[v.kind as string], city: v.city, status: v.status, statusNote: v.status_note, createdAt: v.created_at, rating: v.rating, reviews: v.reviews,
      feePct: fee, autoFeePct: (v.auto_fee_pct as number | null) ?? null, feeCustom: v.fee_pct !== null, sales30: s.sales30, salesGrowth: growth(s.sales30, s.prev30), fee30: s.fee30, complaintShare,
      branches: s.branches, offers: s.offers, team: s.team, complaints: s.complaints, notes: s.notes, activePacks: s.active_packs,
      burnShare: pct(g.burned, g.sold), burnAvg: pct(g.burned_all, g.sold_all), refused30: g.refused,
      eligible8: Number(v.rating ?? 0) >= 4.7 && Number(uniqueRaters) >= 20 && complaintShare < 2,
      // Міндеттеме шегі (0043): жұмсалмаған бірліктердің құны / шек
      outstanding: await venueOutstanding(db, id), liabilityCap: venueCapOf({ monthlyRevenue: v.monthly_revenue as number | null, liabilityCap: v.liability_cap as number | null }, await getSettings(db)),
      monthlyRevenue: v.monthly_revenue ?? null, capCustom: v.liability_cap != null } });
  });
  // Мекеме тәуекелі: айлық табыс және қолмен шек (бос — айлық табыстың %-ы) — PIN-мен
  r.post("/admin/venues/:id/risk", async (c) => {
    const b = z.object({ monthlyRevenue: z.number().int().min(0).max(10_000_000_000).nullable(), liabilityCap: z.number().int().min(0).max(1_000_000_000).nullable(), pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const [v] = await db.select().from(venues).where(eq(venues.id, c.req.param("id"))).limit(1);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    await db.update(venues).set({ monthlyRevenue: b.data.monthlyRevenue, liabilityCap: b.data.liabilityCap }).where(eq(venues.id, v.id));
    await log(c, "Мекеме шегі өзгерді", v.name, { venueId: v.id, before: { monthlyRevenue: v.monthlyRevenue, liabilityCap: v.liabilityCap }, after: { monthlyRevenue: b.data.monthlyRevenue, liabilityCap: b.data.liabilityCap } });
    return c.json({ ok: true });
  });
  // Комиссия (10 — негізгі, 8 — жоғары рейтинг, null — автоматты режим): PIN-мен
  r.post("/admin/venues/:id/fee", async (c) => {
    const b = z.object({ feePct: z.union([z.literal(8), z.literal(10), z.null()]), pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const [v] = await db.select().from(venues).where(eq(venues.id, c.req.param("id"))).limit(1);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    const before = v.feePct ?? v.autoFeePct ?? cfg.MEDEO_FEE_PCT;
    await db.update(venues).set({ feePct: b.data.feePct }).where(eq(venues.id, v.id));
    await refreshFees(db);
    const afterLabel = b.data.feePct === null ? "автоматты" : `${b.data.feePct}%`;
    await log(c, "Комиссия өзгерді", `${v.name} · ${before}% → ${afterLabel}`, { venueId: v.id, before, after: b.data.feePct });
    return c.json({ ok: true });
  });
  // Тоқтату (уақытша: paused) / біржола (closed) / қайта қосу (active): PIN-мен, себебі мекемеге көрінеді
  r.post("/admin/venues/:id/status", async (c) => {
    const b = z.object({ status: z.enum(["active", "paused", "closed"]), reason: z.string().trim().max(200).default(""), pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    if (b.data.status !== "active" && b.data.reason.length < 3) return c.json({ ok: false, error: "reason_required" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const [v] = await db.select().from(venues).where(eq(venues.id, c.req.param("id"))).limit(1);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    await db.update(venues).set({ status: b.data.status, statusNote: b.data.status === "active" ? null : b.data.reason }).where(eq(venues.id, v.id));
    await log(c, b.data.status === "active" ? "Мекеме қайта қосылды" : b.data.status === "paused" ? "Мекеме тоқтатылды" : "Мекеме біржола жабылды", `${v.name}${b.data.reason ? " · " + b.data.reason : ""}`, { venueId: v.id, from: v.status, to: b.data.status });
    await notify?.venueStatus(v.id, b.data.status !== "active", b.data.reason);
    return c.json({ ok: true });
  });
  r.post("/admin/venues/:id/message", async (c) => {
    const b = z.object({ text: z.string().trim().min(3).max(800) }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [v] = await db.select().from(venues).where(eq(venues.id, c.req.param("id"))).limit(1);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    const n = (await notify?.toVenue(v.id, b.data.text)) ?? 0;
    await log(c, "Мекемеге хабарлама", `${v.name} · ${b.data.text.slice(0, 60)}`);
    return c.json({ ok: true, sent: n });
  });
  r.get("/admin/venues/:id/notes", async (c) => c.json({ ok: true, notes: await rows(sql`select n.id, n.text, n.created_at as at, u.first_name as author from app.venue_notes n join app.users u on u.id = n.admin_id where n.venue_id = ${c.req.param("id")} order by n.created_at desc`) }));
  r.post("/admin/venues/:id/notes", async (c) => {
    const b = z.object({ text: z.string().trim().min(2).max(1000) }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    await db.insert(venueNotes).values({ venueId: c.req.param("id"), adminId: c.get("user").id, text: b.data.text });
    return c.json({ ok: true });
  });
  // Мекемеге аударымдар (0033): тізім, жиынтық және келесі аударымның ұсынылатын кезеңі (соңғы аударылған күннен кешеге дейін)
  // Аударымдар алушы бойынша (0034): франшиза желісінде әр заңды тұлғаның өз қалдығы, өз ұсынылатын кезеңі
  r.get("/admin/venues/:id/payouts", async (c) => {
    const id = c.req.param("id");
    const list = await payoutsOf(db, id, 100);
    const bal = await balance(db, id);
    const day0 = almatyDayStart();
    const toDay = new Date(day0 - 86400_000 + 5 * 3600_000).toISOString().slice(0, 10); // кеше (Алматы)
    const suggestFor = async (paidThrough: string | null, branchIds?: string[]) => {
      const fromDay = paidThrough
        ? new Date(Date.parse(paidThrough) + 86400_000).toISOString().slice(0, 10)
        : await earliestAccruedDay(db, id, new Date(day0), branchIds);
      return fromDay && fromDay > toDay ? null : { from: fromDay, to: toDay,
        amount: await accrued(db, id, fromDay ? new Date(Date.parse(fromDay) - 5 * 3600_000) : null, new Date(day0), branchIds) };
    };
    const gs = await balances(db, id);
    const remainderFor = async (g: (typeof gs)[number]) => {
      if (!g.paidThrough) return null;
      const coveredEnd = new Date(Date.parse(g.paidThrough) + 86400_000 - 5 * 3600_000);
      const coveredEarned = await accrued(db, id, null, coveredEnd, g.branches.map((b) => b.id));
      const remDue = Math.max(0, coveredEarned - g.paid);
      if (remDue <= 0) return null;
      const last = await lastPayoutOfGroup(db, id, g.payee, gs.length);
      return last ? { from: last.from, to: last.to, amount: remDue } : null;
    };
    const groups = await Promise.all(gs.map(async (g) => ({ ...g, suggest: await suggestFor(g.paidThrough, g.branches.map((b) => b.id)), remainder: await remainderFor(g) })));
    return c.json({ ok: true, balance: bal, payouts: list, suggest: await suggestFor(bal.paidThrough), groups });
  });
  const Payout = z.object({ amount: z.number().int().min(1).max(1_000_000_000), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), ref: z.string().trim().max(80).optional(), note: z.string().trim().max(200).optional(), payeeId: z.string().uuid().optional(), remainder: z.boolean().optional(), pin: z.string() });
  r.post("/admin/venues/:id/payouts", async (c) => {
    const b = Payout.safeParse(await c.req.json().catch(() => null));
    if (!b.success || b.data.from > b.data.to) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const [v] = await db.select().from(venues).where(eq(venues.id, c.req.param("id"))).limit(1);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    const ps = await payeesOf(db, v.id);
    // Алушы: көрсетілгені (осы мекеменікі болуы керек), болмаса негізгісі
    const pe = b.data.payeeId ? ps.find((p) => p.id === b.data.payeeId) : ps.find((p) => p.isMain);
    if (b.data.payeeId && !pe) return c.json({ ok: false, error: "bad_payee" }, 400);
    if (ps.length > 1 && !b.data.payeeId) return c.json({ ok: false, error: "payee_required" }, 400);
    // AUD-028: қос аударым жарысынан қорғаныс — мекеме бойынша pg_advisory_xact_lock ішінде тексеріп жазамыз
    const out = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('payout:' || ${v.id}))`);
      if (b.data.remainder) {
        const gs = await balances(tx as unknown as Db, v.id);
        const grp = gs.find((g) => (pe ? g.payee?.id === pe.id : ps.length === 0)) ?? (gs.length === 1 ? gs[0] : undefined);
        if (!grp || grp.due <= 0) return { ok: false as const, error: "already_paid" };
        if (b.data.amount > grp.due) return { ok: false as const, error: "exceeds_due", due: grp.due };
      } else {
        const same = pe ? (pe.isMain ? sql`and (payee_id = ${pe.id} or payee_id is null)` : sql`and payee_id = ${pe.id}`) : sql``;
        const overlap = ((await tx.execute(sql`select count(*)::int as n from app.venue_payouts where venue_id = ${v.id} ${same} and period_from <= ${b.data.to}::date and period_to >= ${b.data.from}::date`)).rows[0] as { n: number }).n;
        if (overlap) return { ok: false as const, error: "overlap" };
      }
      const [row] = await tx.insert(venuePayouts).values({ venueId: v.id, payeeId: pe?.id ?? null, amount: b.data.amount, periodFrom: b.data.from, periodTo: b.data.to, paidAt: b.data.paidAt,
        ref: b.data.ref || null, note: b.data.note || null, createdBy: c.get("user").id }).returning({ id: venuePayouts.id });
      return { ok: true as const, id: row.id };
    });
    if (!out.ok) return c.json({ ok: false, error: out.error, ...("due" in out ? { due: out.due } : {}) }, 409);
    await log(c, b.data.remainder ? "Мекемеге аударым (қалдық)" : "Мекемеге аударым", `${v.name}${pe ? " · " + pe.legalName : ""} · ${b.data.amount} ₸ · ${b.data.from}…${b.data.to}`, { venueId: v.id, payoutId: out.id, payeeId: pe?.id ?? null, amount: b.data.amount, ...(b.data.remainder ? { remainder: true } : {}) });
    await notify?.toVenue(v.id, `💸 Medeo ${ps.length > 1 && pe ? `«${pe.legalName}» шотына ` : "сізге "}${b.data.amount.toLocaleString("ru-RU")} ₸ аударды (${b.data.from} — ${b.data.to} кезеңі)${b.data.ref ? `. Құжат: ${b.data.ref}` : ""}.`, { pref: "paymentSent" });
    return c.json({ ok: true, id: out.id });
  });

  // Ақша алушылар (заңды тұлғалар) және филиалдарды бөлу
  r.get("/admin/venues/:id/payees", async (c) => {
    const id = c.req.param("id");
    const bs = await rows(sql`select id, address, payee_id as "payeeId", active from app.branches where venue_id = ${id} order by created_at`);
    return c.json({ ok: true, payees: await payeesOf(db, id), branches: bs });
  });
  const PayeeBody = z.object({ id: z.string().uuid().optional(), legalName: z.string().trim().min(2).max(120), bin: z.string().trim().regex(/^\d{12}$/).optional().or(z.literal("")),
    iban: z.string().trim().max(40).optional(), contractNo: z.string().trim().max(60).optional(), isMain: z.boolean().optional(), branchIds: z.array(z.string().uuid()).max(500), pin: z.string() }).strict();
  r.post("/admin/venues/:id/payees", async (c) => {
    const b = PayeeBody.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const d = b.data;
    const iban = d.iban ? d.iban.replace(/\s/g, "").toUpperCase() : "";
    if (d.bin && !validBin(d.bin)) return c.json({ ok: false, error: "bad_bin" }, 400);
    if (iban && !validIban(iban)) return c.json({ ok: false, error: "bad_iban" }, 400);
    const bad = await danger(c, d.pin); if (bad) return bad;
    const venueId = c.req.param("id");
    const [v] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    const res = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('payees:' || ${venueId}))`);
      const ps = await payeesOf(tx as unknown as Db, venueId);
      const cur = d.id ? ps.find((p) => p.id === d.id) : undefined;
      if (d.id && !cur) return { ok: false as const, status: 404 as const, error: "not_found" };
      const main = d.isMain ?? (cur ? cur.isMain : ps.length === 0);
      // AUD-032: жалғыз негізгі алушыдан isMain белгісін алып тастауға тыйым
      if (cur?.isMain && !main && !ps.some((p) => p.id !== cur.id && p.isMain)) {
        return { ok: false as const, status: 409 as const, error: "main_required" };
      }
      if (main) await tx.update(venuePayees).set({ isMain: false }).where(eq(venuePayees.venueId, venueId));
      const vals = { legalName: d.legalName, bin: d.bin || null, iban: iban || null, bank: iban ? bankOf(iban)?.[0] ?? null : null, contractNo: d.contractNo || null, isMain: main };
      const pid = d.id ? (await tx.update(venuePayees).set(vals).where(eq(venuePayees.id, d.id)).returning({ id: venuePayees.id }))[0].id
        : (await tx.insert(venuePayees).values({ venueId, ...vals }).returning({ id: venuePayees.id }))[0].id;
      // Тізімнен алынған филиалдар — негізгі алушыға (payee_id бос), тізімдегілер — осы алушыға
      await tx.execute(sql`update app.branches set payee_id = null where venue_id = ${venueId} and payee_id = ${pid}`);
      if (d.branchIds.length) await tx.execute(sql`update app.branches set payee_id = ${pid} where venue_id = ${venueId} and id in ${d.branchIds}`);
      return { ok: true as const, id: pid };
    });
    if (!res.ok) return c.json({ ok: false, error: res.error }, res.status);
    await log(c, d.id ? "Алушы өзгертілді" : "Алушы қосылды", `${v.name} · ${d.legalName}`, { venueId, payeeId: res.id, branches: d.branchIds.length });
    return c.json({ ok: true, id: res.id });
  });
  r.post("/admin/venues/:id/payees/:pid/delete", async (c) => {
    const b = z.object({ pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const venueId = c.req.param("id"), pid = c.req.param("pid");
    if (!/^[0-9a-f-]{36}$/.test(pid)) return c.json({ ok: false, error: "bad_request" }, 400);
    const [pe] = await db.select().from(venuePayees).where(and(eq(venuePayees.id, pid), eq(venuePayees.venueId, venueId))).limit(1);
    if (!pe) return c.json({ ok: false, error: "not_found" }, 404);
    if (pe.isMain) return c.json({ ok: false, error: "main_payee" }, 409);
    const [n] = await rows<{ n: number }>(sql`select count(*)::int as n from app.venue_payouts where payee_id = ${pid}`);
    if (n.n) return c.json({ ok: false, error: "has_payouts" }, 409);
    await db.transaction(async (tx) => {
      await tx.update(branches).set({ payeeId: null }).where(eq(branches.payeeId, pid));
      await tx.delete(venuePayees).where(eq(venuePayees.id, pid));
    });
    await log(c, "Алушы жойылды", pe.legalName, { venueId, payeeId: pid });
    return c.json({ ok: true });
  });
  r.post("/admin/venues/:id/payouts/:pid/delete", async (c) => {
    const b = z.object({ pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const pid = c.req.param("pid");
    if (!/^[0-9a-f-]{36}$/.test(pid)) return c.json({ ok: false, error: "bad_request" }, 400);
    const del = await db.delete(venuePayouts).where(and(eq(venuePayouts.id, pid), eq(venuePayouts.venueId, c.req.param("id")))).returning({ amount: venuePayouts.amount });
    if (!del.length) return c.json({ ok: false, error: "not_found" }, 404);
    await log(c, "Аударым жойылды", `${del[0].amount} ₸`, { venueId: c.req.param("id"), payoutId: pid });
    return c.json({ ok: true });
  });
  r.get("/admin/venues/:id/branches", async (c) => c.json({ ok: true, branches: await rows(sql`select id, address, active, is_247, closed_until from app.branches where venue_id = ${c.req.param("id")} order by created_at`) }));
  r.get("/admin/venues/:id/team", async (c) => c.json({ ok: true, team: await rows(sql`select u.id as user_id, u.first_name, u.last_name, u.username, s.role, s.status from app.venue_staff s join app.users u on u.id = s.user_id where s.venue_id = ${c.req.param("id")} order by s.role, u.first_name`) }));
  // Иені тағайындау (PIN-мен, #26): егер мекемеде жалғыз ие қалса не аккаунтын жоюы керек болса
  r.post("/admin/venues/:id/owner", async (c) => {
    const b = z.object({ userId: z.string().uuid(), pin: z.string() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const venueId = c.req.param("id");
    const [v] = await db.select({ id: venues.id, name: venues.name }).from(venues).where(eq(venues.id, venueId)).limit(1);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    const [u] = await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, deletedAt: users.deletedAt }).from(users).where(eq(users.id, b.data.userId)).limit(1);
    if (!u || u.deletedAt) return c.json({ ok: false, error: "user_not_found" }, 404);
    await db.insert(venueStaff).values({ venueId, userId: u.id, role: "owner", status: "active", branchId: null })
      .onConflictDoUpdate({ target: [venueStaff.venueId, venueStaff.userId], set: { role: "owner", status: "active", branchId: null } });
    await log(c, "Мекеме иесі тағайындалды", `${v.name} · ${short(u.firstName, u.lastName)}`, { venueId, userId: u.id });
    return c.json({ ok: true });
  });

  // Өтінімдер (Figma «Өтінімдер», «Өтінім беті», «Қайтару себебі», «Өтінім бекітілді»)
  r.get("/admin/applications", async (c) => {
    const st = c.req.query("status") ?? "review";
    const list = await rows<Row>(sql`select a.id, a.status, a.data->>'name' as name, a.data->>'kind' as kind, a.data->>'legalName' as legal_name, a.submitted_at, a.decided_at, a.note
      from app.venue_applications a where a.status = ${st} order by a.submitted_at nulls last limit 100`);
    const [n] = await rows<{ review: number; need_info: number; rejected: number }>(sql`select count(*) filter (where status = 'review')::int as review, count(*) filter (where status = 'need_info')::int as need_info, count(*) filter (where status = 'rejected')::int as rejected from app.venue_applications`);
    return c.json({ ok: true, counts: n, applications: list.map((a) => ({ ...a, kindName: kindName[a.kind as string] ?? "—", form: /^(ЖШС|ТОО|LLP)/i.test(String(a.legal_name ?? "")) ? "ЖШС" : "ЖК" })) });
  });
  r.get("/admin/applications/:id", async (c) => {
    const [a] = await db.select().from(venueApplications).where(eq(venueApplications.id, c.req.param("id"))).limit(1);
    if (!a) return c.json({ ok: false, error: "not_found" }, 404);
    const d = a.data as AppData;
    const docs = await rows<{ id: string; kind: string; file_name: string; mime: string; size: number }>(sql`select id, kind, file_name, mime, size from app.venue_docs where application_id = ${a.id} order by created_at`);
    const bank = d.iban ? bankOf(d.iban) : null;
    return c.json({ ok: true, application: { id: a.id, status: a.status, note: a.note, submittedAt: a.submittedAt, data: { ...d, kindName: kindName[d.kind ?? ""] ?? "—", bank: bank?.[0] ?? null, posName: d.pos ? (d.pos === "other" ? d.posOther || posName.other : posName[d.pos]) : null }, docs, venueId: a.venueId,
      admission: admission(d, await getSettings(db)) } });
  });
  // Мекемелер қандай касса бағдарламасын қолданады (жіберілген өтінімдер бойынша) — POS интеграциясын қайсысынан бастауды шешу үшін
  r.get("/admin/pos-stats", async (c) => {
    const list = await rows<{ pos: string; other: string | null; n: number }>(sql`select coalesce(data->>'pos', 'unknown') as pos, case when data->>'pos' = 'other' then data->>'posOther' end as other, count(*)::int as n
      from app.venue_applications where status <> 'draft' group by 1, 2 order by n desc`);
    const total = list.reduce((a, x) => a + x.n, 0);
    return c.json({ ok: true, total, items: list.map((x) => ({ pos: x.pos, name: x.pos === "unknown" ? "Белгісіз (ескі өтінім)" : x.pos === "other" ? x.other || posName.other : posName[x.pos] ?? x.pos, n: x.n })) });
  });
  // Құжатты ашу: жабық — тек админ токенімен, қысқа қолтаңбалы сілтеме арқылы (Telegram downloadFile header жібере алмайды)
  const docSig = (id: string, exp: number) => hmac(signKey(cfg), `doc:${id}:${exp}`);
  r.get("/admin/docs/:id/link", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ ok: false, error: "not_found" }, 404);
    const exists = await rows<{ id: string }>(sql`select id from app.venue_docs where id = ${id} limit 1`);
    if (!exists.length) return c.json({ ok: false, error: "not_found" }, 404);
    const exp = Math.floor(Date.now() / 1000) + 300;
    return c.json({ ok: true, url: `/files/admin-doc/${id}?e=${exp}&s=${docSig(id, exp)}` });
  });
  r.post("/admin/applications/:id/approve", async (c) => {
    const [a] = await db.select().from(venueApplications).where(eq(venueApplications.id, c.req.param("id"))).limit(1);
    if (!a) return c.json({ ok: false, error: "not_found" }, 404);
    if (a.status !== "review") return c.json({ ok: false, error: "not_in_review" }, 409);
    // Қабылдау шарттары орындалмаса — тек себебі жазылған «бәрібір бекіту» (Патша, 2026-11-28)
    const adm = admission(a.data as AppData, await getSettings(db));
    const ov = z.object({ override: z.literal(true), reason: z.string().trim().min(3).max(200) }).safeParse(await c.req.json().catch(() => null));
    if (!adm.ok && !ov.success) return c.json({ ok: false, error: "admission_failed", failed: adm.checks.filter((x) => !x.ok).map((x) => x.label) }, 409);
    let venueId: string;
    try { venueId = await approve(db, a); }
    catch (e) {
      if (e instanceof Error && (e.message === "applicant_deleted" || e.message === "not_in_review")) return c.json({ ok: false, error: e.message }, 409);
      throw e;
    }
    await log(c, "Өтінім бекітілді", (a.data as AppData).name ?? "—", { applicationId: a.id, venueId, ...(adm.ok ? {} : { override: ov.success ? ov.data.reason : null, failed: adm.checks.filter((x) => !x.ok).map((x) => x.key) }) });
    await notify?.application(a.id);
    return c.json({ ok: true, venueId });
  });
  r.post("/admin/applications/:id/return", async (c) => {
    const b = z.object({ status: z.enum(["need_info", "rejected"]), reason: z.string().trim().min(2).max(60), note: z.string().trim().max(400).default("") }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [a] = await db.select().from(venueApplications).where(eq(venueApplications.id, c.req.param("id"))).limit(1);
    if (!a) return c.json({ ok: false, error: "not_found" }, 404);
    if (a.status !== "review") return c.json({ ok: false, error: "not_in_review" }, 409);
    const note = [b.data.reason, b.data.note].filter(Boolean).join(". ");
    const [up] = await db.update(venueApplications).set({ status: b.data.status, note, decidedAt: new Date() })
      .where(and(eq(venueApplications.id, a.id), eq(venueApplications.status, "review"))).returning({ id: venueApplications.id });
    if (!up) return c.json({ ok: false, error: "not_in_review" }, 409);
    await log(c, b.data.status === "need_info" ? "Өтінім түзетуге жіберілді" : "Өтінім қабылданбады", `${(a.data as AppData).name ?? "—"} · ${b.data.reason}`, { applicationId: a.id });
    await notify?.application(a.id);
    return c.json({ ok: true });
  });

  // ── 04 · Ұсыныстар модерациясы ──────────────────────────────────
  const offerRow = (x: Row) => {
    const units = Number(x.units); const regular = Number(x.regular_unit_price) * units; const price = Number(x.price);
    return { id: x.id, title: head(String(x.title)), units, unitName: x.unit_name, price, regular, discount: regular ? Math.round((1 - price / regular) * 100) : 0, unitPrice: Math.round(price / units),
      status: x.status, venue: x.venue, venueId: x.venue_id, kind: x.kind, sold: Number(x.sold ?? 0), isNew: Number(x.sold ?? 0) === 0, reviewNote: x.review_note, photos: (x.photos as string[] | null)?.length ?? 0, validDays: x.valid_days, createdAt: x.created_at };
  };
  r.get("/admin/offers", async (c) => {
    const tab = c.req.query("tab") ?? "queue"; const q = (c.req.query("q") ?? "").trim(); const like = `%${q}%`; const venueId = c.req.query("venue") ?? "";
    const st = tab === "queue" ? ["review"] : tab === "active" ? ["active"] : ["paused", "ended"];
    const list = await rows<Row>(sql`select o.*, v.name as venue, (select count(*) from app.packs p where p.offer_id = o.id and p.status <> 'pending_payment')::int as sold
      from app.offers o join app.venues v on v.id = o.venue_id where o.status in (${sql.join(st.map((x) => sql`${x}`), sql`, `)}) and (${q} = '' or o.title ilike ${like} or v.name ilike ${like}) and (${venueId} = '' or o.venue_id::text = ${venueId})
      order by ${tab === "queue" ? sql`o.created_at` : sql`sold desc`} limit 200`);
    const [n] = await rows<{ queue: number; active: number; stopped: number }>(sql`select count(*) filter (where status = 'review')::int as queue, count(*) filter (where status = 'active')::int as active, count(*) filter (where status in ('paused','ended'))::int as stopped from app.offers`);
    return c.json({ ok: true, counts: n, offers: list.map(offerRow) });
  });
  r.get("/admin/offers/:id", async (c) => {
    const [x] = await rows<Row>(sql`select o.*, v.name as venue, (select count(*) from app.packs p where p.offer_id = o.id and p.status <> 'pending_payment')::int as sold from app.offers o join app.venues v on v.id = o.venue_id where o.id = ${c.req.param("id")}`);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    const o = offerRow(x);
    const s = await getSettings(db);
    const regUnit = Number(x.regular_unit_price);
    const allSizes = (Array.isArray(x.sizes) && x.sizes.length ? x.sizes : [{ units: Number(x.units), price: Number(x.price) }]) as { units: number; price: number }[];
    const sizeDiscs = allSizes.map((sz) => {
      const reg = regUnit * sz.units;
      return { units: sz.units, price: sz.price, regular: reg, discount: reg > 0 ? Math.round((1 - sz.price / reg) * 100) : 0 };
    });
    const minDisc = Math.min(...sizeDiscs.map((z) => z.discount));
    const maxDisc = Math.max(...sizeDiscs.map((z) => z.discount));
    const rulesObj = (x.rules ?? {}) as { offPeak?: { days?: number[]; from?: string; to?: string; pct?: number } | null; planOnly?: boolean; branches?: string[] | null; saleUntil?: string | null };
    const offPeak = rulesObj.offPeak;
    const offPeakOver = offPeak?.pct
      ? allSizes.some((sz) => offPeakPrice(sz.price, offPeak.pct!) < Math.ceil((sz.units * regUnit * (100 - s.offPeakMaxDiscount)) / 100))
      : false;
    const about = String((x.details as { about?: string } | null)?.about ?? "");
    // Тексеру парағы (Figma «Ұсынысты тексеру» + AUD-031 барлық өлшем мен шектер): ok | check | fail
    const checks = [
      { t: "Жеңілдік 10%-дан кем емес", sub: sizeDiscs.length > 1 ? `${minDisc}%–${maxDisc}% (${sizeDiscs.length} өлшем)` : `${o.discount}%`, s: minDisc >= 10 ? "ok" : "fail" },
      { t: `Жеңілдік шектен аспайды (≤ ${s.maxDiscount}%)`, sub: `Ең үлкені ${maxDisc}%`, s: maxDisc <= s.maxDiscount ? "ok" : "fail" },
      ...(offPeak?.pct ? [{ t: `Бос сағат жеңілдігі (≤ ${s.offPeakMaxDiscount}%)`, sub: `Қосымша −${offPeak.pct}% (${offPeak.from ?? ""}–${offPeak.to ?? ""})`, s: offPeakOver ? "fail" : "ok" }] : []),
      { t: "Бөлек баға шынайы", sub: `Бөлек баға ${regUnit.toLocaleString("ru-RU")} ₸: мәзірмен қолмен тексеріңіз`, s: "check" },
      { t: "Фото бар және сапалы", sub: o.photos ? `${o.photos} фото` : "Фото жоқ", s: o.photos ? "ok" : "fail" },
      { t: "Сипаттама толық", sub: about.length >= 40 ? "Құрамы мен шектеулері жазылған" : "Тым қысқа", s: about.length >= 40 ? "ok" : "check" },
      { t: "Мерзімі ережеге сай", sub: `${o.validDays} күн`, s: Number(o.validDays) >= 7 && Number(o.validDays) <= 365 ? "ok" : "fail" },
    ];
    const venueBranches = await rows<{ id: string; address: string; active: boolean }>(sql`select id, address, active from app.branches where venue_id = ${x.venue_id} order by created_at`);
    // «Клиент көретін көрініс» (Патша, 2026-11-25): клиент каталогындағы пішінмен — қосымша сол карточка мен бетті салады
    const lim = limitsOf(x.rules);
    const client = { slug: x.slug, title: x.title, titleRu: x.title_ru ?? null, titleEn: x.title_en ?? null, kind: x.kind, unitName: x.unit_name, units: Number(x.units), price: Number(x.price), regularUnitPrice: regUnit,
      validDays: Number(x.valid_days), photos: x.photos ?? [], status: "active", details: x.details ?? null, category: x.category ?? null, rules: x.rules ?? null, sizes: x.sizes ?? null,
      limit: lim.monthlyLimit || lim.perUserLimit ? { monthly: lim.monthlyLimit, left: lim.monthlyLimit, perUser: lim.perUserLimit } : null, saleUntil: rulesObj.saleUntil ?? null };
    return c.json({ ok: true, offer: { ...o, about, photosList: x.photos, regularUnitPrice: x.regular_unit_price, kindName: kindName[x.kind as string], sizes: x.sizes, venueBranches, checks, client } });
  });
  r.post("/admin/offers/:id/approve", async (c) => {
    const id = c.req.param("id");
    const [x] = await rows<{ title: string; venue: string; status: string }>(sql`select o.title, v.name as venue, o.status from app.offers o join app.venues v on v.id = o.venue_id where o.id = ${id}`);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    if (x.status !== "review") return c.json({ ok: false, error: "not_in_review" }, 409);
    const up = await rows<{ id: string }>(sql`update app.offers set status = 'active', review_note = null where id = ${id} and status = 'review' returning id`);
    if (!up.length) return c.json({ ok: false, error: "not_in_review" }, 409);
    await log(c, "Ұсыныс бекітілді", `${head(x.title)} · ${x.venue}`, { offerId: id });
    await notify?.offerReviewed(id, "approved");
    return c.json({ ok: true });
  });
  // Түзету сұрау (жобаға қайтады, мекеме баннерде көреді) не мүлде қайтару (ended)
  r.post("/admin/offers/:id/fix", async (c) => {
    const b = z.object({ field: z.enum(["price", "photo", "about", "discount", "other"]), text: z.string().trim().min(3).max(300), reject: z.boolean().optional() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [x] = await rows<{ title: string; venue: string }>(sql`select o.title, v.name as venue from app.offers o join app.venues v on v.id = o.venue_id where o.id = ${c.req.param("id")}`);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    const note = { text: b.data.text, field: b.data.field, at: new Date() };
    await db.execute(sql`update app.offers set status = ${b.data.reject ? "ended" : "draft"}, ended_at = ${b.data.reject ? sql`coalesce(ended_at, now())` : sql`null`}, review_note = ${JSON.stringify(note)}::jsonb where id = ${c.req.param("id")}`);
    await log(c, b.data.reject ? "Ұсыныс қайтарылды" : "Ұсынысқа түзету сұралды", `${head(x.title)} · ${x.venue} · ${b.data.text.slice(0, 60)}`, { offerId: c.req.param("id") });
    await notify?.offerReviewed(c.req.param("id"), b.data.reject ? "stopped" : "fix", b.data.text);
    return c.json({ ok: true });
  });
  r.post("/admin/offers/:id/stop", async (c) => {
    const b = z.object({ reason: z.string().trim().min(3).max(200), pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const [x] = await rows<{ title: string; venue: string }>(sql`select o.title, v.name as venue from app.offers o join app.venues v on v.id = o.venue_id where o.id = ${c.req.param("id")}`);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    await db.execute(sql`update app.offers set status = 'paused', rules = coalesce(rules, '{}'::jsonb) - 'pausedByVenue' || '{"pausedByAdmin": true}'::jsonb, review_note = ${JSON.stringify({ text: b.data.reason, field: "stopped", at: new Date() })}::jsonb where id = ${c.req.param("id")}`);
    await log(c, "Ұсыныс тоқтатылды", `${head(x.title)} · ${x.venue}`, { offerId: c.req.param("id"), reason: b.data.reason });
    await notify?.offerReviewed(c.req.param("id"), "stopped", b.data.reason);
    return c.json({ ok: true });
  });
  r.post("/admin/offers/:id/resume", async (c) => {
    const b = z.object({ pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const id = c.req.param("id");
    const [x] = await rows<{ title: string; venue: string; status: string }>(sql`select o.title, v.name as venue, o.status from app.offers o join app.venues v on v.id = o.venue_id where o.id = ${id}`);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    if (x.status !== "paused") return c.json({ ok: false, error: "not_paused" }, 409);
    const up = await rows<{ id: string }>(sql`update app.offers set status = 'active', rules = coalesce(rules, '{}'::jsonb) - 'pausedByAdmin' - 'pausedByVenue', review_note = null where id = ${id} and status = 'paused' returning id`);
    if (!up.length) return c.json({ ok: false, error: "not_paused" }, 409);
    await log(c, "Ұсыныс қайта қосылды", `${head(x.title)} · ${x.venue}`, { offerId: id });
    await notify?.offerReviewed(id, "approved");
    return c.json({ ok: true });
  });

  // ── 06 · Пакеттер және қолданулар ───────────────────────────────
  const packRef = sql`(select 'MD-' || rc.no from app.receipts rc where rc.pack_id = p.id and rc.kind in ('purchase','gift') order by rc.created_at limit 1)`;
  r.get("/admin/packs", async (c) => {
    const tab = c.req.query("tab") ?? "active"; const q = (c.req.query("q") ?? "").trim().replace(/^(JZ|MD)-?/i, ""); const like = `%${q}%`;
    const s = await getSettings(db);
    const cond = tab === "expiring" ? sql`p.status = 'active' and p.units_left > 0 and p.valid_until between now() and now() + interval '7 days'`
      : tab === "grace" ? sql`p.units_left > 0 and p.valid_until < now() and p.valid_until > now() - make_interval(days => ${s.graceDays})`
      : tab === "ended" ? sql`(p.status in ('used','expired','refunded') or p.units_left = 0 or p.valid_until < now() - make_interval(days => ${s.graceDays}))`
      : sql`p.status = 'active' and p.units_left > 0 and p.valid_until > now()`;
    const digits = q.replace(/\D/g, "");
    const search = q ? sql`and (u.first_name ilike ${like} or u.last_name ilike ${like} or u.username ilike ${like}${digits.length >= 4 ? sql` or regexp_replace(coalesce(u.phone, ''), '\\D', '', 'g') like ${"%" + digits + "%"}` : sql``} or p.id::text like ${q + "%"} or exists (select 1 from app.receipts rc where rc.pack_id = p.id and rc.no::text = ${q}) or exists (select 1 from app.orders od where od.pack_id = p.id and od.code = ${q}))` : sql``;
    const list = await rows<Row>(sql`select p.id, p.units_left::int as left, p.units_total::int as total, p.valid_until, p.status, o.title, o.kind, u.first_name, u.last_name, v.name as venue, ${packRef} as ref
      from app.packs p join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id join app.users u on u.id = p.user_id
      where p.status <> 'pending_payment' and ${q ? sql`true` : cond} ${search} order by p.created_at desc limit 60`);
    const [n] = await rows<Row>(sql`select count(*) filter (where status = 'active' and units_left > 0 and valid_until > now())::int as active,
        count(*) filter (where status = 'active' and units_left > 0 and valid_until between now() and now() + interval '7 days')::int as expiring,
        count(*) filter (where units_left > 0 and valid_until < now() and valid_until > now() - make_interval(days => ${s.graceDays}))::int as grace from app.packs where status <> 'pending_payment'`);
    return c.json({ ok: true, counts: n, packs: list.map((x) => ({ id: x.id, ref: x.ref ?? "—", title: head(String(x.title)), kind: x.kind, left: x.left, total: x.total, validUntil: x.valid_until, status: x.status, customer: short(String(x.first_name), x.last_name as string | null), venue: x.venue,
      daysLeft: Math.ceil((new Date(x.valid_until as string).getTime() - Date.now()) / 86400_000) })) });
  });
  r.get("/admin/packs/:id", async (c) => {
    const id = c.req.param("id");
    const [p] = await rows<Row>(sql`select p.*, o.title, coalesce(p.offer_snapshot->>'unitName', o.unit_name) as unit_name, v.name as venue, v.id as venue_id, coalesce(v.fee_pct, v.auto_fee_pct, ${cfg.MEDEO_FEE_PCT})::int as fee_pct, u.id as user_id, (u.pin_hash is not null) as has_pin, u.first_name, u.last_name, ${packRef} as ref
      from app.packs p join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id join app.users u on u.id = p.user_id where p.id = ${id}`);
    if (!p) return c.json({ ok: false, error: "not_found" }, 404);
    const unitPrice = Math.round(Number(p.value_total ?? p.price_paid) / Number(p.units_total));
    const ev = await rows<Row>(sql`select e.type, e.units_delta, e.meta, e.created_at,
        coalesce(b.address, ob.address) as address, coalesce(cu.first_name, ocu.first_name) as cashier,
        r.cancelled_at, r.amount as r_amount, r.fee_pct as r_fee_pct,
        od.amount as o_amount, od.fee_pct as o_fee_pct, od.status as o_status
      from app.pack_events e
      left join app.redemptions r on r.id = (e.meta->>'redemptionId')::uuid
      left join app.branches b on b.id = r.branch_id
      left join app.users cu on cu.id = r.cashier_id
      left join app.orders od on od.id = (e.meta->>'orderId')::uuid
      left join app.branches ob on ob.id = od.branch_id
      left join app.users ocu on ocu.id = od.done_by
      where e.pack_id = ${id} order by e.created_at desc`);
    const pay = await rows<{ method: string; amount: number }>(sql`select method, amount from app.payments where pack_id = ${id} order by created_at limit 1`);
    const fee = Number(p.fee_pct);
    return c.json({ ok: true, pack: { id: p.id, ref: p.ref ?? "—", title: head(String(p.title)), unitName: p.unit_name, units: p.units_total, left: p.units_left, total: p.units_total, validUntil: p.valid_until, status: p.status,
      userId: p.user_id, hasPin: Boolean(p.has_pin), customer: short(String(p.first_name), p.last_name as string | null), venue: p.venue, venueId: p.venue_id, unitPrice, pricePaid: p.price_paid, createdAt: p.created_at, method: pay[0]?.method ?? null,
      timeline: ev.map((e) => {
        const units = Math.abs(Number(e.units_delta)); const m = (e.meta ?? {}) as Record<string, unknown>;
        const isUse = e.type === "use";
        const isPayableOrder = (e.type === "order" || e.type === "plan") && (e.o_status === "done" || e.o_status === "missed");
        const amt = isUse ? Number(e.r_amount ?? unitPrice * units) : isPayableOrder ? Number(e.o_amount ?? unitPrice * units) : null;
        const useFee = isUse ? Number(e.r_fee_pct ?? fee) : isPayableOrder ? Number(e.o_fee_pct ?? fee) : fee;
        const venueAmt = amt !== null ? Math.round((amt * (100 - useFee)) / 100) : null;
        return { type: e.type, at: e.created_at, units, redemptionId: m.redemptionId ?? null, cancelled: Boolean(e.cancelled_at), address: e.address ?? null, cashier: e.cashier ?? null,
          venueAmount: venueAmt, fee: amt !== null && venueAmt !== null ? amt - venueAmt : null, feePct: amt !== null ? useFee : null, days: m.days ?? null };
      }) } });
  });
  // Клиент PIN-кодын тастау (PIN-мен, журналға жазылады, клиентке хабар барады)
  r.post("/admin/users/:id/reset-pin", async (c) => {
    const b = z.object({ reason: z.string().trim().min(3).max(200), pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const id = c.req.param("id");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return c.json({ ok: false, error: "bad_request" }, 400);
    const [u] = await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, pinHash: users.pinHash }).from(users).where(eq(users.id, id)).limit(1);
    if (!u) return c.json({ ok: false, error: "not_found" }, 404);
    if (!u.pinHash) return c.json({ ok: false, error: "no_pin" }, 409);
    await db.update(users).set({ pinHash: null, bioHash: null, pinFailed: 0, pinLockedUntil: null }).where(eq(users.id, u.id));
    await db.update(authSessions).set({ bioHash: null }).where(eq(authSessions.userId, u.id));
    await log(c, "Клиент PIN-коды тасталды", `${short(u.firstName, u.lastName)} · ${b.data.reason}`, { userId: u.id, reason: b.data.reason });
    await notify?.pinReset?.(u.id);
    return c.json({ ok: true });
  });
  r.post("/admin/packs/:id/extend", async (c) => {
    const b = z.object({ days: z.union([z.literal(3), z.literal(7), z.literal(14), z.literal(30)]), reason: z.string().trim().max(200).default(""), pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const id = c.req.param("id");
    const out = await db.transaction(async (tx) => {
      const p = (await tx.execute(sql`select p.id, p.status, p.valid_until, p.units_left, p.renewed_to, ${packRef} as ref from app.packs p where p.id = ${id} for update`)).rows[0] as { id: string; status: string; valid_until: Date; units_left: number; renewed_to: string | null; ref: string | null } | undefined;
      if (!p) return { status: 404 as const, error: "not_found" };
      if (!["active", "expired"].includes(p.status) || p.renewed_to != null) return { status: 409 as const, error: "pack_not_extendable" };
      if (Number(p.units_left) <= 0) return { status: 409 as const, error: "no_units" };
      // Мерзімі өтіп кеткен болса — бүгіннен бастап санаймыз
      await tx.execute(sql`update app.packs set valid_until = greatest(valid_until, now()) + make_interval(days => ${b.data.days}), status = case when status = 'expired' and units_left > 0 then 'active' else status end where id = ${id}`);
      await tx.execute(sql`insert into app.pack_events (pack_id, type, units_delta, meta) values (${id}, 'extend', 0, ${JSON.stringify({ days: b.data.days, by: c.get("user").id, via: "admin", reason: b.data.reason })}::jsonb)`);
      return { status: 200 as const, ref: p.ref };
    });
    if (out.status !== 200) return c.json({ ok: false, error: out.error }, out.status);
    await log(c, "Мерзім ұзартылды", `${out.ref ?? id.slice(0, 8)} · +${b.data.days} күн`, { packId: id, reason: b.data.reason });
    void notify?.adminPackChanged(id, "extend", { days: b.data.days });
    void onPackChanged(id);
    return c.json({ ok: true });
  });
  // Бонус беру (2026-11-18): өтемақы не сынақ — пакет иесіне Medeo бонусы (kind manual). Ақша әрекеті — PIN-мен, журналға жазылады
  r.post("/admin/packs/:id/bonus", async (c) => {
    if (!(await featureOn(db, "bonus"))) return c.json(FEATURE_OFF, 409);
    const b = z.object({ amount: z.number().int().min(100).max(50_000), reason: z.string().trim().min(3).max(200), pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const id = c.req.param("id");
    const [p] = await rows<{ user_id: string; ref: string | null }>(sql`select p.user_id, ${packRef} as ref from app.packs p where p.id = ${id}`);
    if (!p) return c.json({ ok: false, error: "not_found" }, 404);
    const months = (await getSettings(db)).bonusMonths;
    const [x] = await rows<{ id: string }>(sql`insert into app.bonuses (user_id, kind, amount, "left", units, expires_at) values (${p.user_id}, 'manual', ${b.data.amount}, ${b.data.amount}, 0, now() + make_interval(months => ${months})) returning id`);
    await log(c, "Бонус берілді", `${p.ref ?? id.slice(0, 8)} · ${b.data.amount} ₸`, { packId: id, bonusId: x.id, amount: b.data.amount, reason: b.data.reason });
    void notify?.adminPackChanged(id, "bonus", { amount: b.data.amount });
    return c.json({ ok: true, bonusId: x.id });
  });
  // Қолдануды қайтару (Figma «Қолдануды қайтару»): соңғы (не көрсетілген) қолдану жойылып, бірлік пакетке оралады
  r.post("/admin/packs/:id/refund-use", async (c) => {
    const b = z.object({ redemptionId: z.string().uuid().optional(), reason: z.string().trim().min(3).max(200), pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const id = c.req.param("id"); const by = c.get("user").id;
    const out = await db.transaction(async (tx) => {
      const pk = (await tx.execute(sql`select id, status, valid_until, renewed_to from app.packs where id = ${id} for update`)).rows[0] as { id: string; status: string; valid_until: Date; renewed_to: string | null } | undefined;
      if (!pk) return { status: 404 as const, error: "not_found" };
      if (["refunded", "refunding", "pending_payment", "gifted"].includes(pk.status) || pk.renewed_to != null) return { status: 409 as const, error: "pack_closed" };
      const rd = (await tx.execute(sql`select id, units from app.redemptions where pack_id = ${id} and cancelled_at is null ${b.data.redemptionId ? sql`and id = ${b.data.redemptionId}` : sql``} order by created_at desc limit 1 for update`)).rows[0] as { id: string; units: number } | undefined;
      if (!rd) return { status: 409 as const, error: "no_use" };
      await tx.execute(sql`update app.redemptions set cancelled_at = now(), cancelled_by = ${by} where id = ${rd.id}`);
      await tx.execute(sql`update app.packs set
          units_left = least(units_total, units_left + ${rd.units}),
          status = case when status in ('used','expired') or valid_until <= now() then 'active' else status end,
          valid_until = case when status = 'expired' or valid_until <= now() then greatest(valid_until, now()) + interval '7 days' else valid_until end
        where id = ${id}`);
      await tx.execute(sql`insert into app.pack_events (pack_id, type, units_delta, meta) values (${id}, 'use_cancelled', ${rd.units}, ${JSON.stringify({ redemptionId: rd.id, by, via: "admin", reason: b.data.reason })}::jsonb)`);
      await tx.execute(sql`update app.receipts set public = jsonb_set(public, '{status}', '"Бас тартылды"'::jsonb), internal = jsonb_set(jsonb_set(internal, '{status,current}', '"cancelled"'), '{status,history}', (internal->'status'->'history') || jsonb_build_object('status','cancelled','at', now(), 'by', ${by}::text, 'via', 'admin')) where internal->>'redemptionId' = ${rd.id}`);
      await pruneUnusedPackRating(tx, id);
      return { status: 200 as const, rd };
    });
    if (out.status !== 200) return c.json({ ok: false, error: out.error }, out.status);
    const [p] = await rows<{ ref: string | null }>(sql`select ${packRef} as ref from app.packs p where p.id = ${id}`);
    await log(c, "Қолдану қайтарылды", `${p?.ref ?? id.slice(0, 8)} · ${out.rd.units} бірлік`, { packId: id, redemptionId: out.rd.id, reason: b.data.reason });
    void notify?.adminPackChanged(id, "refund_use", { units: out.rd.units });
    void onPackChanged(id);
    return c.json({ ok: true, returned: out.rd.units });
  });

  // ── 07 · Ақша (шолу) ────────────────────────────────────────────
  r.get("/admin/money", async (c) => {
    const p = periodOf(c.req.query("period") ?? "30");
    const [now, prev] = await Promise.all([salesIn(p.from, p.to), salesIn(p.prevFrom, p.prevTo)]);
    const [m] = await rows<{ venue: number; uses: number; balance: number; payments: number; refunds: number; expired: number; burned: number }>(sql`select
      (coalesce((select sum(round(r.amount * (100 - r.fee_pct) / 100.0)) from app.redemptions r where r.cancelled_at is null and r.created_at >= ${p.from}), 0)
        + coalesce((select sum(round(o.amount * (100 - o.fee_pct) / 100.0)) from app.orders o where o.status in ${PAYABLE} and coalesce(o.done_at, o.scheduled_at, o.created_at) >= ${p.from}), 0))::int as venue,
      ((select count(*) from app.redemptions where cancelled_at is null and created_at >= ${p.from})
        + (select count(*) from app.orders where status in ${PAYABLE} and coalesce(done_at, scheduled_at, created_at) >= ${p.from}))::int as uses,
      coalesce((select sum(${leftValueSql("packs")}) from app.packs where status = 'active' and units_left > 0 and valid_until > now()), 0)::int as balance,
      (select count(*) from app.payments where status = 'paid' and created_at >= ${p.from})::int as payments,
      (select count(*) from app.pack_events where type in ('complaint_refund','use_cancelled') and created_at >= ${p.from})::int as refunds,
      coalesce((select sum(${leftValueSql("packs")}) from app.packs where units_left > 0 and valid_until < now() and valid_until > now() - interval '60 days'), 0)::int as expired,
      coalesce((select sum((meta->>'value')::int) from app.pack_events where type = 'burn' and created_at > now() - interval '60 days'), 0)::int as burned`);
    return c.json({ ok: true, money: { sales: now.sales, salesGrowth: growth(now.sales, prev.sales), fee: now.fee, feeGrowth: growth(now.fee, prev.fee), venue: m.venue, uses: m.uses, balance: m.balance, payments: m.payments, refunds: m.refunds, expired: m.expired, burned: m.burned, testMode: cfg.PAYMENTS_MODE === "test" } });
  });

  // Төлемдер (Figma «Төлемдер»): барлығы / сәтті / күтуде / сәтсіз
  r.get("/admin/payments", async (c) => {
    const tab = c.req.query("tab") ?? "all";
    const st = tab === "paid" ? sql`and p.status = 'paid'` : tab === "pending" ? sql`and p.status in ('created','pending')` : tab === "failed" ? sql`and p.status = 'failed'` : sql``;
    const list = await rows<Row>(sql`select p.id, p.amount, p.status, p.method, p.created_at, u.first_name, u.last_name, o.title from app.payments p join app.users u on u.id = p.user_id
      left join app.packs pk on pk.id = p.pack_id left join app.offers o on o.id = pk.offer_id where true ${st} order by p.created_at desc limit 200`);
    const [n] = await rows<{ failed: number }>(sql`select count(*)::int as failed from app.payments where status = 'failed'`);
    return c.json({ ok: true, counts: n, payments: list.map((x) => ({ id: x.id, amount: x.amount, status: x.status, method: x.method, at: x.created_at, customer: short(String(x.first_name), x.last_name as string | null), title: x.title ? head(String(x.title)) : "—" })) });
  });
  // Есеп айырысу (Figma «Мекемелермен есеп»): айлар бойынша — ақша әр қолданған сайын мекемеге өтеді
  const settlementsRange = (from: Date, to: Date) =>
    // Мекемеге төленетін қызмет: кассадағы қолдану (бас тартылмаған) + тапсырыс/жоспар (орындалған не клиент келмеген — бірлік жұмсалды)
    rows<{ id: string; name: string; status: string; fee: number; uses: number; amount: number; gross: number }>(sql`
      with u as (
        select b.venue_id, r.units, r.amount, r.fee_pct from app.redemptions r join app.branches b on b.id = r.branch_id where r.cancelled_at is null and r.created_at >= ${from} and r.created_at < ${to}
        union all
        select b.venue_id, 1, o.amount, o.fee_pct from app.orders o join app.branches b on b.id = o.branch_id where o.status in ${PAYABLE} and coalesce(o.done_at, o.scheduled_at, o.created_at) >= ${from} and coalesce(o.done_at, o.scheduled_at, o.created_at) < ${to})
      select v.id, v.name, v.status, coalesce(v.fee_pct, v.auto_fee_pct, ${cfg.MEDEO_FEE_PCT})::int as fee,
        coalesce(sum(u.units), 0)::int as uses, coalesce(sum(u.amount), 0)::int as gross,
        coalesce(sum(round(u.amount * (100 - u.fee_pct) / 100.0)), 0)::int as amount
      from app.venues v left join u on u.venue_id = v.id
      where v.status in ('active','paused','closed') group by v.id order by amount desc, v.name`);
  const settlements = (month: string) => {
    const [y, mo] = month.split("-").map(Number);
    const ny = mo === 12 ? y + 1 : y, nm = mo === 12 ? 1 : mo + 1;
    const from = new Date(`${month}-01T00:00:00+05:00`);
    const to = new Date(`${ny}-${String(nm).padStart(2, "0")}-01T00:00:00+05:00`);
    return settlementsRange(from, to);
  };
  r.get("/admin/settlements", async (c) => {
    const month = /^\d{4}-\d{2}$/.test(c.req.query("month") ?? "") ? c.req.query("month")! : new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" }).slice(0, 7);
    return c.json({ ok: true, month, venues: await settlements(month) });
  });
  // Қайтарулар (Figma «Қайтарулар»): бірлік пакетке оралады, сомасы мекемеден ұсталады; ақшалай қайтару өшірулі
  const refunds = (from: Date) => rows<Row>(sql`select e.id, e.type, e.units_delta::int as units, e.created_at, e.meta, u.first_name, u.last_name, o.title, v.name as venue, round(p.value_total::numeric / p.units_total)::int as unit_price
      from app.pack_events e join app.packs p on p.id = e.pack_id join app.users u on u.id = p.user_id join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id
      where e.type in ('complaint_refund','use_cancelled') and e.created_at >= ${from} order by e.created_at desc limit 200`);
  const refundDto = (x: Row) => { const m = (x.meta ?? {}) as Record<string, unknown>; return { id: x.id, units: x.units, at: x.created_at, customer: short(String(x.first_name), x.last_name as string | null), title: head(String(x.title)), venue: x.venue,
    amount: Number(x.unit_price) * Number(x.units), why: x.type === "complaint_refund" ? (m.platform ? "шағым · платформа есебінен" : "шағым") : m.via === "admin" ? "Басқару қайтарды" : "кассир қатесі", platform: Boolean(m.platform) }; };
  r.get("/admin/refunds", async (c) => c.json({ ok: true, refunds: (await refunds(new Date(Date.now() - 90 * 86400_000))).map(refundDto) }));
  // Экспорт (Figma «Экспорт»): CSV (Excel ашады), UTF-8 BOM, формула-инъекциядан қорғалған (#19)
  r.get("/admin/export", async (c) => {
    const pq = c.req.query("period") ?? "30";
    const p = periodOf(pq);
    const parts = new Set((c.req.query("parts") ?? "payments,settlements").split(","));
    const esc = (v: unknown) => {
      let t = v === null || v === undefined ? "" : String(v);
      if (typeof v === "string" && /^[=+\-@\t\r]/.test(t)) t = "'" + t;
      return /[",;\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const lines: string[] = [];
    const add = (r2: unknown[]) => lines.push(r2.map(esc).join(";"));
    if (parts.has("payments")) {
      add(["Төлемдер"]); add(["Күні", "Клиент", "Ұсыныс", "Тәсіл", "Сома", "Күйі"]);
      for (const x of await rows<Row>(sql`select p.created_at, p.amount, p.status, p.method, u.first_name, u.last_name, o.title from app.payments p join app.users u on u.id = p.user_id left join app.packs pk on pk.id = p.pack_id left join app.offers o on o.id = pk.offer_id where p.created_at >= ${p.from} order by p.created_at`))
        add([new Date(x.created_at as string).toLocaleString("ru-RU", { timeZone: "Asia/Almaty" }), short(String(x.first_name), x.last_name as string | null), x.title ? head(String(x.title)) : "", x.method, x.amount, x.status]);
      add([]);
    }
    if (parts.has("settlements")) {
      const monthQ = c.req.query("month") ?? "";
      const hasMonth = /^\d{4}-\d{2}$/.test(monthQ);
      const periodLabel = pq === "today" ? "бүгін" : pq === "7" ? "7 күн" : pq === "30" ? "30 күн" : pq === "all" ? "барлығы" : pq;
      add([`Мекемелермен есеп · ${hasMonth ? monthQ : periodLabel}`]); add(["Мекеме", "Қолдану", "Жалпы сома", "Комиссия, %", "Мекемеге"]);
      const rowsData = hasMonth ? await settlements(monthQ) : await settlementsRange(p.from, p.to);
      for (const x of rowsData) add([x.name, x.uses, x.gross, x.fee, x.amount]);
      add([]);
    }
    if (parts.has("refunds")) {
      add(["Қайтарулар"]); add(["Күні", "Клиент", "Ұсыныс", "Мекеме", "Бірлік", "Сома", "Себебі"]);
      for (const x of (await refunds(p.from)).map(refundDto)) add([new Date(x.at as string).toLocaleString("ru-RU", { timeZone: "Asia/Almaty" }), x.customer, x.title, x.venue, x.units, x.amount, x.why]);
    }
    await log(c, "Экспорт жүктелді", `${[...parts].join(", ")} · ${pq}`);
    return c.body("\uFEFF" + lines.join("\r\n"), 200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="medeo-export.csv"`, "Cache-Control": "no-store" });
  });

  // ── 08 · Шағымдар ──────────────────────────────────────────────
  // new — мекеме әлі жауап бермеген; review — мекеме қайтармаған (Medeo қайта қарай алады); done — шешілген
  r.get("/admin/complaints", async (c) => {
    const tab = c.req.query("tab") ?? "new"; const venueId = c.req.query("venue") ?? "";
    const s = await getSettings(db);
    const adminDecided = sql`exists (select 1 from app.admins a where a.user_id = c.decided_by)`;
    const cond = tab === "new" ? sql`c.status = 'new'` : tab === "review" ? sql`c.status = 'rejected' and not ${adminDecided} and c.decided_at > now() - interval '14 days'` : sql`(c.status = 'refunded' or (c.status = 'rejected' and (${adminDecided} or c.decided_at <= now() - interval '14 days')))`;
    const list = await rows<Row>(sql`select c.id, c.status, c.reason, c.created_at, c.decided_at, u.first_name, u.last_name, o.title, v.name as venue,
        (select count(*) from app.complaints c2 where c2.created_at <= c.created_at)::int as no
      from app.complaints c join app.users u on u.id = c.user_id join app.packs p on p.id = c.pack_id join app.offers o on o.id = p.offer_id join app.venues v on v.id = c.venue_id
      where ${cond} and (${venueId} = '' or c.venue_id::text = ${venueId}) order by c.created_at ${tab === "done" ? sql`desc` : sql`asc`} limit 100`);
    const [n] = await rows<{ fresh: number; review: number; avg_min: number | null }>(sql`select count(*) filter (where c.status = 'new')::int as fresh,
        count(*) filter (where c.status = 'rejected' and not ${adminDecided} and c.decided_at > now() - interval '14 days')::int as review,
        (avg(extract(epoch from (c.decided_at - c.created_at)) / 60) filter (where c.decided_at is not null))::int as avg_min from app.complaints c`);
    // AUD-035: redemptions (cancelled_at is null) + orders (done/missed) екеуі де саналады
    const [rep] = await rows<{ n: number }>(sql`select count(*)::int as n from (select c.venue_id from app.complaints c where c.created_at > now() - interval '30 days' group by c.venue_id
        having count(*) * 100.0 / greatest(1,
          (select count(*) from app.redemptions r join app.branches b on b.id = r.branch_id where b.venue_id = c.venue_id and r.cancelled_at is null and r.created_at > now() - interval '30 days')
          + (select count(*) from app.orders od join app.branches b on b.id = od.branch_id where b.venue_id = c.venue_id and od.status in ('done','missed') and coalesce(od.done_at, od.scheduled_at, od.created_at) > now() - interval '30 days')
        ) > 5) t`);
    return c.json({ ok: true, complaintHours: s.complaintHours, counts: { new: n.fresh, review: n.review, avgMin: n.avg_min, repeat: rep.n }, complaints: list.map((x) => {
      const due = new Date(new Date(x.created_at as string).getTime() + s.complaintHours * 3600_000);
      return { id: x.id, no: x.no, status: x.status, reason: x.reason, at: x.created_at, customer: short(String(x.first_name), x.last_name as string | null), offer: head(String(x.title)), venue: x.venue, hoursLeft: Math.round((due.getTime() - Date.now()) / 3600_000) };
    }) });
  });
  // Сурет тексеру кезегі (Патша, 2026-12-06): Gemini күмәнданған суреттер. Сурет бұған дейін де қолданылады; «Алып тастау» ұсыныстардан да шығарады.
  r.get("/admin/photo-reviews", async (c) => {
    const tab = c.req.query("tab") === "done" ? "done" : "pending";
    const list = await rows<Row>(sql`select p.id, p.url, p.codes, p.status, p.created_at, p.decided_at, v.id as venue_id, v.name as venue, v.kind,
        (select o.title from app.offers o where o.venue_id = p.venue_id and p.url = any(o.photos) limit 1) as offer
      from app.photo_reviews p left join app.venues v on v.id = p.venue_id
      where ${tab === "pending" ? sql`p.status = 'pending'` : sql`p.status <> 'pending'`} order by p.created_at ${tab === "pending" ? sql`asc` : sql`desc`} limit 100`);
    const [n] = await rows<{ pending: number }>(sql`select count(*)::int as pending from app.photo_reviews where status = 'pending'`);
    return c.json({ ok: true, counts: { pending: n.pending }, photos: list.map((x) => ({
      id: x.id, url: x.url, status: x.status, at: x.created_at, decidedAt: x.decided_at, venueId: x.venue_id, venue: x.venue, kind: x.kind, offer: x.offer ? head(String(x.offer)) : null,
      reasons: (x.codes as string[]).map((code) => ({ code, ...photoMessage(code as PhotoCode) })),
    })) });
  });
  r.post("/admin/photo-reviews/:id/decide", async (c) => {
    const b = z.object({ action: z.enum(["approve", "remove"]) }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const id = c.req.param("id");
    const stopReason = "Соңғы сурет модерацияда алынып тасталды. Жаңа сурет жүктеп, қайта жіберіңіз";
    const done = await db.transaction(async (tx) => {
      const x = (await tx.execute(sql`select id, url, venue_id, status from app.photo_reviews where id = ${id} for update`)).rows[0] as { id: string; url: string; venue_id: string | null; status: string } | undefined;
      if (!x) return { status: "not_found" as const, pausedIds: [] as string[] };
      if (x.status !== "pending") return { status: "already_decided" as const, pausedIds: [] as string[] };
      const pausedIds: string[] = [];
      if (b.data.action === "remove" && x.venue_id) {
        const updated = (await tx.execute(sql`update app.offers set photos = array_remove(photos, ${x.url}) where venue_id = ${x.venue_id} and ${x.url} = any(photos) returning id, status, coalesce(cardinality(photos), 0)::int as left`)).rows as { id: string; status: string; left: number }[];
        // AUD-037: суретсіз қалған белсенді ұсыныс каталогта бос қалмасын — paused күйіне түсіреміз
        for (const u of updated) {
          if (u.status === "active" && u.left === 0) {
            await tx.execute(sql`update app.offers set status = 'paused', rules = coalesce(rules, '{}'::jsonb) - 'pausedByVenue' || '{"pausedByAdmin": true}'::jsonb, review_note = ${JSON.stringify({ text: stopReason, field: "photo", at: new Date() })}::jsonb where id = ${u.id}`);
            pausedIds.push(u.id);
          }
        }
      }
      await tx.execute(sql`update app.photo_reviews set status = ${b.data.action === "approve" ? "approved" : "removed"}, decided_at = now() where id = ${id}`);
      return { status: "ok" as const, pausedIds };
    });
    if (done.status === "not_found") return c.json({ ok: false, error: "not_found" }, 404);
    if (done.status === "already_decided") return c.json({ ok: false, error: "already_decided" }, 409);
    for (const oid of done.pausedIds) await notify?.offerReviewed(oid, "stopped", stopReason);
    await log(c, b.data.action === "approve" ? "Сурет мақұлданды" : "Сурет алынып тасталды", `№${id.slice(0, 6)}`, ...(done.pausedIds.length ? [{ pausedOffers: done.pausedIds }] : []));
    return c.json({ ok: true, pausedOffers: done.pausedIds.length });
  });
  r.get("/admin/complaints/:id", async (c) => {
    const [x] = await rows<Row>(sql`select c.*, u.first_name, u.last_name, o.title, v.name as venue,
        coalesce(r.created_at, od.done_at, od.scheduled_at, od.created_at) as used_at,
        coalesce(r.units, case when od.id is not null then 1 else null end) as used_units,
        cu.first_name as cashier, cu.last_name as cashier_last,
        (select count(*) from app.packs p2 where p2.user_id = c.user_id and p2.status <> 'pending_payment')::int as client_packs,
        (select count(*) from app.complaints c3 where c3.user_id = c.user_id)::int as client_complaints,
        (select count(*) from app.complaints c2 where c2.created_at <= c.created_at)::int as no,
        exists (select 1 from app.admins a where a.user_id = c.decided_by) as by_admin,
        coalesce(r.amount / greatest(r.units, 1), od.amount, round(p.value_total::numeric / p.units_total))::int as unit_price
      from app.complaints c join app.users u on u.id = c.user_id join app.packs p on p.id = c.pack_id join app.offers o on o.id = p.offer_id join app.venues v on v.id = c.venue_id
      left join app.redemptions r on r.id = c.redemption_id left join app.orders od on od.id = c.order_id left join app.users cu on cu.id = r.cashier_id where c.id = ${c.req.param("id")}`);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    return c.json({ ok: true, complaint: { id: x.id, no: x.no, status: x.status, reason: x.reason, text: x.text, reply: x.reply, byAdmin: x.by_admin, at: x.created_at, decidedAt: x.decided_at,
      customer: short(String(x.first_name), x.last_name as string | null), userId: x.user_id, clientPacks: x.client_packs, firstComplaint: Number(x.client_complaints) <= 1, packId: x.pack_id,
      offer: head(String(x.title)), venue: x.venue, venueId: x.venue_id, usedAt: x.used_at, units: x.used_units ?? 1, cashier: x.cashier ? short(String(x.cashier), x.cashier_last as string | null) : null,
      amount: Number(x.unit_price) * Number(x.used_units ?? 1) } });
  });
  // Шешім (Figma «Шешім»): client — бірлік оралады (мекеме есебінен), venue — жабылады, partial — бірлік оралады, шығынды платформа көтереді
  r.post("/admin/complaints/:id/decide", async (c) => {
    const b = z.object({ side: z.enum(["client", "venue", "partial"]), reply: z.string().trim().min(3).max(400) }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const id = c.req.param("id"); const by = c.get("user").id;
    let returned = 0;
    let packId: string | undefined;
    if (b.data.side === "partial") {
      const out = await db.transaction(async (tx) => {
        const x = (await tx.execute(sql`select id, status, pack_id from app.complaints where id = ${id} for update`)).rows[0] as { id: string; status: string; pack_id: string } | undefined;
        if (!x || !["new", "rejected"].includes(x.status)) return { ok: false as const, error: "already_decided" };
        const pk = (await tx.execute(sql`select id, status, units_left, units_total, valid_until, renewed_to from app.packs where id = ${x.pack_id} for update`)).rows[0] as { id: string; status: string; units_left: number; units_total: number; valid_until: Date; renewed_to: string | null } | undefined;
        if (!pk) return { ok: false as const, error: "pack_closed" };
        if (pk.status === "refunding") return { ok: false as const, error: "pack_refunding" };
        if (["refunded", "pending_payment", "gifted"].includes(pk.status) || pk.renewed_to != null) return { ok: false as const, error: "pack_closed" };
        if (pk.units_left >= pk.units_total) return { ok: false as const, error: "pack_full" };
        await tx.execute(sql`update app.packs set
            units_left = least(units_total, units_left + 1),
            status = case when status in ('used','expired') or valid_until <= now() then 'active' else status end,
            valid_until = case when status = 'expired' or valid_until <= now() then greatest(valid_until, now()) + interval '7 days' else valid_until end
          where id = ${x.pack_id}`);
        await tx.execute(sql`insert into app.pack_events (pack_id, type, units_delta, meta) values (${x.pack_id}, 'complaint_refund', 1, ${JSON.stringify({ complaintId: id, by, via: "admin", platform: true })}::jsonb)`);
        await tx.execute(sql`update app.complaints set status = 'refunded', reply = ${b.data.reply}, decided_by = ${by}, decided_at = now() where id = ${id}`);
        return { ok: true as const, packId: x.pack_id };
      });
      if (!out.ok) return c.json({ ok: false, error: out.error }, 409);
      returned = 1;
      packId = out.packId;
    } else {
      const out = await decideComplaint(db, id, b.data.side === "client" ? "refund" : "reject", b.data.reply, by, undefined, true);
      if (out.status !== 200) return c.json({ ok: false, error: out.error }, out.status);
      returned = out.returned;
      packId = out.packId;
    }
    await log(c, "Шағым шешілді", `№${id.slice(0, 6)} · ${{ client: "клиент пайдасына", venue: "мекеме пайдасына", partial: "жартылай" }[b.data.side]}`, { complaintId: id, side: b.data.side });
    await notify?.complaintDone(id, returned);
    if (returned > 0 && packId) void onPackChanged(packId);
    return c.json({ ok: true, returned });
  });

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

  return r;
}

/** Ашық маршрут: өтінім құжатын қолтаңбалы сілтемемен беру (5 минут) */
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
