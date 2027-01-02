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

import { type AdminCtx, type Row, PAYABLE, TOKEN_TTL, LOCK_MIN, short, head, kindName, almatyMidnight, periodOf, growth, hashPin, pinLen, pinOk, adminSig, adminSigOk, checkPinDb, weakPin, Pin } from "./helpers.js";

export function registerAdminPackRoutes(r: Hono<Env>, ctx: AdminCtx) {
  const { cfg, db, notify, isAdmin, token, tokenOk, rows, log, checkPin, pinFail, danger, feeExpr, salesIn } = ctx;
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

}
