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

export function registerAdminPulseRoutes(r: Hono<Env>, ctx: AdminCtx) {
  const { cfg, db, notify, isAdmin, token, tokenOk, rows, log, checkPin, pinFail, danger, feeExpr, salesIn } = ctx;
  // ── 02 · Пульс ──────────────────────────────────────────────────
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

}
