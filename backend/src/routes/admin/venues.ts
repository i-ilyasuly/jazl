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

export function registerAdminVenueRoutes(r: Hono<Env>, ctx: AdminCtx) {
  const { cfg, db, notify, isAdmin, token, tokenOk, rows, log, checkPin, pinFail, danger, feeExpr, salesIn } = ctx;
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

}
