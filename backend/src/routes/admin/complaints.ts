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

export function registerAdminComplaintRoutes(r: Hono<Env>, ctx: AdminCtx) {
  const { cfg, db, notify, isAdmin, token, tokenOk, rows, log, checkPin, pinFail, danger, feeExpr, salesIn } = ctx;
  // ── 08 · Шағымдар ──────────────────────────────────────────────
  // new — мекеме әлі жауап бермеген; review — мекеме қайтармаған (Medeo қайта қарай алады); done — шешілген
  r.get("/admin/complaints", async (c) => {
    const tab = c.req.query("tab") ?? "new"; const venueId = c.req.query("venue") ?? "";
    const s = await getSettings(db);
    const adminDecided = sql`exists (select 1 from app.admins a where a.user_id = c.decided_by)`;
    const cond = tab === "new" ? sql`c.status = 'new'` : tab === "review" ? sql`c.status = 'rejected' and not ${adminDecided} and c.decided_at > now() - interval '14 days'` : sql`(c.status = 'refunded' or (c.status = 'rejected' and (${adminDecided} or c.decided_at <= now() - interval '14 days')))`;
    const list = await rows<Row>(sql`select c.id, c.status, c.reason, c.created_at, c.decided_at, u.first_name, u.last_name, o.title, v.name as venue,
        (select count(*) from app.complaints c2 where c2.created_at <= c.created_at)::int as no
      from app.complaints c join app.users u on u.id = c.user_id join app.packs p on p.id = c.pack_id join app.offers o on o.id = p.offer_id join app.venues v on v.id = c.venue_id
      where ${cond} and (${venueId} = '' or c.venue_id::text = ${venueId}) order by c.created_at ${tab === "done" ? sql`desc` : sql`asc`} limit 100`);
    const [n] = await rows<{ fresh: number; review: number; avg_min: number | null }>(sql`select count(*) filter (where c.status = 'new')::int as fresh,
        count(*) filter (where c.status = 'rejected' and not ${adminDecided} and c.decided_at > now() - interval '14 days')::int as review,
        (avg(extract(epoch from (c.decided_at - c.created_at)) / 60) filter (where c.decided_at is not null))::int as avg_min from app.complaints c`);
    // AUD-035: redemptions (cancelled_at is null) + orders (done/missed) екеуі де саналады
    const [rep] = await rows<{ n: number }>(sql`select count(*)::int as n from (select c.venue_id from app.complaints c where c.created_at > now() - interval '30 days' group by c.venue_id
        having count(*) * 100.0 / greatest(1,
          (select count(*) from app.redemptions r join app.branches b on b.id = r.branch_id where b.venue_id = c.venue_id and r.cancelled_at is null and r.created_at > now() - interval '30 days')
          + (select count(*) from app.orders od join app.branches b on b.id = od.branch_id where b.venue_id = c.venue_id and od.status in ('done','missed') and coalesce(od.done_at, od.scheduled_at, od.created_at) > now() - interval '30 days')
        ) > 5) t`);
    return c.json({ ok: true, complaintHours: s.complaintHours, counts: { new: n.fresh, review: n.review, avgMin: n.avg_min, repeat: rep.n }, complaints: list.map((x) => {
      const due = new Date(new Date(x.created_at as string).getTime() + s.complaintHours * 3600_000);
      return { id: x.id, no: x.no, status: x.status, reason: x.reason, at: x.created_at, customer: short(String(x.first_name), x.last_name as string | null), offer: head(String(x.title)), venue: x.venue, hoursLeft: Math.round((due.getTime() - Date.now()) / 3600_000) };
    }) });
  });
  // Сурет тексеру кезегі (Патша, 2026-12-06): Gemini күмәнданған суреттер. Сурет бұған дейін де қолданылады; «Алып тастау» ұсыныстардан да шығарады.
  r.get("/admin/photo-reviews", async (c) => {
    const tab = c.req.query("tab") === "done" ? "done" : "pending";
    const list = await rows<Row>(sql`select p.id, p.url, p.codes, p.status, p.created_at, p.decided_at, v.id as venue_id, v.name as venue, v.kind,
        (select o.title from app.offers o where o.venue_id = p.venue_id and p.url = any(o.photos) limit 1) as offer
      from app.photo_reviews p left join app.venues v on v.id = p.venue_id
      where ${tab === "pending" ? sql`p.status = 'pending'` : sql`p.status <> 'pending'`} order by p.created_at ${tab === "pending" ? sql`asc` : sql`desc`} limit 100`);
    const [n] = await rows<{ pending: number }>(sql`select count(*)::int as pending from app.photo_reviews where status = 'pending'`);
    return c.json({ ok: true, counts: { pending: n.pending }, photos: list.map((x) => ({
      id: x.id, url: x.url, status: x.status, at: x.created_at, decidedAt: x.decided_at, venueId: x.venue_id, venue: x.venue, kind: x.kind, offer: x.offer ? head(String(x.offer)) : null,
      reasons: (x.codes as string[]).map((code) => ({ code, ...photoMessage(code as PhotoCode) })),
    })) });
  });
  r.post("/admin/photo-reviews/:id/decide", async (c) => {
    const b = z.object({ action: z.enum(["approve", "remove"]) }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const id = c.req.param("id");
    const stopReason = "Соңғы сурет модерацияда алынып тасталды. Жаңа сурет жүктеп, қайта жіберіңіз";
    const done = await db.transaction(async (tx) => {
      const x = (await tx.execute(sql`select id, url, venue_id, status from app.photo_reviews where id = ${id} for update`)).rows[0] as { id: string; url: string; venue_id: string | null; status: string } | undefined;
      if (!x) return { status: "not_found" as const, pausedIds: [] as string[] };
      if (x.status !== "pending") return { status: "already_decided" as const, pausedIds: [] as string[] };
      const pausedIds: string[] = [];
      if (b.data.action === "remove" && x.venue_id) {
        const updated = (await tx.execute(sql`update app.offers set photos = array_remove(photos, ${x.url}) where venue_id = ${x.venue_id} and ${x.url} = any(photos) returning id, status, coalesce(cardinality(photos), 0)::int as left`)).rows as { id: string; status: string; left: number }[];
        // AUD-037: суретсіз қалған белсенді ұсыныс каталогта бос қалмасын — paused күйіне түсіреміз
        for (const u of updated) {
          if (u.status === "active" && u.left === 0) {
            await tx.execute(sql`update app.offers set status = 'paused', rules = coalesce(rules, '{}'::jsonb) - 'pausedByVenue' || '{"pausedByAdmin": true}'::jsonb, review_note = ${JSON.stringify({ text: stopReason, field: "photo", at: new Date() })}::jsonb where id = ${u.id}`);
            pausedIds.push(u.id);
          }
        }
      }
      await tx.execute(sql`update app.photo_reviews set status = ${b.data.action === "approve" ? "approved" : "removed"}, decided_at = now() where id = ${id}`);
      return { status: "ok" as const, pausedIds };
    });
    if (done.status === "not_found") return c.json({ ok: false, error: "not_found" }, 404);
    if (done.status === "already_decided") return c.json({ ok: false, error: "already_decided" }, 409);
    for (const oid of done.pausedIds) await notify?.offerReviewed(oid, "stopped", stopReason);
    await log(c, b.data.action === "approve" ? "Сурет мақұлданды" : "Сурет алынып тасталды", `№${id.slice(0, 6)}`, ...(done.pausedIds.length ? [{ pausedOffers: done.pausedIds }] : []));
    return c.json({ ok: true, pausedOffers: done.pausedIds.length });
  });
  r.get("/admin/complaints/:id", async (c) => {
    const [x] = await rows<Row>(sql`select c.*, u.first_name, u.last_name, o.title, v.name as venue,
        coalesce(r.created_at, od.done_at, od.scheduled_at, od.created_at) as used_at,
        coalesce(r.units, case when od.id is not null then 1 else null end) as used_units,
        cu.first_name as cashier, cu.last_name as cashier_last,
        (select count(*) from app.packs p2 where p2.user_id = c.user_id and p2.status <> 'pending_payment')::int as client_packs,
        (select count(*) from app.complaints c3 where c3.user_id = c.user_id)::int as client_complaints,
        (select count(*) from app.complaints c2 where c2.created_at <= c.created_at)::int as no,
        exists (select 1 from app.admins a where a.user_id = c.decided_by) as by_admin,
        coalesce(r.amount / greatest(r.units, 1), od.amount, round(p.value_total::numeric / p.units_total))::int as unit_price
      from app.complaints c join app.users u on u.id = c.user_id join app.packs p on p.id = c.pack_id join app.offers o on o.id = p.offer_id join app.venues v on v.id = c.venue_id
      left join app.redemptions r on r.id = c.redemption_id left join app.orders od on od.id = c.order_id left join app.users cu on cu.id = r.cashier_id where c.id = ${c.req.param("id")}`);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    return c.json({ ok: true, complaint: { id: x.id, no: x.no, status: x.status, reason: x.reason, text: x.text, reply: x.reply, byAdmin: x.by_admin, at: x.created_at, decidedAt: x.decided_at,
      customer: short(String(x.first_name), x.last_name as string | null), userId: x.user_id, clientPacks: x.client_packs, firstComplaint: Number(x.client_complaints) <= 1, packId: x.pack_id,
      offer: head(String(x.title)), venue: x.venue, venueId: x.venue_id, usedAt: x.used_at, units: x.used_units ?? 1, cashier: x.cashier ? short(String(x.cashier), x.cashier_last as string | null) : null,
      amount: Number(x.unit_price) * Number(x.used_units ?? 1) } });
  });
  // Шешім (Figma «Шешім»): client — бірлік оралады (мекеме есебінен), venue — жабылады, partial — бірлік оралады, шығынды платформа көтереді
  r.post("/admin/complaints/:id/decide", async (c) => {
    const b = z.object({ side: z.enum(["client", "venue", "partial"]), reply: z.string().trim().min(3).max(400) }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const id = c.req.param("id"); const by = c.get("user").id;
    let returned = 0;
    let packId: string | undefined;
    if (b.data.side === "partial") {
      const out = await db.transaction(async (tx) => {
        const x = (await tx.execute(sql`select id, status, pack_id from app.complaints where id = ${id} for update`)).rows[0] as { id: string; status: string; pack_id: string } | undefined;
        if (!x || !["new", "rejected"].includes(x.status)) return { ok: false as const, error: "already_decided" };
        const pk = (await tx.execute(sql`select id, status, units_left, units_total, valid_until, renewed_to from app.packs where id = ${x.pack_id} for update`)).rows[0] as { id: string; status: string; units_left: number; units_total: number; valid_until: Date; renewed_to: string | null } | undefined;
        if (!pk) return { ok: false as const, error: "pack_closed" };
        if (pk.status === "refunding") return { ok: false as const, error: "pack_refunding" };
        if (["refunded", "pending_payment", "gifted"].includes(pk.status) || pk.renewed_to != null) return { ok: false as const, error: "pack_closed" };
        if (pk.units_left >= pk.units_total) return { ok: false as const, error: "pack_full" };
        await tx.execute(sql`update app.packs set
            units_left = least(units_total, units_left + 1),
            status = case when status in ('used','expired') or valid_until <= now() then 'active' else status end,
            valid_until = case when status = 'expired' or valid_until <= now() then greatest(valid_until, now()) + interval '7 days' else valid_until end
          where id = ${x.pack_id}`);
        await tx.execute(sql`insert into app.pack_events (pack_id, type, units_delta, meta) values (${x.pack_id}, 'complaint_refund', 1, ${JSON.stringify({ complaintId: id, by, via: "admin", platform: true })}::jsonb)`);
        await tx.execute(sql`update app.complaints set status = 'refunded', reply = ${b.data.reply}, decided_by = ${by}, decided_at = now() where id = ${id}`);
        return { ok: true as const, packId: x.pack_id };
      });
      if (!out.ok) return c.json({ ok: false, error: out.error }, 409);
      returned = 1;
      packId = out.packId;
    } else {
      const out = await decideComplaint(db, id, b.data.side === "client" ? "refund" : "reject", b.data.reply, by, undefined, true);
      if (out.status !== 200) return c.json({ ok: false, error: out.error }, out.status);
      returned = out.returned;
      packId = out.packId;
    }
    await log(c, "Шағым шешілді", `№${id.slice(0, 6)} · ${{ client: "клиент пайдасына", venue: "мекеме пайдасына", partial: "жартылай" }[b.data.side]}`, { complaintId: id, side: b.data.side });
    await notify?.complaintDone(id, returned);
    if (returned > 0 && packId) void onPackChanged(packId);
    return c.json({ ok: true, returned });
  });

}
