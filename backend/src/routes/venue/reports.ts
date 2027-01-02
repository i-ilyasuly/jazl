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

export function registerVenueReportRoutes(r: Hono<Env>, ctx: VenueCtx) {
  const { cfg, db, notify, share, payout, roleIn, guard, deny, uses, useDto, feeInfo } = ctx;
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
