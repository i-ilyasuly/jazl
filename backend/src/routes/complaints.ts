// Figma «16»: клиенттің шағымы → мекеме қайтарады не қайтармайды (24 сағат); мерзімі өткен пакеттер (3 күн күту, сосын клиентке бонус).
import { Hono } from "hono";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../app.js";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import type { Notifier } from "../notify/index.js";
import { getSettings } from "../core/settings.js";
import { CARRY_DAYS } from "../services/rebuy.js";
import { leftValueSql } from "../services/value.js";
import { pruneUnusedPackRating } from "../services/venueScore.js";
import { complaints, offers, packEvents, packs, redemptions, venueStaff } from "../db/schema.js";
import { onPackChanged } from "../bot/packCard.js";
import { isUuid } from "../core/validate.js";

const short = (f: string, l: string | null) => (l ? `${f} ${l.slice(0, 1)}.` : f);
const pgCode = (e: unknown) => (e as { code?: string; cause?: { code?: string } } | null)?.code ?? (e as { cause?: { code?: string } } | null)?.cause?.code;

export function complaintRoutes(cfg: Config, db: Db, notify?: Notifier) {
  const r = new Hono<Env>();
  const staffOk = async (userId: string, venueId: string, roles = ["owner", "manager"]) => {
    if (!isUuid(venueId)) return false;
    const [x] = await db.select({ role: venueStaff.role, status: venueStaff.status }).from(venueStaff).where(and(eq(venueStaff.userId, userId), eq(venueStaff.venueId, venueId))).limit(1);
    return Boolean(x && x.status === "active" && roles.includes(x.role));
  };

  // Клиент: пакет бойынша шағым (соңғы 7 күндегі қолданумен байланысады)
  const New = z.object({ packId: z.string().uuid(), reason: z.string().max(40).optional(), text: z.string().trim().min(5).max(500) }).strict();
  r.post("/complaints", async (c) => {
    const b = New.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const user = c.get("user");
    const s = await getSettings(db);
    let out:
      | { status: 404 | 409; error: string }
      | { status: 200; id: string; complaintStatus: string; extended: number; paused: boolean; venueId: string; who: number };
    try {
      out = await db.transaction(async (tx) => {
        const [p] = (await tx.execute(sql`select p.id, p.status, p.units_left, o.venue_id
          from app.packs p join app.offers o on o.id = p.offer_id
          where p.id = ${b.data.packId} and p.user_id = ${user.id} for update of p`)).rows as
          { id: string; status: string; units_left: number; venue_id: string }[];
        if (!p) return { status: 404 as const, error: "not_found" };
        if (!["active", "used", "expired"].includes(p.status)) return { status: 409 as const, error: "pack_not_paid" };
        const open = await tx.select({ id: complaints.id }).from(complaints).where(and(eq(complaints.packId, p.id), eq(complaints.status, "new"))).limit(1);
        if (open.length) return { status: 409 as const, error: "already_open" };
        const [rd] = await tx.select({ id: redemptions.id, createdAt: redemptions.createdAt }).from(redemptions).where(and(eq(redemptions.packId, p.id), sql`${redemptions.cancelledAt} is null`, sql`${redemptions.createdAt} > now() - interval '7 days'`)).orderBy(desc(redemptions.createdAt)).limit(1);
        const [ord] = (await tx.execute(sql`select id, coalesce(done_at, scheduled_at, created_at) as at from app.orders
          where pack_id = ${p.id} and status in ('done', 'missed') and coalesce(done_at, scheduled_at, created_at) > now() - interval '7 days'
          order by coalesce(done_at, scheduled_at, created_at) desc limit 1`)).rows as { id: string; at: Date }[];
        const refused = b.data.reason === "refused";
        const rdAt = rd ? new Date(rd.createdAt).getTime() : 0;
        const ordAt = ord ? new Date(ord.at).getTime() : 0;
        const pickOrder = !refused && Boolean(ord && ordAt >= rdAt);
        const [x] = await tx.insert(complaints).values({ userId: user.id, venueId: p.venue_id, packId: p.id, redemptionId: refused || pickOrder ? null : rd?.id ?? null, orderId: pickOrder ? ord!.id : null, reason: b.data.reason ?? null, text: b.data.text }).returning();
        // «Мекеме қабылдамады» (жабық болды / орын бермеді): клиент кінәлі емес — пакет мерзімі бірден 7 күнге ұзарады (бір пакетке ең көбі 2 рет).
        // 30 күнде осындай шағым s.refusedPauseAt түрлі клиенттен түссе — мекеменің жаңа сатуы автоматты тоқтатылады (Басқару қайта қоса алады).
        let extended = 0; let paused = false; let who = 0;
        if (refused) {
          const [{ n }] = (await tx.execute(sql`select count(*)::int as n from app.pack_events where pack_id = ${p.id} and type = 'refused_extend'`)).rows as { n: number }[];
          if (n < 2 && Number(p.units_left) > 0 && ["active", "expired"].includes(p.status)) {
            await tx.execute(sql`update app.packs set valid_until = greatest(valid_until, now()) + interval '7 days', status = 'active' where id = ${p.id} and units_left > 0`);
            await tx.insert(packEvents).values({ packId: p.id, type: "refused_extend", unitsDelta: 0, meta: { complaintId: x.id, days: 7 } });
            extended = 7;
          }
          [{ users: who }] = (await tx.execute(sql`select count(distinct c.user_id)::int as users from app.complaints c join app.packs p2 on p2.id = c.pack_id where c.venue_id = ${p.venue_id} and c.reason = 'refused'
            and p2.status in ('active','used','expired') and c.created_at > now() - interval '30 days' and not (c.status = 'rejected' and exists (select 1 from app.admins a where a.user_id = c.decided_by))`)).rows as { users: number }[];
          if (who >= s.refusedPauseAt) {
            const res = await tx.execute(sql`update app.venues set status = 'paused' where id = ${p.venue_id} and status = 'active'`);
            if (res.rowCount) paused = true;
          }
        }
        return { status: 200 as const, id: x.id, complaintStatus: x.status, extended, paused, venueId: p.venue_id, who };
      });
    } catch (e) {
      if (pgCode(e) === "23505") return c.json({ ok: false, error: "already_open" }, 409);
      throw e;
    }
    if (out.status !== 200) return c.json({ ok: false, error: out.error }, out.status);
    if (out.paused) {
      await notify?.adminAutoPause(out.venueId, out.who);
      await notify?.venueStatus(out.venueId, true, `30 күнде ${out.who} клиент «мекеме қабылдамады» деп шағымданды. Medeo тексергенше жаңа сату тоқтатылды`);
    }
    await notify?.complaint(out.id, s.complaintHours);
    await notify?.adminComplaint(out.id, s.complaintHours);
    return c.json({ ok: true, complaint: { id: out.id, status: out.complaintStatus }, extended: out.extended, venuePaused: out.paused, complaintHours: s.complaintHours });
  });

  // Мекеме: шағымдар тізімі
  r.get("/venue/:venueId/complaints", async (c) => {
    const venueId = c.req.param("venueId");
    if (!isUuid(venueId)) return c.json({ ok: false, error: "not_found" }, 404);
    if (!(await staffOk(c.get("user").id, venueId))) return c.json({ ok: false, error: "forbidden" }, 403);
    const s = await getSettings(db);
    const rows = (await db.execute(sql`select c.id, c.status, c.text, c.reason, c.reply, c.created_at, c.decided_at, u.first_name, u.last_name, o.title,
        coalesce(r.created_at, od.done_at, od.scheduled_at, od.created_at) as used_at,
        coalesce(r.units, case when od.id is not null then 1 else null end) as used_units,
        coalesce(r.amount / greatest(r.units, 1), od.amount, round(p.value_total::numeric / p.units_total))::int as unit_price
      from app.complaints c join app.users u on u.id = c.user_id join app.packs p on p.id = c.pack_id join app.offers o on o.id = p.offer_id
      left join app.redemptions r on r.id = c.redemption_id left join app.orders od on od.id = c.order_id where c.venue_id = ${venueId} order by (c.status = 'new') desc, c.created_at desc limit 100`)).rows as {
        id: string; status: string; text: string; reason: string | null; reply: string | null; created_at: Date; decided_at: Date | null; first_name: string; last_name: string | null; title: string; used_at: Date | null; used_units: number | null; unit_price: number }[];
    return c.json({ ok: true, complaintHours: s.complaintHours, complaints: rows.map((x) => ({ id: x.id, status: x.status, text: x.text, reason: x.reason, reply: x.reply, at: x.created_at, decidedAt: x.decided_at,
      customer: short(x.first_name, x.last_name), offer: x.title.split(" · ")[0], usedAt: x.used_at, units: x.used_units ?? 1, amount: x.unit_price * (x.used_units ?? 1),
      dueAt: new Date(new Date(x.created_at).getTime() + s.complaintHours * 3600_000) })) });
  });

  // Мекеме: қайтару (бірлік пакетке оралады) не қайтармау (жауабымен)
  const Resolve = z.object({ action: z.enum(["refund", "reject"]), reply: z.string().trim().max(300).default("") }).strict();
  r.post("/venue/:venueId/complaints/:id/resolve", async (c) => {
    const venueId = c.req.param("venueId"); const cid = c.req.param("id"); const staff = c.get("user");
    if (!isUuid(venueId) || !isUuid(cid)) return c.json({ ok: false, error: "not_found" }, 404);
    if (!(await staffOk(staff.id, venueId))) return c.json({ ok: false, error: "forbidden" }, 403);
    const b = Resolve.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    if (b.data.action === "reject" && b.data.reply.length < 3) return c.json({ ok: false, error: "reply_required" }, 400);
    const out = await decideComplaint(db, cid, b.data.action, b.data.reply, staff.id, venueId);
    if (out.status !== 200) return c.json({ ok: false, error: out.error }, out.status);
    await notify?.complaintDone(cid, out.returned);
    if (out.returned > 0 && out.packId) void onPackChanged(out.packId);
    return c.json({ ok: true, returned: out.returned });
  });

  // Мерзімі өткен пакеттер: 3 күн күту (клиент қайта алса — қалғаны көшеді), сосын пакет сатылғандағы шартына қарай:
  // бірлік күйеді («burn» оқиғасы) не қалған сома КЛИЕНТКЕ бонус болып қайтады. Бонус өшірулі болса (features.bonus) екеуі де «күйді» деп көрінеді.
  // Мекемеге күйген ақшадан үлес жоқ (Патша, 2026-11-17): мекеме тек көрсеткен қызметі үшін алады — клиентке кедергі жасаудан пайда жоқ.
  r.get("/venue/:venueId/expired", async (c) => {
    const venueId = c.req.param("venueId");
    if (!isUuid(venueId)) return c.json({ ok: false, error: "not_found" }, 404);
    if (!(await staffOk(c.get("user").id, venueId))) return c.json({ ok: false, error: "forbidden" }, 403);
    const s = await getSettings(db); const grace = s.graceDays;
    const rows = (await db.execute(sql`select p.id, coalesce(b.units, bu.units, p.units_left)::int as left, p.valid_until, round(p.value_total::numeric / p.units_total)::int as unit_price, coalesce(b.amount, bu.value)::int as bonus_amount, ${leftValueSql()} as left_value, p.bonus_scope as scope, bu.units is not null as burned, o.title, u.first_name, u.last_name,
        exists (select 1 from app.pack_events e where e.pack_id = p.id and e.type = 'carry_out') as carried, b.id is not null as bonus
      from app.packs p join app.offers o on o.id = p.offer_id join app.users u on u.id = p.user_id left join app.bonuses b on b.pack_id = p.id
        left join lateral (select -sum(e.units_delta)::int as units, sum((e.meta->>'value')::int)::int as value from app.pack_events e where e.pack_id = p.id and e.type = 'burn' having count(*) > 0) bu on true
      where o.venue_id = ${venueId} and p.valid_until < now() and p.valid_until > now() - interval '60 days' and p.status in ('active','expired','used')
        and (p.units_left > 0 or b.id is not null or bu.units is not null or exists (select 1 from app.pack_events e where e.pack_id = p.id and e.type = 'carry_out'))
      order by p.valid_until desc limit 100`)).rows as { id: string; left: number; valid_until: Date; unit_price: number; title: string; first_name: string; last_name: string | null; carried: boolean; bonus: boolean; bonus_amount: number | null; left_value: number; scope: string; burned: boolean }[];
    const now = Date.now();
    const items = rows.map((x) => {
      const graceEnd = new Date(x.valid_until).getTime() + (x.scope === "none" ? Math.max(grace, CARRY_DAYS) : grace) * 86400_000;
      const over = x.scope === "none" || !s.features.bonus ? "burned" : "bonus";
      const state = x.burned ? "burned" : x.carried ? "carried" : x.bonus || graceEnd <= now ? over : "waiting";
      return { id: x.id, title: x.title.split(" · ")[0], customer: short(x.first_name, x.last_name), units: x.left, expiredAt: x.valid_until, state,
        daysLeft: Math.max(0, Math.ceil((graceEnd - now) / 86400_000)), amount: x.bonus_amount ?? x.left_value };
    });
    // Күйгендері — бөлек тізімде (burned): бұрынғы беттер items ішінен тек waiting, bonus, carried күйлерін таниды, беймәлім күй келсе бет ашылмай қалар еді
    const month = new Date(`${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" }).slice(0, 7)}-01T00:00:00+05:00`);
    const waiting = items.filter((x) => x.state === "waiting");
    const since = (st: string) => items.filter((x) => x.state === st && new Date(x.expiredAt).getTime() + grace * 86400_000 >= month.getTime());
    const bonus = since("bonus"), burned = since("burned");
    return c.json({ ok: true, summary: { waitingPacks: waiting.length, waitingUnits: waiting.reduce((a, x) => a + x.units, 0), bonusMonth: bonus.reduce((a, x) => a + x.amount, 0), bonusUnits: bonus.reduce((a, x) => a + x.units, 0),
      burnedMonth: burned.reduce((a, x) => a + x.amount, 0), burnedUnits: burned.reduce((a, x) => a + x.units, 0) }, items: items.filter((x) => x.state !== "burned"), burned: items.filter((x) => x.state === "burned") });
  });
  return r;
}

/** Шағым шешімі: refund — байланысты қолдану жойылып, бірлік пакетке оралады; reject — шағым жабылады.
 *  Мекеме (venueId беріледі) не Medeo Басқару (override: мекеме қайтармаған шағымды клиент пайдасына қайта шешу). */
export async function decideComplaint(db: Db, id: string, action: "refund" | "reject", reply: string, by: string, venueId?: string, override = false) {
  if (!isUuid(id) || (venueId !== undefined && !isUuid(venueId))) return { status: 404 as const, error: "not_found" };
  return db.transaction(async (tx) => {
    const x = (await tx.execute(sql`select * from app.complaints where id = ${id} ${venueId ? sql`and venue_id = ${venueId}` : sql``} for update`)).rows[0] as { id: string; status: string; pack_id: string; redemption_id: string | null; order_id: string | null } | undefined;
    if (!x) return { status: 404 as const, error: "not_found" };
    if (x.status !== "new" && !(override && x.status === "rejected")) return { status: 409 as const, error: "already_" + x.status };
    let returned = 0;
    if (action === "refund") {
      const pk = (await tx.execute(sql`select id, status, units_left, units_total, valid_until, renewed_to from app.packs where id = ${x.pack_id} for update`)).rows[0] as { id: string; status: string; units_left: number; units_total: number; valid_until: Date; renewed_to: string | null } | undefined;
      if (!pk) return { status: 404 as const, error: "not_found" };
      if (pk.status === "refunding") return { status: 409 as const, error: "pack_refunding" };
      if (["refunded", "pending_payment", "gifted"].includes(pk.status) || pk.renewed_to != null) return { status: 409 as const, error: "pack_closed" };
      if (x.redemption_id) {
        const rd = (await tx.execute(sql`select id, units, cancelled_at from app.redemptions where id = ${x.redemption_id} for update`)).rows[0] as { id: string; units: number; cancelled_at: Date | null } | undefined;
        if (!rd || rd.cancelled_at) return { status: 409 as const, error: "no_redemption" };
        returned = rd.units;
        await tx.update(redemptions).set({ cancelledAt: new Date(), cancelledBy: by }).where(eq(redemptions.id, rd.id));
        await tx.execute(sql`update app.receipts set public = jsonb_set(public, '{status}', '"Бас тартылды"'::jsonb), internal = jsonb_set(jsonb_set(internal, '{status,current}', '"cancelled"'), '{status,history}', (internal->'status'->'history') || jsonb_build_object('status','cancelled','at', now(), 'by', ${by}::text, 'via', 'complaint')) where internal->>'redemptionId' = ${rd.id}`);
      } else if (x.order_id) {
        const od = (await tx.execute(sql`select id, status from app.orders where id = ${x.order_id} for update`)).rows[0] as { id: string; status: string } | undefined;
        if (!od || !["done", "missed"].includes(od.status)) return { status: 409 as const, error: "no_redemption" };
        returned = 1;
        await tx.execute(sql`update app.orders set status = 'failed' where id = ${od.id}`);
        await tx.execute(sql`update app.receipts set public = jsonb_set(public, '{status}', '"Бас тартылды"'::jsonb), internal = jsonb_set(jsonb_set(internal, '{status,current}', '"cancelled"'), '{status,history}', (internal->'status'->'history') || jsonb_build_object('status','cancelled','at', now(), 'by', ${by}::text, 'via', 'complaint')) where internal->>'orderId' = ${od.id}`);
      } else {
        return { status: 409 as const, error: "no_redemption" };
      }
      await tx.execute(sql`update app.packs set
          units_left = least(units_total, units_left + ${returned}),
          status = case when status in ('used','expired') or valid_until <= now() then 'active' else status end,
          valid_until = case when status = 'expired' or valid_until <= now() then greatest(valid_until, now()) + interval '7 days' else valid_until end
        where id = ${x.pack_id}`);
      await tx.insert(packEvents).values({ packId: x.pack_id, type: "complaint_refund", unitsDelta: returned, meta: { complaintId: x.id, by: by, ...(x.redemption_id ? { redemptionId: x.redemption_id } : {}), ...(x.order_id ? { orderId: x.order_id } : {}) } });
      await pruneUnusedPackRating(tx, x.pack_id);
    }
    await tx.update(complaints).set({ status: action === "refund" ? "refunded" : "rejected", reply: reply || null, decidedBy: by, decidedAt: new Date() }).where(eq(complaints.id, x.id));
    return { status: 200 as const, returned, packId: x.pack_id };
  });
}
