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

export function registerVenueCashierRoutes(r: Hono<Env>, ctx: VenueCtx) {
  const { cfg, db, notify, share, payout, roleIn, guard, deny, uses, useDto, feeInfo } = ctx;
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
}
