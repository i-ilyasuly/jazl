import { AiError, aiEnabled, suggestCategory } from "../../services/ai.js";
import { hmac, safeEqual, sigOk, signKey, verifyKeys } from "../../core/secret.js";
import { randomInt } from "node:crypto";
import { Hono, type Context } from "hono";
import { and, asc, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../../app.js";
import { devToolsFor, type Config } from "../../core/config.js";
import type { Db } from "../../db/client.js";
import type { Notifier } from "../../notify/index.js";
import { venuePrefDefaults } from "../../notify/index.js";
import { feeFor, getSettings } from "../../core/settings.js";
import { OffPeak, offPeakPrice } from "../../services/offpeak.js";
import { limitsOf, soldThisMonth } from "../../services/limits.js";
import { branches, offers, packs, photoReviews, qrSessions, redemptions, staffInvites, users, venueStaff, venues } from "../../db/schema.js";
import { makeSessionQr } from "../../services/qr.js";
import { accrued, almatyDayStart, balance, balances, dayPaid, payoutsOf } from "../../services/venueMoney.js";
import { leftValueSql } from "../../services/value.js";
import { branchStatus } from "../../core/hours.js";
import { markClosedPlans, syncReopenedOrders } from "../../services/orders.js";
import { MAX_BYTES, MediaError, mediaStore, type MediaKind } from "../../services/media.js";
import { photoMessage } from "../../services/photoMessages.js";
import { inviteUrl } from "../../core/links.js";
import { isUuid, mediaUrlSchema } from "../../core/validate.js";

import { type VenueCtx, type Role, type UseRow, INVITE_MS, SESSION_MS, CODE_MS, CANCEL_MS, DAY, short, MIN_PACK_UNITS } from "./helpers.js";

export function registerVenueStaffRoutes(r: Hono<Env>, ctx: VenueCtx) {
  const { cfg, db, notify, share, payout, roleIn, guard, deny, uses, useDto, feeInfo } = ctx;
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

}
