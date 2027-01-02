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

export function registerVenueBranchRoutes(r: Hono<Env>, ctx: VenueCtx) {
  const { cfg, db, notify, share, payout, roleIn, guard, deny, uses, useDto, feeInfo } = ctx;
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

}
