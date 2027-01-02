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

export function registerVenueDashboardRoutes(r: Hono<Env>, ctx: VenueCtx) {
  const { cfg, db, notify, share, payout, roleIn, guard, deny, uses, useDto, feeInfo } = ctx;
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

}
