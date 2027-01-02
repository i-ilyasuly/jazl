// Мекеме панелінің ортақ көмекшілері: рөлдер, қолдану тарихы, комиссия есебі.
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

export type Role = "owner" | "manager" | "cashier";
export const INVITE_MS = 24 * 3600_000;
export const SESSION_MS = 10 * 60_000;
export const CODE_MS = 30_000;
export const CANCEL_MS = 10 * 60_000;
export const DAY = sql`(date_trunc('day', now() at time zone 'Asia/Almaty') at time zone 'Asia/Almaty')`;
export const short = (f: string, l: string | null) => (l ? `${f} ${l.slice(0, 1)}.` : f);

export interface UseRow { id: string; kind: "scan" | "order"; at: Date; units: number; unit_price: number; amount: number; fee_pct: number; cancelled_at: Date | null; title: string; slug: string; first_name: string; last_name: string | null;
  branch_id: string; address: string; order_no: number | null; cashier_id: string | null; left: number; total: number }

/** Ең кіші пакет (Starter): бірлік саны — бұдан аз көлемді ұсыныс жарияланбайды (бұрынғы ұсыныстар өзгермейді) */
export const MIN_PACK_UNITS = 3;

export function makeVenueCtx(cfg: Config, db: Db, notify?: Notifier) {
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

  return { cfg, db, notify, share, payout, roleIn, guard, deny, uses, useDto, feeInfo };
}
export type VenueCtx = ReturnType<typeof makeVenueCtx>;
