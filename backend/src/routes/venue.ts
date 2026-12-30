// C · Мекеме бөлімі — Figma «Medeo Мекеме» беттерінің деректері (2026-11-17, Патшаның талабы: дизайн бойынша).
// Беттер: 01 Кіру (шақыру коды → иесінің растауы), 04 Басты, 05 Кассир (пакетті таңда → QR → Төлем өтті), 06 Ұсыныстар,
// 07 Команда (шақыру, рөлдер, кассир профилі), 08 Қолдану тарихы және тапсырыстар, 09 Есеп, 16 Қайтару.
// Рөлдер (Figma «Рөлдер мен рұқсаттар»): кассир — тек кассир режимі; басқарушы — + қолдану тарихы, ұсыныстарды өңдеу;
// иесі — + баға, есеп пен төлем, команданы басқару.
import { AiError, aiEnabled, suggestCategory } from "../ai.js";
import { hmac, safeEqual, sigOk, signKey, verifyKeys } from "../secret.js";
import { randomInt } from "node:crypto";
import { Hono, type Context } from "hono";
import { and, asc, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../app.js";
import { devToolsFor, type Config } from "../config.js";
import type { Db } from "../db/client.js";
import type { Notifier } from "../notify.js";
import { venuePrefDefaults } from "../notify.js";
import { feeFor, getSettings } from "../settings.js";
import { OffPeak, offPeakPrice } from "../offpeak.js";
import { limitsOf, soldThisMonth } from "../limits.js";
import { branches, offers, packs, photoReviews, qrSessions, redemptions, staffInvites, users, venueStaff, venues } from "../db/schema.js";
import { makeSessionQr } from "../qr.js";
import { accrued, almatyDayStart, balance, balances, dayPaid, payoutsOf } from "../venueMoney.js";
import { leftValueSql } from "../value.js";
import { branchStatus } from "../hours.js";
import { markClosedPlans, syncReopenedOrders } from "../orders.js";
import { MAX_BYTES, MediaError, mediaStore, type MediaKind } from "../media.js";
import { photoMessage } from "../photoMessages.js";
import { inviteUrl } from "../links.js";
import { isUuid, mediaUrlSchema } from "../validate.js";

type Role = "owner" | "manager" | "cashier";
const INVITE_MS = 24 * 3600_000;
const SESSION_MS = 10 * 60_000; // кассир экраны ашық тұрғанда сеанс 10 минут (QR мен код әр 30 с жаңарады)
const CODE_MS = 30_000;         // Патша (2026-11-17): 4 таңбалы код пен QR суреті 30 секунд сайын жаңарады
const CANCEL_MS = 10 * 60_000;
const DAY = sql`(date_trunc('day', now() at time zone 'Asia/Almaty') at time zone 'Asia/Almaty')`;
const short = (f: string, l: string | null) => (l ? `${f} ${l.slice(0, 1)}.` : f);

/** Мекемедегі барлық қолдану: QR арқылы (redemptions) және алдын ала тапсырыс (orders, жасалған сәтте 1 бірлік). */
interface UseRow { id: string; kind: "scan" | "order"; at: Date; units: number; unit_price: number; amount: number; fee_pct: number; cancelled_at: Date | null; title: string; slug: string; first_name: string; last_name: string | null;
  branch_id: string; address: string; order_no: number | null; cashier_id: string | null; left: number; total: number }

/** Ең кіші пакет (Starter): бірлік саны — бұдан аз көлемді ұсыныс жарияланбайды (бұрынғы ұсыныстар өзгермейді) */
export const MIN_PACK_UNITS = 3;

export function venueRoutes(cfg: Config, db: Db, notify?: Notifier) {
  const r = new Hono<Env>();
  // мекеме шотына түсетін бөлік: мекеменің өз комиссиясы (Medeo Басқару «Комиссия»), жоқ болса — әдепкі
  const share = (amount: number, venueId: string) => Math.round((amount * (100 - feeFor(db, venueId, cfg.MEDEO_FEE_PCT))) / 100);
  /** Мекеменің үлесі: қолданылған сәттегі сома мен комиссиямен (кейін комиссия деңгейі өзгерсе де, өткен есеп өзгермейді) */
  const payout = (x: { amount: number; fee_pct: number }) => Math.round((Number(x.amount) * (100 - Number(x.fee_pct))) / 100);
  const roleIn = async (userId: string, venueId: string) => {
    if (!isUuid(userId) || !isUuid(venueId)) return undefined;
    return (await db.select({ role: venueStaff.role, branchId: venueStaff.branchId, status: venueStaff.status }).from(venueStaff).where(and(eq(venueStaff.userId, userId), eq(venueStaff.venueId, venueId))).limit(1))[0];
  };
  /** Белсенді қызметкер және рөлі жеткілікті ме; болмаса 403 */
  const guard = async (c: Context<Env>, venueId: string, need: Role[] = ["owner", "manager", "cashier"]) => {
    if (!isUuid(venueId)) return null;
    const me = await roleIn(c.get("user").id, venueId);
    return me && me.status === "active" && need.includes(me.role) ? me : null;
  };
  const deny = (c: Context<Env>) => c.json({ ok: false, error: "forbidden" }, 403);
  const VENUE_STATIC_SEGS = new Set(["me", "join", "qr", "orders", "redemptions", "branches", "application", "check", "dev-join"]);
  const VENUE_ID_SUBS = new Set(["staff", "orders", "offers", "branches", "reviews"]);
  r.use("/venue/*", async (c, next) => {
    const parts = c.req.path.split("/");
    const seg = parts[3];
    if (seg && !VENUE_STATIC_SEGS.has(seg) && !isUuid(seg)) return c.json({ ok: false, error: "not_found" }, 404);
    if (seg === "qr" && parts[4] && !isUuid(parts[4])) return c.json({ ok: false, error: "not_found" }, 404);
    if (seg && isUuid(seg) && parts[4] && VENUE_ID_SUBS.has(parts[4]) && parts[5] && parts[5] !== "suggest-category" && !isUuid(parts[5])) {
      return c.json({ ok: false, error: "not_found" }, 404);
    }
    await next();
  });

  async function uses(venueId: string, since: unknown, branchId?: string | null, limit = 500, cashierId?: string | null): Promise<UseRow[]> {
    const br = branchId ? sql`and b.id = ${branchId}` : sql``;
    const cr = cashierId ? sql`and r.cashier_id = ${cashierId}` : sql``;
    const co = cashierId ? sql`and od.done_by = ${cashierId}` : sql``;
    const res = await db.execute(sql`
      select * from (
        select r.id, 'scan' as kind, r.created_at as at, r.units::int, round(p.value_total::numeric / p.units_total)::int as unit_price, r.amount::int as amount, r.fee_pct::int as fee_pct, r.cancelled_at, o.title, o.slug, u.first_name, u.last_name,
               b.id as branch_id, b.address, null::bigint as order_no, r.cashier_id, p.units_left::int as left, p.units_total::int as total
          from app.redemptions r join app.branches b on b.id = r.branch_id join app.packs p on p.id = r.pack_id join app.offers o on o.id = p.offer_id join app.users u on u.id = p.user_id
         where b.venue_id = ${venueId} and r.created_at >= ${since} ${br} ${cr}
        union all
        select od.id, 'order', coalesce(od.done_at, od.scheduled_at, od.created_at), 1, round(p.value_total::numeric / p.units_total)::int, od.amount::int, od.fee_pct::int, case when od.status in ('cancelled','failed') then coalesce(od.done_at, od.scheduled_at, od.created_at) end, o.title, o.slug, u.first_name, u.last_name,
               b.id, b.address, od.no, od.done_by, p.units_left::int, p.units_total::int
          from app.orders od join app.branches b on b.id = od.branch_id join app.packs p on p.id = od.pack_id join app.offers o on o.id = p.offer_id join app.users u on u.id = od.user_id
         where b.venue_id = ${venueId} and od.status in ('done','missed','cancelled','failed') and coalesce(od.done_at, od.scheduled_at, od.created_at) >= ${since} ${br} ${co}
      ) x order by at desc limit ${limit}`);
    return res.rows as unknown as UseRow[];
  }
  const useDto = (x: UseRow, _venueId: string, hideMoney = false) => {
    const amount = x.amount;
    return { id: x.id, kind: x.kind, at: x.at, units: x.units, title: x.title, slug: x.slug, customer: short(x.first_name, x.last_name), branch: x.address, branchId: x.branch_id,
      orderNo: x.order_no, ...(hideMoney ? {} : { amount, venueAmount: payout(x) }), cancelled: Boolean(x.cancelled_at),
      canCancel: x.kind === "scan" && !x.cancelled_at && Date.now() - new Date(x.at).getTime() < CANCEL_MS };
  };

  /** Комиссия деңгейі (Патша, 2026-11-18): қазіргі %, Басқару қойғаны ма, келесі деңгейге не жетпейді */
  const feeInfo = (v: { feePct: number | null; autoFeePct: number | null; rating: number | null; reviewsCount: number }, st: { feeTiers: { rating: number; reviews: number; minus: number }[] }) => {
    const base = cfg.MEDEO_FEE_PCT;
    const pct = v.feePct ?? v.autoFeePct ?? base;
    const next = v.feePct != null ? null : [...st.feeTiers].sort((a, b) => a.minus - b.minus).find((t) => base - t.minus < pct) ?? null;
    return { pct, base, custom: v.feePct != null, tiers: st.feeTiers.map((t) => ({ rating: t.rating, reviews: t.reviews, pct: base - t.minus })),
      next: next ? { rating: next.rating, reviews: next.reviews, pct: base - next.minus } : null };
  };

  // ── 01 · Кіру ────────────────────────────────────────────────
  r.get("/venue/me", async (c) => {
    const rows = await db.select({ s: venueStaff, v: venues }).from(venueStaff).innerJoin(venues, eq(venueStaff.venueId, venues.id)).where(eq(venueStaff.userId, c.get("user").id));
    const st = await getSettings(db);
    const out = await Promise.all(rows.map(async (x) => {
      const brs = await db.select({ id: branches.id, address: branches.address }).from(branches).where(and(eq(branches.venueId, x.v.id), eq(branches.active, true))).orderBy(asc(branches.createdAt));
      return { venue: { id: x.v.id, slug: x.v.slug, name: x.v.name, kind: x.v.kind, city: x.v.city, status: x.v.status, statusNote: x.v.statusNote, logoUrl: x.v.logoUrl, coverUrl: x.v.coverUrl, rating: x.v.rating, reviews: x.v.reviewsCount, branchesTotal: brs.length,
        fee: feeInfo(x.v, st), reliability: x.v.reliabilityN >= st.reliabilityMinN ? x.v.reliability : null, reliabilityN: x.v.reliabilityN },
        role: x.s.role, status: x.s.status, branchId: x.s.branchId, branches: x.s.branchId ? brs.filter((b) => b.id === x.s.branchId) : brs };
    }));
    return c.json({ ok: true, complaintHours: st.complaintHours, staff: out });
  });

  // Кассир 6 таңбалы кодты енгізеді → «Сұраныс жіберілді», иесі «Команда» бетінде растайды
  r.post("/venue/join", async (c) => {
    const code = String((await c.req.json().catch(() => ({})))?.code ?? "").replace(/\D/g, "");
    if (code.length !== 6) return c.json({ ok: false, error: "bad_code" }, 400);
    const [inv] = await db.select({ i: staffInvites, v: venues }).from(staffInvites).innerJoin(venues, eq(staffInvites.venueId, venues.id))
      .where(and(eq(staffInvites.code, code), gt(staffInvites.expiresAt, new Date()))).limit(1);
    if (!inv) return c.json({ ok: false, error: "bad_code" }, 404);
    const user = c.get("user");
    const cur = await roleIn(user.id, inv.i.venueId);
    if (!cur) { await db.insert(venueStaff).values({ venueId: inv.i.venueId, userId: user.id, role: inv.i.role, branchId: inv.i.branchId, status: "pending" }); await notify?.staffRequest(inv.i.venueId, user.id); }
    return c.json({ ok: true, venue: inv.v.name, role: cur?.role ?? inv.i.role, status: cur?.status ?? "pending" });
  });

  // ── 07 · Команда ─────────────────────────────────────────────
  // Шақыру коды: мекемеде бір белсенді код (жаңасы жасалса — ескісі өшеді), 24 сағат
  r.get("/venue/:venueId/invite", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner"]))) return deny(c);
    const [i] = await db.select().from(staffInvites).where(and(eq(staffInvites.venueId, venueId), gt(staffInvites.expiresAt, new Date()))).orderBy(desc(staffInvites.createdAt)).limit(1);
    return c.json({ ok: true, invite: i ? { code: i.code, expiresAt: i.expiresAt, link: inviteUrl(cfg, i.code) } : null });
  });
  r.post("/venue/:venueId/invites", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner"]))) return deny(c);
    const b = z.object({ role: z.enum(["manager", "cashier"]).default("cashier"), branchId: z.string().uuid().optional() }).strict().safeParse(await c.req.json().catch(() => ({})));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    if (b.data.branchId) {
      const [br] = await db.select({ id: branches.id }).from(branches).where(and(eq(branches.id, b.data.branchId), eq(branches.venueId, venueId), eq(branches.active, true))).limit(1);
      if (!br) return c.json({ ok: false, error: "not_found" }, 404);
    }
    await db.delete(staffInvites).where(eq(staffInvites.venueId, venueId));
    let code = "";
    for (let i = 0; i < 8; i++) {
      code = String(randomInt(100000, 1000000));
      const [taken] = await db.select({ c: staffInvites.code }).from(staffInvites).where(eq(staffInvites.code, code)).limit(1);
      if (!taken) break;
    }
    const expiresAt = new Date(Date.now() + INVITE_MS);
    await db.insert(staffInvites).values({ code, venueId, role: b.data.role, branchId: b.data.branchId ?? null, createdBy: c.get("user").id, expiresAt });
    return c.json({ ok: true, code, expiresAt, link: inviteUrl(cfg, code) });
  });

  r.get("/venue/:venueId/staff", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const rows = await db.select({ s: venueStaff, u: users, b: branches }).from(venueStaff).innerJoin(users, eq(venueStaff.userId, users.id)).leftJoin(branches, eq(venueStaff.branchId, branches.id))
      .where(eq(venueStaff.venueId, venueId)).orderBy(asc(venueStaff.createdAt));
    const order: Record<Role, number> = { owner: 0, manager: 1, cashier: 2 };
    return c.json({ ok: true, me: c.get("user").id,
      staff: rows.sort((a, b) => order[a.s.role] - order[b.s.role]).map((x) => ({ userId: x.u.id, name: short(x.u.firstName, x.u.lastName), username: x.u.username, photoUrl: x.u.photoUrl,
        role: x.s.role, status: x.s.status, branch: x.b?.address ?? null, branchId: x.s.branchId, since: x.s.createdAt, lastSeen: x.u.lastSeenAt })) });
  });

  // Кассир профилі: филиал, бүгінгі төлемдер, қосылған күні, соңғы күндер (SQL агрегациясы — 500 шегі кеспейді, AUD-033)
  r.get("/venue/:venueId/staff/:userId", async (c) => {
    const venueId = c.req.param("venueId"); const uid = c.req.param("userId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const [x] = await db.select({ s: venueStaff, u: users, b: branches }).from(venueStaff).innerJoin(users, eq(venueStaff.userId, users.id)).leftJoin(branches, eq(venueStaff.branchId, branches.id))
      .where(and(eq(venueStaff.venueId, venueId), eq(venueStaff.userId, uid))).limit(1);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    const agg = (await db.execute(sql`
      select to_char(at at time zone 'Asia/Almaty', 'YYYY-MM-DD') as day, count(*)::int as count, coalesce(sum(round(amount * (100 - fee_pct) / 100.0)), 0)::int as amount
      from (
        select r.created_at as at, r.amount::int as amount, r.fee_pct::int as fee_pct
          from app.redemptions r join app.branches b on b.id = r.branch_id
         where b.venue_id = ${venueId} and r.cashier_id = ${uid} and r.cancelled_at is null and r.created_at >= ${DAY} - interval '30 days'
        union all
        select coalesce(od.done_at, od.scheduled_at, od.created_at) as at, od.amount::int as amount, od.fee_pct::int as fee_pct
          from app.orders od join app.branches b on b.id = od.branch_id
         where b.venue_id = ${venueId} and od.done_by = ${uid} and od.status in ('done','missed') and coalesce(od.done_at, od.scheduled_at, od.created_at) >= ${DAY} - interval '30 days'
      ) u
      group by 1 order by 1 desc`)).rows as { day: string; count: number; amount: number }[];
    const todayKey = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
    const todayRow = agg.find((d) => d.day === todayKey);
    const today = todayRow ? { count: todayRow.count, amount: todayRow.amount } : { count: 0, amount: 0 };
    return c.json({ ok: true, staff: { userId: x.u.id, name: short(x.u.firstName, x.u.lastName), username: x.u.username, photoUrl: x.u.photoUrl, role: x.s.role, status: x.s.status,
      branch: x.b?.address ?? null, branchId: x.s.branchId, since: x.s.createdAt, today, days: agg.filter((d) => d.day !== todayKey).slice(0, 7).map((d) => ({ date: d.day, count: d.count, amount: d.amount })) } });
  });

  const owner = async (c: Context<Env>) => {
    const venueId = c.req.param("venueId")!; const uid = c.req.param("userId")!;
    if (!(await guard(c, venueId, ["owner"]))) return null;
    const t = await roleIn(uid, venueId);
    return t ? { venueId, uid, t } : null;
  };
  r.post("/venue/:venueId/staff/:userId/approve", async (c) => {
    const o = await owner(c); if (!o) return deny(c);
    const done = await db.update(venueStaff).set({ status: "active" }).where(and(eq(venueStaff.venueId, o.venueId), eq(venueStaff.userId, o.uid), eq(venueStaff.status, "pending"))).returning();
    if (done.length) await notify?.staffApproved(o.venueId, o.uid);
    return c.json({ ok: true });
  });
  r.post("/venue/:venueId/staff/:userId/remove", async (c) => {
    const o = await owner(c); if (!o) return deny(c);
    if (o.uid === c.get("user").id || o.t.role === "owner") return deny(c); // иесін ешкім шығармайды
    await db.delete(venueStaff).where(and(eq(venueStaff.venueId, o.venueId), eq(venueStaff.userId, o.uid)));
    // Жұмыстан шыққан кассирдің ашық QR сессияларын жабамыз (#32.8)
    await db.execute(sql`update app.qr_sessions set cancelled_at = now()
      where created_by = ${o.uid} and redemption_id is null and cancelled_at is null
        and branch_id in (select id from app.branches where venue_id = ${o.venueId})`);
    // Басқа мекемесі қалмаса — панель web сессияларын өшіреміз (мобиль клиент сессиясына тимейміз)
    const other = (await db.execute(sql`select 1 from app.venue_staff where user_id = ${o.uid} and status = 'active' limit 1`)).rows.length > 0;
    if (!other) {
      await db.execute(sql`update app.auth_sessions set revoked_at = now(), revoke_reason = 'staff_removed'
        where user_id = ${o.uid} and platform = 'web' and revoked_at is null`);
    }
    return c.json({ ok: true });
  });
  r.post("/venue/:venueId/staff/:userId/branch", async (c) => {
    const o = await owner(c); if (!o) return deny(c);
    const b = z.object({ branchId: z.string().uuid().nullable() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    if (b.data.branchId) { const [br] = await db.select({ id: branches.id }).from(branches).where(and(eq(branches.id, b.data.branchId), eq(branches.venueId, o.venueId))).limit(1); if (!br) return c.json({ ok: false, error: "not_found" }, 404); }
    await db.update(venueStaff).set({ branchId: b.data.branchId }).where(and(eq(venueStaff.venueId, o.venueId), eq(venueStaff.userId, o.uid)));
    return c.json({ ok: true });
  });
  // #26: Мекеме иелігін басқа белсенді қызметкерге беру (содан кейін бұрынғы иесі аккаунтын жоя алады)
  r.post("/venue/:venueId/transfer-owner", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner"]))) return deny(c);
    const b = z.object({ userId: z.string().uuid(), leave: z.boolean().optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const meId = c.get("user").id;
    if (b.data.userId === meId) return c.json({ ok: false, error: "same_user" }, 409);
    const out = await db.transaction(async (tx) => {
      const [target] = (await tx.execute(sql`select s.user_id, u.deleted_at from app.venue_staff s join app.users u on u.id = s.user_id where s.venue_id = ${venueId} and s.user_id = ${b.data.userId} and s.status = 'active' for update`)).rows as { user_id: string; deleted_at: Date | null }[];
      if (!target || target.deleted_at) return { ok: false, error: "not_found" } as const;
      await tx.update(venueStaff).set({ role: "owner", branchId: null }).where(and(eq(venueStaff.venueId, venueId), eq(venueStaff.userId, b.data.userId)));
      if (b.data.leave) {
        await tx.delete(venueStaff).where(and(eq(venueStaff.venueId, venueId), eq(venueStaff.userId, meId)));
      } else {
        await tx.update(venueStaff).set({ role: "manager" }).where(and(eq(venueStaff.venueId, venueId), eq(venueStaff.userId, meId)));
      }
      return { ok: true } as const;
    });
    if (!out.ok) return c.json(out, 404);
    return c.json({ ok: true });
  });

  // ── 04 · Басты және 05 · Кассир (басты) ───────────────────────
  r.get("/venue/:venueId/dashboard", async (c) => {
    const venueId = c.req.param("venueId");
    const me = await guard(c, venueId); if (!me) return deny(c);
    const rawBranch = c.req.query("branch");
    if (!me.branchId && rawBranch && !isUuid(rawBranch)) return c.json({ ok: false, error: "bad_request" }, 400);
    const branchId = me.branchId ?? (rawBranch || null);
    const brF = branchId ? sql`and b.id = ${branchId}` : sql``;
    const isCashier = me.role === "cashier";
    const meId = c.get("user").id;
    const dayKey = (d: Date) => new Date(d).toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
    const keys = Array.from({ length: 7 }, (_, i) => dayKey(new Date(Date.now() - (6 - i) * 86400_000)));
    // 7 күндік серия, бүгінгі/кешегі түсім мен кассир санағы тікелей SQL-мен (500 шегі кеспейді, AUD-033)
    const [dayRows, recentRows, actRes, totalsRes] = await Promise.all([
      db.execute(sql`
        select to_char(at at time zone 'Asia/Almaty', 'YYYY-MM-DD') as day,
          count(*)::int as n,
          coalesce(sum(round(amount * (100 - fee_pct) / 100.0)), 0)::int as revenue,
          count(*) filter (where cashier_id = ${meId})::int as my_n,
          coalesce(sum(round(amount * (100 - fee_pct) / 100.0)) filter (where cashier_id = ${meId}), 0)::int as my_revenue
        from (
          select r.created_at as at, r.amount::int as amount, r.fee_pct::int as fee_pct, r.cashier_id
            from app.redemptions r join app.branches b on b.id = r.branch_id
           where b.venue_id = ${venueId} and r.cancelled_at is null and r.created_at >= ${DAY} - interval '6 days' ${brF}
          union all
          select coalesce(od.done_at, od.scheduled_at, od.created_at) as at, od.amount::int as amount, od.fee_pct::int as fee_pct, od.done_by as cashier_id
            from app.orders od join app.branches b on b.id = od.branch_id
           where b.venue_id = ${venueId} and od.status in ('done','missed') and coalesce(od.done_at, od.scheduled_at, od.created_at) >= ${DAY} - interval '6 days' ${brF}
        ) u
        group by 1`),
      uses(venueId, sql`${DAY} - interval '6 days'`, branchId, 30, isCashier ? meId : null),
      db.execute(sql`select count(*)::int as packs, coalesce(sum(p.units_left), 0)::int as units from app.packs p join app.offers o on o.id = p.offer_id
        where o.venue_id = ${venueId} and p.status = 'active' and p.valid_until > now()`),
      // Жетістіктер (Figma 13): барлық уақыттағы қолданулар (тек нақты орындалған/келмеген тапсырыстар, #33.1) және рекорд күн
      db.execute(sql`select
        ((select count(*) from app.redemptions r join app.branches b on b.id = r.branch_id where b.venue_id = ${venueId} and r.cancelled_at is null ${brF})
         + (select count(*) from app.orders o join app.branches b on b.id = o.branch_id where b.venue_id = ${venueId} and o.status in ('done','missed') ${brF}))::int as total,
        coalesce((select max(n) from (select count(*) as n from app.redemptions r join app.branches b on b.id = r.branch_id
          where b.venue_id = ${venueId} and r.cancelled_at is null and r.created_at < ${DAY} ${brF} group by date_trunc('day', r.created_at at time zone 'Asia/Almaty')) d), 0)::int as record,
        (select count(*) from app.offers where venue_id = ${venueId} and status in ('active','review'))::int as offers,
        (select count(*) from app.venue_staff where venue_id = ${venueId} and role = 'cashier' and status = 'active')::int as cashiers,
        (select count(*) from app.complaints where venue_id = ${venueId} and status = 'new')::int as complaints`),
    ]);
    const byDay = new Map((dayRows.rows as { day: string; n: number; revenue: number; my_n: number; my_revenue: number }[]).map((r) => [r.day, r]));
    const series = keys.map((k) => byDay.get(k)?.n ?? 0);
    const todayRec = byDay.get(keys[6]);
    const yestRec = byDay.get(keys[5]);
    const act = actRes.rows[0] as { packs: number; units: number };
    const totals = totalsRes.rows[0] as { total: number; record: number; offers: number; cashiers: number; complaints: number };
    return c.json({ ok: true, dashboard: { ...totals,
      today: series[6], yesterday: series[5], series,
      ...(isCashier ? {} : { revenueToday: todayRec?.revenue ?? 0, revenueYesterday: yestRec?.revenue ?? 0, cashierRevenue: todayRec?.revenue ?? 0 }),
      cashierToday: isCashier ? (todayRec?.my_n ?? 0) : (todayRec?.n ?? 0),
      activePacks: act.packs, unitsLeft: act.units, recent: recentRows.filter((u) => !u.cancelled_at).slice(0, 5).map((x) => useDto(x, venueId, isCashier)) } });
  });

  // ── 08 · Қолдану тарихы ──────────────────────────────────────
  r.get("/venue/:venueId/history", async (c) => {
    const venueId = c.req.param("venueId");
    const me = await guard(c, venueId); if (!me) return deny(c);
    const days = Math.min(30, Math.max(1, Number(c.req.query("days") ?? 1)));
    const rawBranch = c.req.query("branch");
    if (!me.branchId && rawBranch && !isUuid(rawBranch)) return c.json({ ok: false, error: "bad_request" }, 400);
    const branchId = me.branchId ?? (rawBranch || null);
    const isCashier = me.role === "cashier";
    const cashierId = isCashier ? c.get("user").id : null;
    const since = sql`${DAY} - (${days - 1} * interval '1 day')`;
    const br = branchId ? sql`and b.id = ${branchId}` : sql``;
    const cr = cashierId ? sql`and r.cashier_id = ${cashierId}` : sql``;
    const co = cashierId ? sql`and od.done_by = ${cashierId}` : sql``;
    const [rows, sumRow] = await Promise.all([
      uses(venueId, since, branchId, 501, cashierId),
      db.execute(sql`select
        count(*) filter (where cancelled_at is null)::int as count,
        coalesce(sum(round(amount * (100 - fee_pct) / 100.0)) filter (where cancelled_at is null), 0)::int as amount,
        count(*) filter (where kind = 'scan' and cancelled_at is not null)::int as refunds
        from (
          select 'scan' as kind, r.amount::int as amount, r.fee_pct::int as fee_pct, r.cancelled_at
            from app.redemptions r join app.branches b on b.id = r.branch_id
           where b.venue_id = ${venueId} and r.created_at >= ${since} ${br} ${cr}
          union all
          select 'order' as kind, od.amount::int as amount, od.fee_pct::int as fee_pct,
                 case when od.status in ('cancelled','failed') then coalesce(od.done_at, od.scheduled_at, od.created_at) end as cancelled_at
            from app.orders od join app.branches b on b.id = od.branch_id
           where b.venue_id = ${venueId} and od.status in ('done','missed','cancelled','failed') and coalesce(od.done_at, od.scheduled_at, od.created_at) >= ${since} ${br} ${co}
        ) s`).then((res) => res.rows[0] as { count: number; amount: number; refunds: number }),
    ]);
    const truncated = rows.length > 500;
    const items = rows.slice(0, 500);
    return c.json({ ok: true, truncated, summary: { count: Number(sumRow?.count ?? 0), ...(isCashier ? {} : { amount: Number(sumRow?.amount ?? 0) }), refunds: Number(sumRow?.refunds ?? 0) },
      items: items.map((x) => useDto(x, venueId, isCashier)) });
  });

  // ── 08 · Тапсырыстар ─────────────────────────────────────────
  r.get("/venue/:venueId/orders/:orderId", async (c) => {
    const venueId = c.req.param("venueId");
    const me = await guard(c, venueId); if (!me) return deny(c);
    const res = await db.execute(sql`select od.*, o.title, o.slug, coalesce(od.amount, round(p.value_total::numeric / p.units_total))::int as unit_price, u.first_name, u.last_name, b.address, b.venue_id
      from app.orders od join app.packs p on p.id = od.pack_id join app.offers o on o.id = p.offer_id join app.users u on u.id = od.user_id join app.branches b on b.id = od.branch_id where od.id = ${c.req.param("orderId")}`);
    const o = res.rows[0] as { id: string; no: number; type: string; status: string; scheduled_at: Date | null; created_at: Date; done_at: Date | null; code: string; courier: boolean; choice: Record<string, string> | null; title: string; slug: string; unit_price: number; fee_pct: number | null; first_name: string; last_name: string | null; address: string; branch_id: string; venue_id: string } | undefined;
    if (!o || o.venue_id !== venueId) return c.json({ ok: false, error: "not_found" }, 404);
    if (me.branchId && o.branch_id !== me.branchId) return deny(c);
    const isCashier = me.role === "cashier";
    return c.json({ ok: true, order: { id: o.id, no: o.no, type: o.type, status: o.status, scheduledAt: o.scheduled_at, createdAt: o.created_at, doneAt: o.done_at, code: o.code, courier: o.courier, choice: o.choice ?? null,
      title: o.title, slug: o.slug, customer: short(o.first_name, o.last_name), branch: o.address,
      ...(isCashier ? {} : { amount: o.unit_price, venueAmount: o.fee_pct != null ? Math.round((o.unit_price * (100 - Number(o.fee_pct))) / 100) : share(o.unit_price, venueId) }) } });
  });

  // ── 06 · Ұсыныстар ───────────────────────────────────────────
  const isAdminStopped = (o: { rules?: unknown; reviewNote?: unknown; review_note?: unknown }) => {
    const r = (o.rules ?? {}) as { pausedByAdmin?: boolean };
    const n = (o.reviewNote ?? o.review_note ?? null) as { field?: string } | null;
    return Boolean(r.pausedByAdmin) || n?.field === "stopped";
  };
  // Санатты ұсыну (Gemini Decision 1, ai.ts): мекеме ұсыныс жазып жатқанда — «Санатты ұсыну» батырмасы. Тек иесі/менеджері.
  const Suggest = z.object({ title: z.string().trim().min(2).max(60), packName: z.string().trim().max(40).optional(), composition: z.string().trim().max(300).optional(), about: z.string().max(500).optional() }).strict();
  r.post("/venue/:venueId/offers/suggest-category", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    if (!aiEnabled(cfg)) return c.json({ ok: false, error: "ai_off" }, 404);
    const b = Suggest.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [v] = await db.select({ kind: venues.kind }).from(venues).where(eq(venues.id, venueId)).limit(1);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    try {
      const out = await suggestCategory(cfg, v.kind, b.data);
      return c.json({ ok: true, category: out.best.kk, confidence: out.confidence, top: out.top.map((x) => ({ category: x.category.kk, p: x.p })) });
    } catch (e) { return c.json({ ok: false, error: e instanceof AiError ? e.code : "ai_error" }, 502); }
  });

  r.get("/venue/:venueId/offers", async (c) => {
    const venueId = c.req.param("venueId");
    const me = await guard(c, venueId); if (!me) return deny(c); // кассир де көреді: «Клиенттің пакетін таңда»
    const rows = await db.execute(sql`select o.id, o.slug, o.title, o.title_ru, o.kind, o.unit_name, o.units, o.price, o.sizes, o.status, o.valid_days, o.photos, o.rules, o.review_note,
        (select count(*) from app.packs p where p.offer_id = o.id and p.status not in ('pending_payment','refunded'))::int as sold,
        (select count(*) from app.packs p where p.offer_id = o.id and p.status = 'active' and p.units_left > 0 and p.valid_until > now())::int as active_packs
      from app.offers o where o.venue_id = ${venueId} order by o.created_at`);
    const list = rows.rows as { id: string; slug: string; title: string; title_ru: string | null; kind: string; unit_name: string; units: number; price: number; sizes: { units: number; price: number }[] | null; status: string; valid_days: number; photos: string[]; rules: unknown; review_note: unknown; sold: number; active_packs: number }[];
    const visible = me.branchId ? list.filter((o) => {
      const brs = (o.rules as { branches?: string[] | null } | null)?.branches;
      return !Array.isArray(brs) || !brs.length || brs.includes(me.branchId!);
    }) : list;
    const month = await soldThisMonth(db, visible.filter((o) => limitsOf(o.rules).monthlyLimit).map((o) => o.id));
    const isCashier = me.role === "cashier";
    return c.json({ ok: true, offers: visible
      .map((o) => { const sizes = [{ units: o.units, price: o.price }, ...(o.sizes ?? [])].sort((a, b) => a.units - b.units);
        const rObj = (o.rules ?? {}) as { branches?: string[] | null; pausedByVenue?: boolean };
        const brs = rObj.branches;
        return { id: o.id, slug: o.slug, title: o.title.split(" · ")[0], titleRu: o.title_ru, kind: o.kind, unitName: o.unit_name, status: o.status, sold: o.sold, activePacks: o.active_packs, validDays: o.valid_days, photo: o.photos?.[0] ?? null,
          sizes: sizes.map((s) => s.units), ...(isCashier ? {} : { fromPrice: Math.min(...sizes.map((s) => s.price)), unitPrice: Math.round(o.price / o.units) }),
          limit: limitsOf(o.rules).monthlyLimit, soldMonth: month.get(o.id) ?? 0,
          stoppedByAdmin: isAdminStopped(o),
          pausedByVenue: Boolean(rObj.pausedByVenue),
          branches: Array.isArray(brs) && brs.length ? brs : null }; }) });
  });
  r.post("/venue/:venueId/offers/:offerId/status", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const b = z.object({ status: z.enum(["active", "paused"]) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [cur] = await db.select({ id: offers.id, status: offers.status, rules: offers.rules, reviewNote: offers.reviewNote }).from(offers)
      .where(and(eq(offers.id, c.req.param("offerId")), eq(offers.venueId, venueId))).limit(1);
    if (!cur || !["active", "paused"].includes(cur.status)) return c.json({ ok: false, error: "not_found" }, 404);
    if (b.data.status === "active" && isAdminStopped(cur)) return c.json({ ok: false, error: "admin_stopped" }, 403);
    await db.execute(sql`update app.offers set status = ${b.data.status}, rules = coalesce(rules, '{}'::jsonb) - 'pausedByVenue' where id = ${cur.id}`);
    return c.json({ ok: true });
  });

  // ── 06 · Ұсыныс құру, ұсыныс беті, бағаны өзгерту (Figma 14007/14008/14018) ──
  // Ең кіші пакет — 3 бірлік, «Starter» (Патша, 2026-11-27; founder-skill панелі: 10 бірлікті пакетті 5% алды, 3 бірліктіні 30%)
  const Size = z.object({ units: z.number().int().min(MIN_PACK_UNITS).max(100), price: z.number().int().min(100).max(10_000_000) });
  const Portion = z.object({ value: z.number().positive().max(100_000), unit: z.enum(["g", "kg", "ml", "l", "cm", "pcs", "min"]) }).strict();
  /** Клиент тапсырыста таңдайтын нәрсе (H10, Патша 2026-12-03): соус, сусын, сүт… — әр топтан біреу. RU нұсқалары болса — саны тең */
  const Choice = z.object({ key: z.string().regex(/^[a-z0-9_-]{1,24}$/), title: z.string().trim().min(1).max(30), titleRu: z.string().trim().min(1).max(30).nullish(),
    /** Ағылшыншасы (42-құжат): міндетті емес; бос болса — орысшасы көрінеді */
    titleEn: z.string().trim().min(1).max(30).nullish(),
    items: z.array(z.string().trim().min(1).max(40)).min(2).max(8), itemsRu: z.array(z.string().trim().min(1).max(40)).max(8).nullish(),
    itemsEn: z.array(z.string().trim().min(1).max(40)).max(8).nullish() }).strict()
    .refine((x) => !x.itemsRu?.length || x.itemsRu.length === x.items.length, { message: "itemsRu_length" })
    .refine((x) => !x.itemsEn?.length || x.itemsEn.length === x.items.length, { message: "itemsEn_length" })
    .refine((x) => new Set(x.items).size === x.items.length, { message: "items_unique" });
  /** Ұсыныстың details ішіне жазылатын құрам/порция (бос жол — жоқ) */
  /** Мәтін өрістері: қазақшасы, орысшасы және ағылшыншасы (42-құжат). Жоқ (undefined) — өзгеріссіз, бос жол — өшіру */
  const TEXT_KEYS = ["bonus", "bonusRu", "bonusEn", "perk", "perkRu", "perkEn", "packName", "packNameRu", "packNameEn", "composition", "compositionRu", "compositionEn", "excludes", "excludesRu", "excludesEn", "aboutEn"] as const;
  type TextKey = (typeof TEXT_KEYS)[number];
  const extraDetails = (d: { choices?: z.infer<typeof Choice>[] | null; keywords?: string[]; portion?: { value: number; unit: string } | null } & Partial<Record<TextKey, string>>) => ({
    ...Object.fromEntries(TEXT_KEYS.filter((k) => d[k] !== undefined).map((k) => [k, d[k] || null])),
    ...(d.portion !== undefined ? { portion: d.portion } : {}),
    ...(d.choices !== undefined ? { choices: d.choices?.length ? d.choices : null } : {}),
    // Іздеу сөздері (Патша, 2026-11-25): «ролл, сет, жапон» — клиент «ролл» деп іздесе де табады. Бос тізім — жоқ
    ...(d.keywords !== undefined ? { keywords: [...new Set(d.keywords.map((k) => k.trim().toLowerCase()).filter((k) => k.length >= 2))].slice(0, 8) } : {}) });
  // Атау ұзындығы (Патша, 2026-12-02): карточкада 2 жолға сыяды (17 pt, ~170 px). Ескі ұзын атаулар өзгертілмесе — сақталады
  const TITLE_MAX = 32;
  const longTitle = (d: { title: string; titleRu?: string }, cur?: { title: string; titleRu: string | null }) =>
    (d.title.length > TITLE_MAX && d.title !== cur?.title.split(" · ")[0]) || ((d.titleRu?.length ?? 0) > TITLE_MAX && d.titleRu !== cur?.titleRu);
  const OfferBody = z.object({
    title: z.string().trim().min(2).max(60), titleRu: z.string().trim().min(2).max(60).optional(),
    /** «Ағылшынша атауы (міндетті емес)» (42-құжат): бос жол — өшіру, жоқ — өзгеріссіз */
    titleEn: z.string().trim().max(60).optional(), category: z.string().trim().max(30).optional(), about: z.string().max(500).default(""), aboutRu: z.string().max(500).optional(),
    sizes: z.array(Size).min(1).max(5), regularUnitPrice: z.number().int().min(50).max(1_000_000), validDays: z.number().int().min(7).max(365),
    /** carry — көшіру барлық мекемеге міндетті, extend — қосымша мүмкіндік: панельде екеуі де жоқ. Ескі панельден келсе — қабылданады, келмесе сақталған мәні қалады */
    rules: z.object({ carry: z.boolean().optional(), extend: z.boolean().optional(), preorder: z.boolean(), branches: z.array(z.string().uuid()).nullable(),
      /** «Тек жоспар бойынша» (Патша, 2026-11-18): клиент тек алдын ала жазылу/жоспар арқылы қолданады; QR мен «қазір» тапсырыс жабық */
      planOnly: z.boolean().optional(),
      /** Бос сағат жеңілдігі (Патша, 2026-11-18): тек «Тек жоспар бойынша» ұсыныста — әйтпесе алынып тасталады */
      offPeak: OffPeak.nullable().optional(),
      /** Сату лимиті (Патша, 2026-11-18): айына неше пакет сатылады (әр айдың 1-інде жаңарады); бір адам айына неше пакет ала алады. null — шексіз */
      monthlyLimit: z.number().int().min(1).max(100_000).nullable().optional(),
      perUserLimit: z.number().int().min(1).max(100).nullable().optional(),
      /** Сатылым соңы (Патша, 2026-11-19): «2026-11-30» — сол күн қоса сатылады, кейін ұсыныс «аяқталды». null — мерзімсіз */
      saleUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      /** Бөліп төлеу (Патша, 2026-11-24, 11.4-құжат): мекеме қосады, қанша айға — өзі таңдайды (3/6/12/24). null не бос — өшірулі */
      installment: z.array(z.union([z.literal(3), z.literal(6), z.literal(12), z.literal(24)])).max(4).nullable().optional() }).transform((r) => {
      const { installment, ...rest } = r;
      const r1 = installment === undefined ? rest : { ...rest, installment: installment?.length ? [...new Set(installment)].sort((a, b) => a - b) : null };
      const x = r1.planOnly ? { ...r1, preorder: true } : r1;
      return x.planOnly && x.offPeak ? x : { ...x, offPeak: undefined };
    }),
    publish: z.boolean().default(false),
    /** Құрамы (екі тілде) және порциясы (Патша, 2026-11-18): «Лаваш, тауық еті, көкөніс…», «350 г» */
    composition: z.string().trim().max(300).optional(), compositionRu: z.string().trim().max(300).optional(),
    /** Пакетке кірмейтіні (Патша, 2026-12-28): ұсыныс бетінде ✕ белгісімен, әр жолы бөлек («Сироп кірмейді»). Құрамының да әр жолы ✓ болып шығады */
    excludes: z.string().trim().max(200).optional(), excludesRu: z.string().trim().max(200).optional(), excludesEn: z.string().trim().max(200).optional(),
    /** Ағылшынша мәтіндер (42-құжат, Патша 2026-12-24): бәрі міндетті емес; бос болса клиент орысшасын, ол да жоқ болса қазақшасын көреді */
    compositionEn: z.string().trim().max(300).optional(), aboutEn: z.string().max(500).optional(), packNameEn: z.string().trim().max(40).optional(),
    bonusEn: z.string().trim().max(80).optional(), perkEn: z.string().trim().max(80).optional(),
    /** Пакеттің маркетингтік атауы (Патша, 2026-11-18): «Түскі ас абонементі» — карточкада басты орында, тауар атауы астында. Міндетті емес, екі тілде */
    packName: z.string().trim().max(40).optional(), packNameRu: z.string().trim().max(40).optional(),
    /** Іздеу сөздері: 8-ге дейін, әрқайсысы 2–24 таңба (екі тілде араласа береді) */
    keywords: z.array(z.string().trim().min(2).max(24)).max(8).optional(),
    /** Мекеменің өз еркімен (Патша, 2026-11-19): пакетке қоса берілетін сыйлық («Әр донерге тегін шай») және пакет иесінің артықшылығы («Сусынға 20%») */
    bonus: z.string().trim().max(80).optional(), bonusRu: z.string().trim().max(80).optional(),
    perk: z.string().trim().max(80).optional(), perkRu: z.string().trim().max(80).optional(),
    portion: Portion.nullable().optional(),
    choices: z.array(Choice).max(3).nullable().optional()
      .refine((l) => !l || new Set(l.map((x) => x.key)).size === l.length, { message: "choice_keys_unique" }),
    photos: z.array(mediaUrlSchema(cfg)).max(6).default([]), // 1–6 сурет (Патша, 2026-12-06); карточкада біріншісі ғана (AUD-015)
  }).strict();
  /** Жеңілдік кемінде 10% (Figma «Ұсыныс: жеңілдік 10%-дан аз»): әр көлем бағасы бөлек алғандағы сомадан ≤ 90% */
  const lowDiscount = (sizes: { units: number; price: number }[], regular: number) => sizes.find((x) => x.price > Math.floor(x.units * regular * 0.9));
  // Жеңілдіктің жоғарғы шегі (Басқару → maxDiscount, әдепкі 30%): тым арзан пакетте мекеме клиенттің келмегенін қалайды (Патша, 2026-11-17)
  const bigDiscount = async (sizes: { units: number; price: number }[], regular: number) => {
    const max = (await getSettings(db)).maxDiscount;
    return sizes.some((x) => x.price < Math.ceil((x.units * regular * (100 - max)) / 100)) ? max : 0;
  };
  const bigErr = (c: Context<Env>, max: number) => c.json({ ok: false, error: "big_discount", max }, 409);
  /** Бос сағат бағасымен бірге жалпы жеңілдік offPeakMaxDiscount-тан (әдепкі 40%) аспауы керек */
  const bigOffPeak = async (sizes: { units: number; price: number }[], regular: number, w?: { pct: number } | null) => {
    if (!w) return 0;
    const max = (await getSettings(db)).offPeakMaxDiscount;
    return sizes.some((x) => offPeakPrice(x.price, w.pct) < Math.ceil((x.units * regular * (100 - max)) / 100)) ? max : 0;
  };
  /** Көп филиал: null — барлық филиал; массив берілсе кемі 1 белсенді өз филиалы болуы керек (бос массив null-ге айналмайды, AUD-034) */
  const ownBranches = async (venueId: string, ids: string[] | null): Promise<string[] | null | "empty"> => {
    if (ids === null) return null;
    if (!ids.length) return "empty";
    const ok = (await db.select({ id: branches.id }).from(branches).where(and(eq(branches.venueId, venueId), eq(branches.active, true), inArray(branches.id, ids)))).map((x) => x.id);
    return ok.length ? ok : "empty";
  };
  const slugOf = (t: string) => {
    const map: Record<string, string> = { а: "a", ә: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "i", к: "k", қ: "q", л: "l", м: "m", н: "n", ң: "n", о: "o", ө: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ұ: "u", ү: "u", ф: "f", х: "h", һ: "h", ц: "c", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "y", і: "i", ь: "", э: "e", ю: "yu", я: "ya" };
    const base = [...t.toLowerCase()].map((ch) => map[ch] ?? ch).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "offer";
    return `${base}-${randomInt(1000, 10000)}`;
  };
  // Medeo Басқару «Бизнес-ережелер → Модерация» қосулы болса — жаңа ұсыныс тексеруге түседі (Figma «Модерация кезегі»), әйтпесе бірден жарияланады
  const statusAfterPublish = async () => ((await getSettings(db)).moderation ? "review" as const : "active" as const);

  r.post("/venue/:venueId/offers", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const b = OfferBody.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const d = b.data; const sizes = [...d.sizes].sort((a, z) => a.units - z.units);
    if (longTitle(d)) return c.json({ ok: false, error: "title_long", max: TITLE_MAX }, 400);
    if (d.publish && lowDiscount(sizes, d.regularUnitPrice)) return c.json({ ok: false, error: "low_discount" }, 409);
    { const max = d.publish ? await bigDiscount(sizes, d.regularUnitPrice) : 0; if (max) return bigErr(c, max); }
    { const max = d.publish ? await bigOffPeak(sizes, d.regularUnitPrice, d.rules.offPeak) : 0; if (max) return c.json({ ok: false, error: "big_off_peak", max }, 409); }
    if (d.publish && !d.titleRu) return c.json({ ok: false, error: "title_ru_required" }, 400); // клиент орысша да көреді
    if (d.publish && d.about && !d.aboutRu) return c.json({ ok: false, error: "about_ru_required" }, 400);
    if (d.publish && d.composition && !d.compositionRu) return c.json({ ok: false, error: "composition_ru_required" }, 400);
    if (d.publish && d.excludes && !d.excludesRu) return c.json({ ok: false, error: "excludes_ru_required" }, 400);
    // Пакет атауы — бренд, аударылмайды (Патша, 2026-11-25): орысшасы міндетті емес, жоқ болса клиент орысша да осы атауды көреді
    if (d.publish && ((d.bonus && !d.bonusRu) || (d.perk && !d.perkRu))) return c.json({ ok: false, error: "extras_ru_required" }, 400);
    if (d.rules.saleUntil && d.rules.saleUntil < new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" })) return c.json({ ok: false, error: "sale_until_past" }, 400);
    const brs = await ownBranches(venueId, d.rules.branches);
    if (brs === "empty") return c.json({ ok: false, error: "branch_required" }, 400);
    const [v] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
    const [o] = await db.insert(offers).values({ venueId, slug: slugOf(d.title), title: `${d.title} · ${sizes[0].units} дана`, titleRu: d.titleRu ?? null, titleEn: d.titleEn || null, kind: v.kind, unitName: "дана", units: sizes[0].units, price: sizes[0].price,
      regularUnitPrice: d.regularUnitPrice, validDays: d.validDays, sizes: sizes.length > 1 ? sizes : null, details: { about: d.about, aboutRu: d.aboutRu ?? null, ...extraDetails(d) }, photos: d.photos, category: d.category || null, rules: { carry: true, extend: true, ...d.rules, branches: brs },
      status: d.publish ? await statusAfterPublish() : "draft" }).returning();
    if (o.status === "review") await notify?.adminModeration(o.id);
    return c.json({ ok: true, offer: { id: o.id, status: o.status } });
  });

  /** Панель жібермейтін ережелердің сақталған мәні (carry, extend, installment, pausedByVenue, pausedByAdmin) (#32.2, #32.5, #36) */
  const keptRules = (r: unknown) => {
    const x = (r ?? {}) as { carry?: boolean; extend?: boolean; installment?: number[] | null; pausedByVenue?: boolean; pausedByAdmin?: boolean };
    return { carry: x.carry ?? true, extend: x.extend ?? true, ...(x.installment !== undefined ? { installment: x.installment } : {}), ...(x.pausedByVenue ? { pausedByVenue: true } : {}), ...(x.pausedByAdmin ? { pausedByAdmin: true } : {}) };
  };
  r.put("/venue/:venueId/offers/:offerId", async (c) => {
    const venueId = c.req.param("venueId");
    const me = await guard(c, venueId, ["owner", "manager"]); if (!me) return deny(c);
    const b = OfferBody.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [cur] = await db.select().from(offers).where(and(eq(offers.id, c.req.param("offerId")), eq(offers.venueId, venueId))).limit(1);
    if (!cur) return c.json({ ok: false, error: "not_found" }, 404);
    const d = b.data; const sizes = [...d.sizes].sort((a, z) => a.units - z.units);
    if (longTitle(d, cur)) return c.json({ ok: false, error: "title_long", max: TITLE_MAX }, 400);
    const draft = cur.status === "draft";
    // Жарияланған ұсыныстың бағасын тек иесі «Бағаны өзгерту» арқылы өзгертеді (Figma «Рөлдер»)
    const keepSizes = !draft;
    if (d.publish && draft && lowDiscount(sizes, d.regularUnitPrice)) return c.json({ ok: false, error: "low_discount" }, 409);
    { const max = d.publish && draft ? await bigDiscount(sizes, d.regularUnitPrice) : 0; if (max) return bigErr(c, max); }
    // Бос сағат шегі әрқашан (жарияланған ұсыныста да): бағасы сақталған көлемдермен тексеріледі
    { const real = keepSizes ? ((cur.sizes as { units: number; price: number }[] | null) ?? [{ units: cur.units, price: cur.price }]) : sizes;
      const max = d.publish || !draft ? await bigOffPeak(real, keepSizes ? cur.regularUnitPrice : d.regularUnitPrice, d.rules.offPeak) : 0; if (max) return c.json({ ok: false, error: "big_off_peak", max }, 409); }
    const cd = (cur.details ?? {}) as { aboutRu?: string; composition?: string; compositionRu?: string; excludes?: string; excludesRu?: string; bonus?: string; bonusRu?: string; perk?: string; perkRu?: string };
    const compVal = d.composition !== undefined ? d.composition : cd.composition;
    const compRuVal = d.compositionRu !== undefined ? d.compositionRu : cd.compositionRu;
    const exclVal = d.excludes !== undefined ? d.excludes : cd.excludes;
    const exclRuVal = d.excludesRu !== undefined ? d.excludesRu : cd.excludesRu;
    const bonusVal = d.bonus !== undefined ? d.bonus : cd.bonus;
    const bonusRuVal = d.bonusRu !== undefined ? d.bonusRu : cd.bonusRu;
    const perkVal = d.perk !== undefined ? d.perk : cd.perk;
    const perkRuVal = d.perkRu !== undefined ? d.perkRu : cd.perkRu;
    if (d.publish && draft && !(d.titleRu ?? cur.titleRu)) return c.json({ ok: false, error: "title_ru_required" }, 400);
    if (d.publish && draft && d.about && !(d.aboutRu ?? cd.aboutRu)) return c.json({ ok: false, error: "about_ru_required" }, 400);
    if ((d.publish || !draft) && compVal && !compRuVal) return c.json({ ok: false, error: "composition_ru_required" }, 400);
    if ((d.publish || !draft) && exclVal && !exclRuVal) return c.json({ ok: false, error: "excludes_ru_required" }, 400);
    if ((d.publish || !draft) && ((bonusVal && !bonusRuVal) || (perkVal && !perkRuVal))) return c.json({ ok: false, error: "extras_ru_required" }, 400);
    if (d.rules.saleUntil && d.rules.saleUntil !== (cur.rules as { saleUntil?: string } | null)?.saleUntil && d.rules.saleUntil < new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" })) return c.json({ ok: false, error: "sale_until_past" }, 400);
    const brs = await ownBranches(venueId, d.rules.branches);
    if (brs === "empty") return c.json({ ok: false, error: "branch_required" }, 400);
    const next = d.publish && draft ? await statusAfterPublish() : cur.status;
    const unitName = cur.unitName || "дана";
    await db.update(offers).set({ title: `${d.title} · ${(keepSizes ? cur.units : sizes[0].units)} ${unitName}`, titleRu: d.titleRu ?? cur.titleRu, titleEn: d.titleEn === undefined ? cur.titleEn : d.titleEn || null, validDays: d.validDays, details: { ...(cur.details as object ?? {}), about: d.about, ...(d.aboutRu !== undefined ? { aboutRu: d.aboutRu } : {}), ...extraDetails(d) },
      category: d.category === undefined ? cur.category : d.category || null, rules: { ...keptRules(cur.rules), ...d.rules, branches: brs }, photos: d.photos, regularUnitPrice: keepSizes ? cur.regularUnitPrice : d.regularUnitPrice,
      ...(keepSizes ? {} : { units: sizes[0].units, price: sizes[0].price, sizes: sizes.length > 1 ? sizes : null }),
      ...(d.publish && draft ? { status: next, reviewNote: null } : {}) }).where(eq(offers.id, cur.id)); // түзетіп қайта жіберсе — ескерту өшеді
    if (d.publish && draft && next === "review") await notify?.adminModeration(cur.id);
    return c.json({ ok: true, status: next });
  });

  r.get("/venue/:venueId/offers/:offerId", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const [o] = await db.select().from(offers).where(and(eq(offers.id, c.req.param("offerId")), eq(offers.venueId, venueId))).limit(1);
    if (!o) return c.json({ ok: false, error: "not_found" }, 404);
    const st = (await db.execute(sql`select count(*)::int as sold, count(*) filter (where status = 'active' and valid_until > now())::int as active,
        coalesce(sum(units_total - units_left), 0)::int as used, coalesce(sum(price_paid), 0)::int as gross
      from app.packs where offer_id = ${o.id} and status not in ('pending_payment','refunded')`)).rows[0] as { sold: number; active: number; used: number; gross: number };
    const daily = (await db.execute(sql`select to_char(created_at at time zone 'Asia/Almaty', 'YYYY-MM-DD') as d, count(*)::int as n from app.packs
      where offer_id = ${o.id} and status not in ('pending_payment','refunded') and created_at >= ${DAY} - interval '13 days' group by 1`)).rows as { d: string; n: number }[];
    const key = (k: number) => new Date(Date.now() - k * 86400_000).toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
    const series = Array.from({ length: 7 }, (_, i) => ({ date: key(6 - i), n: daily.find((x) => x.d === key(6 - i))?.n ?? 0 }));
    const prev = Array.from({ length: 7 }, (_, i) => daily.find((x) => x.d === key(13 - i))?.n ?? 0).reduce((a, x) => a + x, 0);
    const now7 = series.reduce((a, x) => a + x.n, 0);
    const bySize = (await db.execute(sql`select units_total::int as units, count(*)::int as n from app.packs where offer_id = ${o.id} and status not in ('pending_payment','refunded') group by 1`)).rows as { units: number; n: number }[];
    const sizes = (o.sizes as { units: number; price: number }[] | null) ?? [{ units: o.units, price: o.price }];
    const all = sizes.some((x) => x.units === o.units) ? sizes : [{ units: o.units, price: o.price }, ...sizes];
    return c.json({ ok: true, offer: { id: o.id, slug: o.slug, title: o.title.split(" · ")[0], titleRu: o.titleRu, titleEn: o.titleEn ?? null, kind: o.kind, status: o.status, stoppedByAdmin: isAdminStopped(o), reviewNote: o.reviewNote, category: o.category, about: (o.details as { about?: string } | null)?.about ?? "", aboutRu: (o.details as { aboutRu?: string } | null)?.aboutRu ?? null,
      aboutEn: (o.details as { aboutEn?: string } | null)?.aboutEn ?? null,
      packName: (o.details as { packName?: string } | null)?.packName ?? "", packNameRu: (o.details as { packNameRu?: string } | null)?.packNameRu ?? "",
      ...Object.fromEntries((["bonus", "bonusRu", "bonusEn", "perk", "perkRu", "perkEn", "packNameEn", "compositionEn", "excludes", "excludesRu", "excludesEn"] as const).map((k) => [k, (o.details as Record<string, string | undefined> | null)?.[k] ?? ""])),
      keywords: (o.details as { keywords?: string[] } | null)?.keywords ?? [],
      choices: (o.details as { choices?: unknown[] } | null)?.choices ?? [],
      composition: (o.details as { composition?: string } | null)?.composition ?? "", compositionRu: (o.details as { compositionRu?: string } | null)?.compositionRu ?? "", portion: (o.details as { portion?: unknown } | null)?.portion ?? null,
      soldMonth: (await soldThisMonth(db, [o.id])).get(o.id) ?? 0,
      regularUnitPrice: o.regularUnitPrice, validDays: o.validDays, photos: o.photos, rules: o.rules ?? { carry: true, extend: true, preorder: true, branches: null },
      sizes: all.sort((a, z) => a.units - z.units).map((x) => ({ ...x, sold: bySize.find((y) => y.units === x.units)?.n ?? 0 })),
      stats: { ...st, revenue: share(st.gross, venueId), series, growth: prev ? Math.round(((now7 - prev) / prev) * 100) : null } } });
  });

  // Бағаны өзгерту (тек иесі): жаңа баға тек жаңа пакеттерге; 50%-дан көп түсірілсе — растау керек (Figma «Баға қатты түсірілді»)
  r.post("/venue/:venueId/offers/:offerId/price", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner"]))) return deny(c);
    const b = z.object({ units: z.number().int().min(1), price: z.number().int().min(100).max(10_000_000), confirmDrop: z.boolean().optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [o] = await db.select().from(offers).where(and(eq(offers.id, c.req.param("offerId")), eq(offers.venueId, venueId))).limit(1);
    if (!o) return c.json({ ok: false, error: "not_found" }, 404);
    const sizes = ((o.sizes as { units: number; price: number }[] | null) ?? [{ units: o.units, price: o.price }]).map((x) => ({ ...x }));
    const cur = sizes.find((x) => x.units === b.data.units) ?? (b.data.units === o.units ? { units: o.units, price: o.price } : null);
    if (!cur) return c.json({ ok: false, error: "not_found" }, 404);
    if (b.data.price < cur.price * 0.5 && !b.data.confirmDrop) return c.json({ ok: false, error: "big_drop", old: cur.price }, 409);
    if (lowDiscount([{ units: b.data.units, price: b.data.price }], o.regularUnitPrice)) return c.json({ ok: false, error: "low_discount" }, 409);
    { const max = await bigDiscount([{ units: b.data.units, price: b.data.price }], o.regularUnitPrice); if (max) return bigErr(c, max); }
    const offPeak = (o.rules as { offPeak?: { pct: number } | null } | null)?.offPeak ?? null;
    { const max = await bigOffPeak([{ units: b.data.units, price: b.data.price }], o.regularUnitPrice, offPeak); if (max) return c.json({ ok: false, error: "big_off_peak", max }, 409); }
    const next = sizes.map((x) => (x.units === b.data.units ? { ...x, price: b.data.price } : x));
    await db.update(offers).set({ sizes: o.sizes ? next : null, ...(b.data.units === o.units ? { price: b.data.price } : {}) }).where(eq(offers.id, o.id));
    if (b.data.price < cur.price * 0.7) await notify?.adminPriceDrop(o.id, cur.price, b.data.price); // Figma 18: 30%-дан артық түссе
    return c.json({ ok: true });
  });

  // Жобаны өшіру (тек жоба) не мұрағатқа жіберу
  r.post("/venue/:venueId/offers/:offerId/remove", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const [o] = await db.select().from(offers).where(and(eq(offers.id, c.req.param("offerId")), eq(offers.venueId, venueId))).limit(1);
    if (!o) return c.json({ ok: false, error: "not_found" }, 404);
    const sold = (await db.execute(sql`select count(*)::int as n from app.packs where offer_id = ${o.id}`)).rows[0] as { n: number };
    if (o.status === "draft" && !sold.n) await db.delete(offers).where(eq(offers.id, o.id));
    else if (o.status !== "ended") await db.update(offers).set({ status: "ended", endedAt: new Date() }).where(eq(offers.id, o.id)); // пакет иелеріне хабар — notify.tick
    return c.json({ ok: true });
  });

  // Сурет жүктеу (иесі мен басқарушы): денесі — суреттің өзі (image/jpeg|png|webp), ?kind=offer|logo|cover|gallery → ашық URL
  const media = mediaStore(cfg);
  r.post("/venue/:venueId/media", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const kind = (["offer", "logo", "cover", "gallery"].includes(c.req.query("kind") ?? "") ? c.req.query("kind") : "offer") as MediaKind;
    const len = Number(c.req.header("content-length") ?? 0);
    if (len > MAX_BYTES) return c.json({ ok: false, error: "too_large", codes: ["too_large"], message: photoMessage("too_large") }, 413);
    const type = (c.req.header("content-type") ?? "").split(";")[0];
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const fail = (e: MediaError) => c.json({ ok: false, error: e.code, codes: e.codes, ...(e.codes[0] ? { message: photoMessage(e.codes[0]) } : {}) }, e.status);
    try {
      // Логотип пен мұқаба: бұрынғыдай. Жазылым суреті (offer): ережелер бойынша тексеріледі (docs/photo-requirements.md)
      if (kind !== "offer") return c.json({ ok: true, url: await media.put(bytes, type, kind, `venues/${venueId}`) });
      const [v] = await db.select({ kind: venues.kind }).from(venues).where(eq(venues.id, venueId)).limit(1);
      if (!v) return deny(c);
      const q = (k: string) => c.req.query(k) === "1";
      if (!q("own") || !q("real") || (v.kind === "hair" && !q("consent"))) return fail(new MediaError("declare_needed", 422, ["declare_needed"]));
      const existing = (await db.select({ photos: offers.photos }).from(offers).where(eq(offers.venueId, venueId))).flatMap((r) => r.photos ?? []);
      const { url, result } = await media.putOffer(bytes, type, `venues/${venueId}`, {
        kind: v.kind, cover: q("cover"), existing, title: c.req.query("title")?.slice(0, 120) || undefined, category: c.req.query("category")?.slice(0, 60) || undefined,
      }, undefined, async (u, codes) => { await db.insert(photoReviews).values({ venueId, url: u, codes }); });
      return c.json({ ok: true, url, status: result.status, warnings: result.codes.map((code) => ({ code, ...photoMessage(code) })) });
    } catch (e) { if (e instanceof MediaError) return fail(e); throw e; }
  });

  // ── 07 · Филиалдар (Figma 14009:8007, 14019:*): тізім, өңдеу (24/7, апта күндері, мереке күндері), уақытша жабу ──
  const Hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
  const BranchBody = z.object({
    address: z.string().trim().min(3).max(120), is247: z.boolean(),
    days: z.array(z.object({ on: z.boolean(), open: Hm, close: Hm })).length(7),
    holidays: z.array(z.object({ name: z.string().trim().min(1).max(40), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), closed: z.boolean(), open: Hm.optional(), close: Hm.optional() })).max(30),
    // Картадағы орны (Патша, 2026-11-21): мекеме түйреуішпен өзі белгілейді — сыртқы карта қызметіне тәуелді емес. Қазақстан шекарасы шамамен.
    lat: z.number().min(40).max(56).optional(), lng: z.number().min(46).max(88).optional(),
    /** Бір уақытқа неше клиент (0060). null — әдепкі (шаштаразда 1, қалғанында шектеусіз); кілт келмесе — өзгермейді */
    slotCapacity: z.number().int().min(1).max(50).nullable().optional(),
  }).strict();
  const branchOf = async (venueId: string, id: string) => (await db.select().from(branches).where(and(eq(branches.id, id), eq(branches.venueId, venueId), eq(branches.active, true))).limit(1))[0];

  r.get("/venue/:venueId/branches", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const list = await db.select().from(branches).where(and(eq(branches.venueId, venueId), eq(branches.active, true))).orderBy(asc(branches.createdAt));
    const todayRows = (await db.execute(sql`
      select branch_id, count(*)::int as n from (
        select r.branch_id from app.redemptions r join app.branches b on b.id = r.branch_id
         where b.venue_id = ${venueId} and r.cancelled_at is null and r.created_at >= ${DAY}
        union all
        select od.branch_id from app.orders od join app.branches b on b.id = od.branch_id
         where b.venue_id = ${venueId} and od.status in ('done','missed') and coalesce(od.done_at, od.scheduled_at, od.created_at) >= ${DAY}
      ) u group by 1`)).rows as { branch_id: string; n: number }[];
    const todayByBr = new Map(todayRows.map((x) => [x.branch_id, x.n]));
    const todayTotal = todayRows.reduce((a, x) => a + x.n, 0);
    const staffN = (await db.execute(sql`select branch_id, count(*)::int as n from app.venue_staff where venue_id = ${venueId} and role = 'cashier' and status = 'active' group by 1`)).rows as { branch_id: string | null; n: number }[];
    const allCashiers = staffN.filter((x) => !x.branch_id).reduce((a, x) => a + x.n, 0);
    return c.json({ ok: true, today: todayTotal, branches: list.map((b) => ({
      id: b.id, address: b.address, lat: b.lat, lng: b.lng, is247: b.is247, hours: b.hours, holidays: b.holidays ?? [], closedUntil: b.closedUntil, closedReason: b.closedReason, slotCapacity: b.slotCapacity, status: branchStatus(b),
      today: todayByBr.get(b.id) ?? 0, cashiers: (staffN.find((x) => x.branch_id === b.id)?.n ?? 0) + allCashiers })) });
  });
  r.post("/venue/:venueId/branches", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner"]))) return deny(c);
    const b = z.object({ address: z.string().trim().min(3).max(120) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [x] = await db.insert(branches).values({ venueId, address: b.data.address, hours: { days: Array.from({ length: 7 }, () => ({ on: true, open: "09:00", close: "22:00" })) } }).returning();
    return c.json({ ok: true, id: x.id });
  });
  r.put("/venue/:venueId/branches/:id", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const b = BranchBody.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const br = await branchOf(venueId, c.req.param("id")); if (!br) return c.json({ ok: false, error: "not_found" }, 404);
    await db.update(branches).set({ address: b.data.address, is247: b.data.is247, hours: { days: b.data.days }, holidays: b.data.holidays, ...(b.data.lat != null && b.data.lng != null ? { lat: b.data.lat, lng: b.data.lng } : {}),
      ...(b.data.slotCapacity !== undefined ? { slotCapacity: b.data.slotCapacity } : {}) }).where(eq(branches.id, br.id));
    // Жаңа кестеде не мерекеде жабық уақытқа түскен жоспарлардың иелеріне хабар барады (orders.ts), ал қайта ашылғандары қалпына келеді (#12)
    const plans = await markClosedPlans(db, br.id, notify);
    await syncReopenedOrders(db, br.id, notify);
    return c.json({ ok: true, plans });
  });
  // Уақытша жабу (Figma «Уақытша жабу»): 1 сағат, 3 сағат, бүгін, ертеңге дейін; себебі
  r.post("/venue/:venueId/branches/:id/close", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const b = z.object({ for: z.enum(["1h", "3h", "today", "tomorrow"]), reason: z.string().max(40) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const br = await branchOf(venueId, c.req.param("id")); if (!br) return c.json({ ok: false, error: "not_found" }, 404);
    const until = b.data.for === "1h" ? sql`now() + interval '1 hour'` : b.data.for === "3h" ? sql`now() + interval '3 hours'` : b.data.for === "today" ? sql`${DAY} + interval '1 day'` : sql`${DAY} + interval '2 days'`;
    await db.execute(sql`update app.branches set closed_until = ${until}, closed_reason = ${b.data.reason} where id = ${br.id}`);
    return c.json({ ok: true, plans: await markClosedPlans(db, br.id, notify) });
  });
  r.post("/venue/:venueId/branches/:id/open", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const br = await branchOf(venueId, c.req.param("id")); if (!br) return c.json({ ok: false, error: "not_found" }, 404);
    await db.update(branches).set({ closedUntil: null, closedReason: null }).where(eq(branches.id, br.id));
    await syncReopenedOrders(db, br.id, notify);
    return c.json({ ok: true });
  });
  r.post("/venue/:venueId/branches/:id/remove", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner"]))) return deny(c);
    const br = await branchOf(venueId, c.req.param("id")); if (!br) return c.json({ ok: false, error: "not_found" }, 404);
    const n = (await db.execute(sql`select count(*)::int as n from app.branches where venue_id = ${venueId} and active`)).rows[0] as { n: number };
    if (n.n <= 1) return c.json({ ok: false, error: "last_branch" }, 409);
    // Осы филиалға ғана байланған белсенді / тоқтатылған / тексерудегі ұсыныс бар ма (A нұсқасы, #32.3, AUD-034)
    const activeIds = new Set(((await db.execute(sql`select id from app.branches where venue_id = ${venueId} and active and id <> ${br.id}`)).rows as { id: string }[]).map((r) => r.id));
    const vOffers = (await db.execute(sql`select id, title, status, rules from app.offers where venue_id = ${venueId}`)).rows as { id: string; title: string; status: string; rules: unknown }[];
    const exclusive = vOffers.filter((o) => {
      if (!["active", "paused", "review"].includes(o.status)) return false;
      const bs = (o.rules as { branches?: string[] | null } | null)?.branches;
      return Array.isArray(bs) && bs.includes(br.id) && !bs.some((id) => activeIds.has(id));
    });
    if (exclusive.length) return c.json({ ok: false, error: "branch_has_exclusive_offers", offers: exclusive.map((o) => o.title.split(" · ")[0]) }, 409);
    // Көп филиалды ұсыныстардан осы филиалды алып тастаймыз
    for (const o of vOffers) {
      const bs = (o.rules as { branches?: string[] | null } | null)?.branches;
      if (!Array.isArray(bs) || !bs.includes(br.id)) continue;
      const rest = bs.filter((id) => id !== br.id && activeIds.has(id));
      await db.execute(sql`update app.offers set rules = jsonb_set(coalesce(rules, '{}'::jsonb), '{branches}', ${rest.length ? sql`${JSON.stringify(rest)}::jsonb` : sql`'null'::jsonb`}) where id = ${o.id}`);
    }
    await db.update(branches).set({ active: false }).where(eq(branches.id, br.id)); // тарих сақталады — тек белсенді емес
    await db.execute(sql`update app.qr_sessions set cancelled_at = now() where branch_id = ${br.id} and redemption_id is null and cancelled_at is null`);
    await db.execute(sql`update app.venue_staff set branch_id = null where venue_id = ${venueId} and branch_id = ${br.id}`);
    await db.execute(sql`delete from app.staff_invites where venue_id = ${venueId} and branch_id = ${br.id}`);
    return c.json({ ok: true, plans: await markClosedPlans(db, br.id, notify) });
  });

  // ── 10 · Пікірлер (Figma 14011:9042, 9146, 9272) ──
  r.get("/venue/:venueId/reviews", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const f = c.req.query("filter") ?? "all";
    const all = (await db.execute(sql`select r.id, r.stars::int, case when jsonb_array_length(r.tags) > 0 then concat_ws(' — ', (select string_agg(x, ', ') from jsonb_array_elements_text(r.tags) x), r.text) else r.text end as text, r.reply, r.replied_at, r.created_at, u.first_name, u.last_name, o.title,
        (select b.address from app.redemptions rd join app.branches b on b.id = rd.branch_id where rd.pack_id = r.pack_id order by rd.created_at desc limit 1) as branch
      from app.ratings r join app.users u on u.id = r.user_id left join app.packs p on p.id = r.pack_id left join app.offers o on o.id = p.offer_id
      where r.venue_id = ${venueId} order by r.created_at desc limit 300`)).rows as { id: string; stars: number; text: string | null; reply: string | null; replied_at: Date | null; created_at: Date; first_name: string; last_name: string | null; title: string | null; branch: string | null }[];
    const dist = [5, 4, 3, 2, 1].map((st) => all.filter((x) => x.stars === st).length);
    const avg = all.length ? Math.round((all.reduce((a, x) => a + x.stars, 0) / all.length) * 10) / 10 : null;
    const items = all.filter((x) => (f === "noreply" ? !x.reply && x.text : f === "low" ? x.stars <= 3 : true)).slice(0, 100);
    return c.json({ ok: true, summary: { avg, count: all.length, dist, noReply: all.filter((x) => !x.reply && x.text).length },
      items: items.map((x) => ({ id: x.id, stars: x.stars, text: x.text, reply: x.reply, repliedAt: x.replied_at, at: x.created_at, customer: short(x.first_name, x.last_name), offer: x.title?.split(" · ")[0] ?? null, branch: x.branch })) });
  });
  r.post("/venue/:venueId/reviews/:id/reply", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const b = z.object({ text: z.string().trim().min(2).max(300) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const res = await db.execute(sql`update app.ratings set reply = ${b.data.text}, replied_at = now() where id = ${c.req.param("id")} and venue_id = ${venueId} returning id, user_id`);
    if (!res.rows.length) return c.json({ ok: false, error: "not_found" }, 404);
    const row = res.rows[0] as { id: string; user_id: string };
    await notify?.reviewReplied(venueId, row.user_id, b.data.text);
    return c.json({ ok: true });
  });

  // ── 12 · Мекеме профилі, баптаулар (Figma 14012:9193, 9260) ──
  r.get("/venue/:venueId/profile", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId))) return deny(c);
    const [v] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
    return c.json({ ok: true, profile: { name: v.name, about: v.about ?? "", logoUrl: v.logoUrl, coverUrl: v.coverUrl, gallery: v.gallery, tags: v.tags } });
  });
  const Url = mediaUrlSchema(cfg);
  r.put("/venue/:venueId/profile", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner"]))) return deny(c);
    const b = z.object({ about: z.string().trim().max(300), logoUrl: Url.nullable(), coverUrl: Url.nullable(), gallery: z.array(Url).max(9), tags: z.array(z.string().trim().min(1).max(20)).max(6) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    await db.update(venues).set(b.data).where(eq(venues.id, venueId));
    return c.json({ ok: true });
  });
  const Prefs = z.object({ newOrder: z.boolean().optional(), daily: z.boolean().optional(), newReview: z.boolean(), paymentSent: z.boolean(), orderFailed: z.boolean(), offerEnding: z.boolean(), pin: z.boolean() }).strict();
  const defPrefs = venuePrefDefaults;
  r.get("/venue/:venueId/prefs", async (c) => {
    const venueId = c.req.param("venueId");
    const me = await guard(c, venueId); if (!me) return deny(c);
    const [x] = await db.select({ p: venueStaff.prefs }).from(venueStaff).where(and(eq(venueStaff.venueId, venueId), eq(venueStaff.userId, c.get("user").id))).limit(1);
    return c.json({ ok: true, prefs: { ...defPrefs, ...((x?.p as object) ?? {}) } });
  });
  r.put("/venue/:venueId/prefs", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId))) return deny(c);
    const b = Prefs.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    await db.update(venueStaff).set({ prefs: b.data }).where(and(eq(venueStaff.venueId, venueId), eq(venueStaff.userId, c.get("user").id)));
    return c.json({ ok: true });
  });

  // ── 09 · Есеп (тек иесі) ─────────────────────────────────────
  r.get("/venue/:venueId/report", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner"]))) return deny(c);
    const period = c.req.query("period") === "month" ? "month" : c.req.query("period") === "all" ? "all" : "week";
    const dayKey = (d: Date) => new Date(d).toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
    const since = period === "all" ? sql`${DAY} - interval '365 days'` : sql`${DAY} - interval '29 days'`;
    const dayAgg = (await db.execute(sql`
      select to_char(at at time zone 'Asia/Almaty', 'YYYY-MM-DD') as day, count(*)::int as count, coalesce(sum(round(amount * (100 - fee_pct) / 100.0)), 0)::int as amount
      from (
        select r.created_at as at, r.amount::int as amount, r.fee_pct::int as fee_pct
          from app.redemptions r join app.branches b on b.id = r.branch_id
         where b.venue_id = ${venueId} and r.cancelled_at is null and r.created_at >= ${since}
        union all
        select coalesce(od.done_at, od.scheduled_at, od.created_at) as at, od.amount::int as amount, od.fee_pct::int as fee_pct
          from app.orders od join app.branches b on b.id = od.branch_id
         where b.venue_id = ${venueId} and od.status in ('done','missed') and coalesce(od.done_at, od.scheduled_at, od.created_at) >= ${since}
      ) u group by 1`)).rows as { day: string; count: number; amount: number }[];
    const byDay = new Map<string, { count: number; amount: number }>(dayAgg.map((x) => [x.day, { count: x.count, amount: x.amount }]));
    const now = Date.now();
    let bars: { label: string; amount: number }[];
    if (period === "week") bars = Array.from({ length: 7 }, (_, i) => { const d = new Date(now - (6 - i) * 86400_000); return { label: d.toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" }), amount: byDay.get(dayKey(d))?.amount ?? 0 }; });
    else if (period === "month") bars = Array.from({ length: 4 }, (_, i) => { let s = 0; for (let k = 0; k < 7; k++) s += byDay.get(dayKey(new Date(now - ((3 - i) * 7 + (6 - k)) * 86400_000)))?.amount ?? 0; return { label: `${i + 1}-апта`, amount: s }; });
    else { const m = new Map<string, number>(); for (const [k, v] of byDay) m.set(k.slice(0, 7), (m.get(k.slice(0, 7)) ?? 0) + v.amount);
      const [cy, cm] = dayKey(new Date()).split("-").map(Number);
      // AUD-030: period=all соңғы 12 айды толық көрсетеді (бұрын 6 ай ғана қосылатын)
      bars = Array.from({ length: 12 }, (_, i) => { const k = new Date(Date.UTC(cy, cm - 1 - (11 - i), 15)).toISOString().slice(0, 7); return { label: k, amount: m.get(k) ?? 0 }; }); }
    // Күн күйі — нақты аударым тіркелгенде ғана «Аударылды» (бұрын бәрі қатаң «Түсті» еді — мекемені адастыратын)
    const pays = await payoutsOf(db, venueId, 200);
    // Бірнеше алушы (франшиза): күн «аударылды» — филиалы бар әр алушыға сол күн аударылғанда ғана
    const groups = await balances(db, venueId);
    const keys = groups.filter((g) => g.branches.length).map((g) => g.payee?.id ?? null);
    const mainId = groups.find((g) => g.payee?.isMain)?.payee?.id ?? null;
    const days = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 14).map(([date, v]) => ({ date, ...v, status: dayPaid(date, pays, keys, mainId) ? "paid" as const : "pending" as const }));
    // Мекемеге алушының тек атауы мен шоттың соңғы 4 таңбасы көрінеді
    const payees = groups.length > 1 ? groups.map((g) => ({ name: g.payee?.legalName ?? null, iban4: g.payee?.iban?.slice(-4) ?? null, branches: g.branches.map((b) => b.address), earned: g.earned, paid: g.paid, due: g.due, paidThrough: g.paidThrough })) : [];
    // Өткен кезең (салыстыру үшін): апта — алдыңғы 7 күн, ай — алдыңғы 28 күн (графиктегі 4 аптамен бірдей ұзындық)
    const len = period === "week" ? 7 : 28, day0 = almatyDayStart();
    const prev = period === "all" ? null : await accrued(db, venueId, new Date(day0 - (2 * len - 1) * 86400_000), new Date(day0 - (len - 1) * 86400_000));
    const money = await balance(db, venueId);
    const total = period === "all" ? money.earned : bars.reduce((s, b) => s + b.amount, 0);
    return c.json({ ok: true, report: { today: byDay.get(dayKey(new Date()))?.amount ?? 0, total, prevTotal: prev, bars, days, feePct: feeFor(db, venueId, cfg.MEDEO_FEE_PCT),
      testMode: cfg.PAYMENTS_MODE === "test", money, payouts: pays.slice(0, 5), payees } });
  });

  // ── 09б · Талдау (тек иесі, Патша 2026-11-23): «Medeo маған не берді» — клиенттер, алдын ала ақша, ұсыныстар, жүктеме ──
  // Бүйір мәзір сандары және «жаңа тапсырыс» хабары (Figma 30 Sidebar: Ұсыныстар 6 · Тапсырыстар 3 · Пікірлер 3 · Шағымдар ● · Филиалдар 2 · Қызметкерлер 4).
  // Панель 15–30 секунд сайын сұрайды: GET /v1/venue/:id/pulse?since=<ISO> → { now, counts, newOrders } (since-тен кейінгі жаңа тапсырыстар — жарқылмен кіреді).
  // Кассир — тек өз филиалы және тапсырыстар (ақша/пікір санағысыз).
  r.get("/venue/:venueId/pulse", async (c) => {
    const venueId = c.req.param("venueId");
    const me = await guard(c, venueId); if (!me) return deny(c);
    const sinceRaw = c.req.query("since");
    const since = sinceRaw && !Number.isNaN(Date.parse(sinceRaw)) ? new Date(sinceRaw) : null;
    const br = me.branchId ? sql`and o.branch_id = ${me.branchId}` : sql``;
    const [k] = (await db.execute(sql`select
        (select count(*) from app.orders o join app.branches b on b.id = o.branch_id where b.venue_id = ${venueId} and o.status in ('sent', 'accepted', 'ready') ${br})::int as orders_open,
        (select count(*) from app.offers where venue_id = ${venueId} and status = 'active')::int as offers,
        (select count(*) from app.ratings where venue_id = ${venueId} and reply is null and coalesce(text, '') <> '' and created_at > now() - interval '30 days')::int as reviews_unanswered,
        (select count(*) from app.complaints where venue_id = ${venueId} and status = 'new')::int as complaints_new,
        (select count(*) from app.branches where venue_id = ${venueId} and active)::int as branches,
        (select count(*) from app.venue_staff where venue_id = ${venueId} and status = 'active')::int as staff`)).rows as Record<string, number>[];
    const fresh = since ? (await db.execute(sql`select o.id, o.no, o.type, o.scheduled_at, o.created_at, f.title, b.address
        from app.orders o join app.branches b on b.id = o.branch_id join app.packs p on p.id = o.pack_id join app.offers f on f.id = p.offer_id
        where b.venue_id = ${venueId} and o.created_at > ${since} and o.status = 'sent' ${br} order by o.created_at desc limit 20`)).rows as { id: string; no: number; type: string; scheduled_at: Date | null; created_at: Date; title: string; address: string }[] : [];
    const cashier = me.role === "cashier";
    c.header("Cache-Control", "no-store");
    return c.json({ ok: true, now: new Date().toISOString(),
      counts: cashier ? { ordersOpen: k.orders_open } : { ordersOpen: k.orders_open, offers: k.offers, reviewsUnanswered: k.reviews_unanswered, complaintsNew: k.complaints_new, branches: k.branches, staff: k.staff },
      newOrders: fresh.map((x) => ({ id: x.id, no: x.no, type: x.type, scheduledAt: x.scheduled_at, createdAt: x.created_at, title: x.title, address: x.address })) });
  });

  // Мекеме панелінің хабарламалар жәшігі (#27): audience = 'venue' (клиент жәшігінен бөлек)
  r.get("/venue/:venueId/inbox", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId))) return deny(c);
    const uid = c.get("user").id;
    const list = (await db.execute(sql`select id, text_kk, text_ru, text_en, start, url, read_at, created_at from app.user_inbox
      where user_id = ${uid} and audience = 'venue' and (venue_id = ${venueId} or venue_id is null) and hidden_at is null
      order by created_at desc limit 40`)).rows as { id: string; text_kk: string; text_ru: string; text_en: string | null; start: string | null; url: string | null; read_at: Date | null; created_at: Date }[];
    const [u] = (await db.execute(sql`select count(*)::int as n from app.user_inbox
      where user_id = ${uid} and audience = 'venue' and (venue_id = ${venueId} or venue_id is null) and hidden_at is null and read_at is null`)).rows as { n: number }[];
    return c.json({ ok: true, unread: u?.n ?? 0, items: list.map((x) => ({ id: x.id, kk: x.text_kk, ru: x.text_ru, en: x.text_en, start: x.start, url: x.url, read: Boolean(x.read_at), at: x.created_at })) });
  });
  r.post("/venue/:venueId/inbox/read", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId))) return deny(c);
    const uid = c.get("user").id;
    const b = z.object({ id: z.string().uuid().optional() }).strict().safeParse(await c.req.json().catch(() => ({})));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    if (b.data.id) await db.execute(sql`update app.user_inbox set read_at = coalesce(read_at, now()) where id = ${b.data.id} and user_id = ${uid} and audience = 'venue'`);
    else await db.execute(sql`update app.user_inbox set read_at = now() where user_id = ${uid} and audience = 'venue' and (venue_id = ${venueId} or venue_id is null) and read_at is null`);
    return c.json({ ok: true });
  });

  // «Excel-ге жүктеу» (Figma 33): қолдану тарихы CSV (UTF-8 BOM — Excel кириллицаны дұрыс ашады). Тек иесі мен менеджері.
  r.get("/venue/:venueId/history.csv", async (c) => {
    const venueId = c.req.param("venueId");
    const me = await guard(c, venueId, ["owner", "manager"]); if (!me) return deny(c);
    const days = Math.min(92, Math.max(1, Number(c.req.query("days") ?? 30)));
    const rawBranch = c.req.query("branch");
    if (!me.branchId && rawBranch && !isUuid(rawBranch)) return c.json({ ok: false, error: "bad_request" }, 400);
    const rows = await uses(venueId, sql`${DAY} - (${days - 1} * interval '1 day')`, me.branchId ?? (rawBranch || null), 20000);
    // Мәтін = + - @ (не таб/CR) белгісінен басталса, Excel оны формула ретінде орындайды (CSV injection) — алдына ' қоямыз. Сандар өзгермейді.
    const esc = (v: unknown) => { let t = v == null ? "" : String(v); if (typeof v === "string" && /^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",;\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const at = (d: Date) => new Date(d).toLocaleString("sv-SE", { timeZone: "Asia/Almaty" }).slice(0, 16);
    const head = ["Уақыты / Время", "Тәсілі / Способ", "Тапсырыс № / Заказ №", "Ұсыныс / Предложение", "Бірлік / Ед.", "Клиент", "Филиал", "Сома, ₸ / Сумма, ₸", "Комиссия, %", "Мекемеге, ₸ / Заведению, ₸", "Күйі / Статус"];
    const lines = rows.map((x) => [at(x.at), x.kind === "scan" ? "QR" : "Тапсырыс / Заказ", x.order_no ?? "", x.title, x.units, short(x.first_name, x.last_name), x.address,
      x.amount ?? "", x.fee_pct ?? "", x.cancelled_at ? 0 : payout(x), x.cancelled_at ? "Болдырылмады / Отменено" : "Расталды / Подтверждено"].map(esc).join(";"));
    const body = "\uFEFF" + [head.join(";"), ...lines].join("\r\n");
    return c.body(body, 200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="medeo-history-${days}d.csv"`, "Cache-Control": "no-store" });
  });

  // «Мекемені уақытша тоқтату» (Figma 38): жаңа сатылым тоқтайды (белсенді ұсыныстар → paused, белгісімен), сатылған пакеттер жарамды.
  // Қайта қосқанда — тек осылай тоқтатылғандары оралады (мекеме өзі бұрын тоқтатқандары тоқтаулы қалады). Тек иесі.
  r.post("/venue/:venueId/pause", async (c) => {
    const venueId = c.req.param("venueId");
    const me = await guard(c, venueId, ["owner"]); if (!me) return deny(c);
    const b = z.object({ on: z.boolean() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const res = b.data.on
      ? await db.execute(sql`update app.offers set status = 'paused', rules = coalesce(rules, '{}'::jsonb) || '{"pausedByVenue": true}'::jsonb
          where venue_id = ${venueId} and status = 'active' returning id`)
      : await db.execute(sql`update app.offers set status = 'active', rules = rules - 'pausedByVenue'
          where venue_id = ${venueId} and status = 'paused' and (rules->>'pausedByVenue')::boolean is true
            and coalesce((rules->>'pausedByAdmin')::boolean, false) is false
            and coalesce(review_note->>'field', '') <> 'stopped' returning id`);
    return c.json({ ok: true, paused: b.data.on, offers: res.rows.length });
  });

  r.get("/venue/:venueId/insights", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner"]))) return deny(c);
    const period = c.req.query("period") === "month" ? "month" : c.req.query("period") === "all" ? "all" : "week";
    const len = period === "week" ? 7 : period === "month" ? 30 : 365;
    const from = sql`${DAY} - (${len - 1} * interval '1 day')`, prevFrom = sql`${DAY} - (${2 * len - 1} * interval '1 day')`;
    const fee = feeFor(db, venueId, cfg.MEDEO_FEE_PCT);
    const sold = sql.raw(`p.status not in ('pending_payment','refunded') and p.source <> 'carry' and p.price_paid > 0`);
    const left = leftValueSql("p");
    const one = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows[0] as T;
    const all = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];
    const x = await one<{ buyers: number; buyers_prev: number; new_b: number; new_prev: number; visitors: number; visitors_prev: number; ever: number; repeaters: number;
        packs: number; packs_prev: number; prepaid: number; prepaid_prev: number; liability: number; units_left: number; active: number; expired_units: number; expired_value: number;
        rating: number | null; reviews: number; rating_period: number | null; reviews_period: number }>(sql`
      with vp as (select p.*, o.venue_id from app.packs p join app.offers o on o.id = p.offer_id where o.venue_id = ${venueId}),
      firsts as (select user_id, min(created_at) as first_at from vp p where ${sold} group by user_id),
      used as (select p.user_id, r.created_at from app.redemptions r join app.packs p on p.id = r.pack_id join app.branches b on b.id = r.branch_id where b.venue_id = ${venueId} and r.cancelled_at is null
               union all select od.user_id, coalesce(od.done_at, od.scheduled_at, od.created_at) as created_at from app.orders od join app.branches b on b.id = od.branch_id where b.venue_id = ${venueId} and od.status in ('done','missed'))
      select
        (select count(distinct user_id) from vp p where ${sold} and p.created_at >= ${from})::int as buyers,
        (select count(distinct user_id) from vp p where ${sold} and p.created_at >= ${prevFrom} and p.created_at < ${from})::int as buyers_prev,
        (select count(*) from firsts where first_at >= ${from})::int as new_b,
        (select count(*) from firsts where first_at >= ${prevFrom} and first_at < ${from})::int as new_prev,
        (select count(distinct user_id) from used where created_at >= ${from})::int as visitors,
        (select count(distinct user_id) from used where created_at >= ${prevFrom} and created_at < ${from})::int as visitors_prev,
        (select count(*) from firsts)::int as ever,
        (select count(*) from (select user_id from vp p where ${sold} group by user_id having count(*) >= 2) q)::int as repeaters,
        (select count(*) from vp p where ${sold} and p.created_at >= ${from})::int as packs,
        (select count(*) from vp p where ${sold} and p.created_at >= ${prevFrom} and p.created_at < ${from})::int as packs_prev,
        (select coalesce(sum(p.price_paid), 0) from vp p where ${sold} and p.created_at >= ${from})::int as prepaid,
        (select coalesce(sum(p.price_paid), 0) from vp p where ${sold} and p.created_at >= ${prevFrom} and p.created_at < ${from})::int as prepaid_prev,
        (select coalesce(sum(${left}), 0) from vp p where p.status = 'active' and p.valid_until > now())::int as liability,
        (select coalesce(sum(p.units_left), 0) from vp p where p.status = 'active' and p.valid_until > now())::int as units_left,
        (select count(*) from vp p where p.status = 'active' and p.valid_until > now() and p.units_left > 0)::int as active,
        ((select coalesce(sum(b.units), 0) from app.bonuses b join vp p on p.id = b.pack_id where b.created_at >= ${from})
          + (select coalesce(-sum(e.units_delta), 0) from app.pack_events e join vp p on p.id = e.pack_id where e.type = 'burn' and e.created_at >= ${from}))::int as expired_units,
        ((select coalesce(sum(b.amount), 0) from app.bonuses b join vp p on p.id = b.pack_id where b.created_at >= ${from})
          + (select coalesce(sum((e.meta->>'value')::int), 0) from app.pack_events e join vp p on p.id = e.pack_id where e.type = 'burn' and e.created_at >= ${from}))::int as expired_value,
        (select rating from app.venues where id = ${venueId})::float as rating,
        (select reviews_count from app.venues where id = ${venueId})::int as reviews,
        (select avg(stars) from app.ratings rt where rt.venue_id = ${venueId} and rt.created_at >= ${from})::float as rating_period,
        (select count(*) from app.ratings rt where rt.venue_id = ${venueId} and rt.created_at >= ${from})::int as reviews_period`);
    const offersRows = await all<{ id: string; title: string; title_ru: string | null; packs: number; prepaid: number; units_sold: number; units_used: number; buyers: number; repeaters: number; uses: number }>(sql`
      select o.id, split_part(o.title, ' · ', 1) as title, o.title_ru,
        count(p.id) filter (where ${sold} and p.created_at >= ${from})::int as packs,
        coalesce(sum(p.price_paid) filter (where ${sold} and p.created_at >= ${from}), 0)::int as prepaid,
        coalesce(sum(p.units_total) filter (where ${sold}), 0)::int as units_sold,
        coalesce(sum(p.units_total - p.units_left) filter (where ${sold}), 0)::int as units_used,
        count(distinct p.user_id) filter (where ${sold})::int as buyers,
        (select count(*) from (select p2.user_id from app.packs p2 where p2.offer_id = o.id and p2.status not in ('pending_payment','refunded') and p2.source <> 'carry' and p2.price_paid > 0 group by p2.user_id having count(*) >= 2) q)::int as repeaters,
        ((select count(*) from app.redemptions r join app.packs p3 on p3.id = r.pack_id where p3.offer_id = o.id and r.cancelled_at is null and r.created_at >= ${from})
         + (select count(*) from app.orders od join app.packs p4 on p4.id = od.pack_id where p4.offer_id = o.id and od.status in ('done','missed') and coalesce(od.done_at, od.scheduled_at, od.created_at) >= ${from}))::int as uses
      from app.offers o left join app.packs p on p.offer_id = o.id
      where o.venue_id = ${venueId} and o.status in ('active','paused','ended')
      group by o.id, o.title, o.title_ru order by prepaid desc, packs desc limit 30`);
    const load = await all<{ dow: number; h: number; n: number }>(sql`
      select extract(isodow from t at time zone 'Asia/Almaty')::int as dow, extract(hour from t at time zone 'Asia/Almaty')::int as h, count(*)::int as n from (
        select r.created_at as t from app.redemptions r join app.branches b on b.id = r.branch_id where b.venue_id = ${venueId} and r.cancelled_at is null and r.created_at >= ${from}
        union all select coalesce(od.done_at, od.scheduled_at, od.created_at) from app.orders od join app.branches b on b.id = od.branch_id where b.venue_id = ${venueId} and od.status in ('done','missed') and coalesce(od.done_at, od.scheduled_at, od.created_at) >= ${from}) u
      group by 1, 2`);
    const hours = Array.from({ length: 24 }, (_, h) => load.filter((l) => l.h === h).reduce((s, l) => s + l.n, 0));
    const weekdays = Array.from({ length: 7 }, (_, d) => load.filter((l) => l.dow === d + 1).reduce((s, l) => s + l.n, 0));
    /** Апта күні × сағат торы (Figma 31 «Жүктеме · сағат бойынша», 34 «Жүктеме»): grid[0..6 = Дс..Жс][0..23] */
    const grid = Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, (_, h) => load.find((l) => l.dow === d + 1 && l.h === h)?.n ?? 0));
    const share = (v: number) => Math.round((v * (100 - fee)) / 100);
    const pctOf = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);
    return c.json({ ok: true, insights: { period, days: len, feePct: fee,
      customers: { buyers: x.buyers, buyersPrev: period === "all" ? null : x.buyers_prev, newBuyers: x.new_b, newPrev: period === "all" ? null : x.new_prev,
        returning: Math.max(0, x.buyers - x.new_b), visitors: x.visitors, visitorsPrev: period === "all" ? null : x.visitors_prev,
        everBuyers: x.ever, repeatRate: pctOf(x.repeaters, x.ever) },
      money: { packs: x.packs, packsPrev: period === "all" ? null : x.packs_prev, prepaid: share(x.prepaid), prepaidPrev: period === "all" ? null : share(x.prepaid_prev),
        liability: share(x.liability), unitsLeft: x.units_left, activePacks: x.active, expiredUnits: x.expired_units, expiredValue: share(x.expired_value) },
      rating: { all: x.rating, reviews: x.reviews, period: x.rating_period == null ? null : Math.round(x.rating_period * 10) / 10, periodReviews: x.reviews_period },
      offers: offersRows.map((o) => ({ id: o.id, title: o.title, packs: o.packs, prepaid: share(o.prepaid), uses: o.uses,
        utilization: pctOf(o.units_used, o.units_sold), repeatRate: pctOf(o.repeaters, o.buyers) })),
      load: { hours, weekdays, grid, total: hours.reduce((a, b) => a + b, 0) }, tips: insightTips(grid, offersRows) } });
  });

  // ── 05 · Кассир: QR сеансы ───────────────────────────────────
  const MakeQr = z.object({ branchId: z.string().uuid(), offerId: z.string().uuid(), units: z.number().int().min(1).max(20), extra: z.number().int().min(0).max(1_000_000).default(0) }).strict();
  r.post("/venue/qr", async (c) => {
    const b = MakeQr.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [row] = await db.select({ b: branches, v: venues }).from(branches).innerJoin(venues, eq(branches.venueId, venues.id)).where(eq(branches.id, b.data.branchId)).limit(1);
    if (!row || !row.b.active || row.v.status === "closed") return c.json({ ok: false, error: "not_found" }, 404);
    const br = row.b;
    const me = await guard(c, br.venueId);
    if (!me || (me.branchId && me.branchId !== br.id)) return deny(c);
    const [of] = await db.select().from(offers).where(and(eq(offers.id, b.data.offerId), eq(offers.venueId, br.venueId))).limit(1);
    if (!of) return c.json({ ok: false, error: "offer_not_found" }, 404);
    const allowedBr = (of.rules as { branches?: string[] | null } | null)?.branches;
    if (Array.isArray(allowedBr) && allowedBr.length > 0 && !allowedBr.includes(br.id)) return c.json({ ok: false, error: "other_branch" }, 409);
    const bs = branchStatus(br);
    if (!bs.open) return c.json({ ok: false, error: "branch_closed", status: bs }, 409); // жұмыс уақытынан тыс QR жоқ
    const code = await freeCode();
    const codeExp = new Date(Date.now() + CODE_MS);
    const [s] = await db.insert(qrSessions).values({ code, codeExp, branchId: br.id, offerId: of.id, units: b.data.units, extra: b.data.extra, createdBy: c.get("user").id, expiresAt: new Date(Date.now() + SESSION_MS) }).returning();
    return c.json({ ok: true, session: { id: s.id, code, codeExp, expiresAt: s.expiresAt, ...qrAt(s.id, codeExp) } });
  });

  /** 4 таңбалы код: қазір жарамды (30 с) не соңғы 15 с ауысқан (prevCode) басқа сеанста жоқ болуы керек */
  async function freeCode() {
    const cutoff = new Date(Date.now() - 15_000);
    let code = "";
    for (let i = 0; i < 12; i++) {
      code = String(randomInt(0, 10000)).padStart(4, "0");
      const [taken] = await db.select({ id: qrSessions.id }).from(qrSessions)
        .where(and(
          sql`((${qrSessions.code} = ${code} and ${qrSessions.codeExp} > ${cutoff}) or (${qrSessions.prevCode} = ${code} and ${qrSessions.prevCodeExp} > ${cutoff}))`,
        )).limit(1);
      if (!taken) break;
    }
    return code;
  }
  /** QR суретінің мерзімі кодпен бірдей: екеуі бірге жаңарады */
  const qrAt = (id: string, codeExp: Date) => makeSessionQr(signKey(cfg), id, Math.floor(codeExp.getTime() / 1000) - 30);

  // Кассир экраны әр 2 с сұрайды: жаңа QR суреті (30 с) + күйі (күтілуде / төленді / мерзімі өтті)
  r.get("/venue/qr/:id", async (c) => {
    const [x] = await db.select({ s: qrSessions, b: branches, v: venues }).from(qrSessions).innerJoin(branches, eq(qrSessions.branchId, branches.id)).innerJoin(venues, eq(branches.venueId, venues.id)).where(eq(qrSessions.id, c.req.param("id"))).limit(1);
    const me = x ? await guard(c, x.b.venueId) : null;
    if (!x || !me || (me.branchId && me.branchId !== x.b.id)) return c.json({ ok: false, error: "not_found" }, 404);
    if (x.s.redemptionId) {
      const res = await db.execute(sql`select r.id, r.units, r.created_at, r.cancelled_at, o.title, r.amount::int as amount, r.fee_pct::int as fee_pct, round(p.value_total::numeric / p.units_total)::int as unit_price, p.units_left, p.units_total, u.first_name, u.last_name,
          (select no from app.receipts rc where rc.internal->>'redemptionId' = r.id::text limit 1) as receipt_no, (select id from app.receipts rc where rc.internal->>'redemptionId' = r.id::text limit 1) as receipt_id
        from app.redemptions r join app.packs p on p.id = r.pack_id join app.offers o on o.id = p.offer_id join app.users u on u.id = p.user_id where r.id = ${x.s.redemptionId}`);
      const d = res.rows[0] as { id: string; units: number; created_at: Date; cancelled_at: Date | null; title: string; unit_price: number; amount: number; fee_pct: number; units_left: number; units_total: number; first_name: string; last_name: string | null; receipt_no: number | null; receipt_id: string | null };
      const isCashier = me.role === "cashier";
      return c.json({ ok: true, status: "paid", paid: { redemptionId: d.id, customer: short(d.first_name, d.last_name), title: d.title.split(" · ")[0], units: d.units, left: d.units_left, total: d.units_total,
        ...(isCashier ? {} : { amount: d.amount, venueAmount: payout(d) }), extra: x.s.extra, at: d.created_at, ref: d.receipt_no ? "MD-" + d.receipt_no : null, receiptId: d.receipt_id, cancelled: Boolean(d.cancelled_at) } });
    }
    if (x.s.cancelledAt) return c.json({ ok: true, status: "cancelled" });
    if (x.s.expiresAt.getTime() < Date.now()) return c.json({ ok: true, status: "expired" });
    if (!x.b.active || x.v.status === "closed" || !branchStatus(x.b).open) {
      return c.json({ ok: true, status: "expired", reason: "branch_closed" });
    }
    let { code, codeExp } = x.s;
    if (codeExp.getTime() <= Date.now() + 1000) { // 30 с өтті — жаңа код пен QR, ескісін 15 с буферге сақтаймыз (#14)
      const nextCode = await freeCode();
      const nextExp = new Date(Date.now() + CODE_MS);
      const prevExp = new Date(Math.max(x.s.codeExp.getTime(), Date.now()));
      const [up] = await db.update(qrSessions).set({ code: nextCode, codeExp: nextExp, prevCode: x.s.code, prevCodeExp: prevExp })
        .where(and(eq(qrSessions.id, x.s.id), eq(qrSessions.code, x.s.code)))
        .returning({ code: qrSessions.code, codeExp: qrSessions.codeExp });
      if (up) { code = up.code; codeExp = up.codeExp; }
      else {
        const [cur] = await db.select({ code: qrSessions.code, codeExp: qrSessions.codeExp }).from(qrSessions).where(eq(qrSessions.id, x.s.id)).limit(1);
        if (cur) { code = cur.code; codeExp = cur.codeExp; }
      }
    }
    const [of] = x.s.offerId ? await db.select().from(offers).where(eq(offers.id, x.s.offerId)).limit(1) : [];
    // Кассирге баға көрсетілмейді (Патша, 2026-11-17) — тек пакет пен бірлік
    return c.json({ ok: true, status: "waiting", code, codeExp, expiresAt: x.s.expiresAt, units: x.s.units, extra: x.s.extra,
      title: of ? of.title.split(" · ")[0] : null, unitName: of?.unitName ?? null, ...qrAt(x.s.id, codeExp) });
  });
  r.post("/venue/qr/:id/cancel", async (c) => {
    const [x] = await db.select({ s: qrSessions, b: branches }).from(qrSessions).innerJoin(branches, eq(qrSessions.branchId, branches.id)).where(eq(qrSessions.id, c.req.param("id"))).limit(1);
    const me = x ? await guard(c, x.b.venueId) : null;
    if (!x || !me || (me.branchId && me.branchId !== x.b.id)) return c.json({ ok: false, error: "not_found" }, 404);
    await db.update(qrSessions).set({ cancelledAt: new Date() }).where(and(eq(qrSessions.id, x.s.id), isNull(qrSessions.redemptionId)));
    return c.json({ ok: true });
  });

  // Сынақ режимі ғана: өзіңді мекеменің иесі қылу (телефоннан сынау үшін). Нақты режимде 404.
  r.post("/venue/dev-join", async (c) => {
    if (!devToolsFor(cfg, c.get("user").telegramId)) return c.json({ ok: false, error: "disabled" }, 404);
    const b = z.object({ venueSlug: z.string().min(1).max(64), leave: z.boolean().optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [v] = await db.select().from(venues).where(eq(venues.slug, b.data.venueSlug)).limit(1);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    const userId = c.get("user").id;
    if (b.data.leave) await db.delete(venueStaff).where(and(eq(venueStaff.venueId, v.id), eq(venueStaff.userId, userId)));
    else await db.insert(venueStaff).values({ venueId: v.id, userId, role: "owner" }).onConflictDoUpdate({ target: [venueStaff.venueId, venueStaff.userId], set: { role: "owner", branchId: null, status: "active" } });
    return c.json({ ok: true, venue: v.name });
  });

  void packs; void redemptions;
  return r;
}


const DOW = { kk: ["Дүйсенбі", "Сейсенбі", "Сәрсенбі", "Бейсенбі", "Жұма", "Сенбі", "Жексенбі"], ru: ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"] };
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
/** «Medeo кеңесі» (Figma 34): дерекке негізделген 3 кеңеске дейін, екі тілде. Ереже қарапайым әрі түсінікті — мекеме неге екенін көреді. */
export function insightTips(grid: number[][], offers: { title: string; title_ru?: string | null; packs: number; units_sold: number; units_used: number }[]) {
  const tips: { kind: "offpeak" | "bigger" | "refresh"; kk: string; ru: string }[] = [];
  const total = grid.flat().reduce((a, b) => a + b, 0);
  if (total >= 30) {
    // Жұмыс уақыты (10–21) ішіндегі ең бос 2 сағаттық терезе, ең көп жүктемелі терезенің 25%-ынан аз болса
    let best: { d: number; h: number; n: number } | null = null, peak = 0;
    for (let d = 0; d < 7; d++) for (let h = 10; h < 21; h++) { const n = grid[d][h] + grid[d][h + 1]; peak = Math.max(peak, n); if (!best || n < best.n) best = { d, h, n }; }
    if (best && peak > 0 && best.n <= peak * 0.25) tips.push({ kind: "offpeak",
      kk: `${DOW.kk[best.d]} ${hh(best.h)}–${hh(best.h + 2)} бос тұр — «Тек бос сағатта» ұсынысын қосыңыз (жеңілдікпен).`,
      ru: `${DOW.ru[best.d]} ${hh(best.h)}–${hh(best.h + 2)} пустует — добавьте предложение «Только в свободные часы» (со скидкой).` });
  }
  const nm = (o: { title: string }) => o.title.split(" · ")[0];
  const nmRu = (o: { title: string; title_ru?: string | null }) => o.title_ru || nm(o);
  const pct = (o: { units_sold: number; units_used: number }) => (o.units_sold > 0 ? Math.round((o.units_used / o.units_sold) * 100) : 0);
  const big = offers.filter((o) => o.packs >= 5 && pct(o) >= 80).sort((a, b) => pct(b) - pct(a))[0];
  if (big) tips.push({ kind: "bigger",
    kk: `«${nm(big)}» бірліктерінің ${pct(big)}%-ы қолданылады — тұрақты клиенттерге үлкенірек көлем қосыңыз.`,
    ru: `${pct(big)}% единиц «${nmRu(big)}» списываются — добавьте объём побольше для постоянных клиентов.` });
  const top = Math.max(0, ...offers.map((o) => o.packs));
  const low = top >= 10 ? offers.filter((o) => o.packs < top * 0.15).sort((a, b) => a.packs - b.packs)[0] : undefined;
  if (low) tips.push({ kind: "refresh",
    kk: `«${nm(low)}» ${low.packs} рет қана сатылды — суретін жаңартыңыз не бағасын қайта қараңыз.`,
    ru: `«${nmRu(low)}» продан всего ${low.packs} раз — обновите фото или пересмотрите цену.` });
  return tips.slice(0, 3);
}
