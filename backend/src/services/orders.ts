// Жоспар мен тапсырыстың ортақ ережелері (Патша, 2026-12-25): бос емес уақыт, қайталанбайтын код, бірліктің қайтуы, жабылмай қалған тапсырыс.
// Бағыттар (routes/usage.ts, routes/venue.ts) осы жердегі функцияларды шақырады — ереже бір жерде тұрады.
import { randomInt } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import { branches, packEvents } from "../db/schema.js";
import { branchOpenFor, branchStatus } from "../core/hours.js";
import { iikoCancel } from "../iiko/index.js";
import type { Notifier } from "../notify/index.js";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Q = Db | Tx;
const rows = async <T>(db: Q, q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];
const MIN = 60_000;
/** Ашық (әлі берілмеген, жабылмаған) күйлер */
export const LIVE = ["sent", "accepted", "ready"] as const;
/** «Қазір» тапсырысының ең аз дайындау уақыты */
export const PREP_NOW_MS = 15 * MIN;

// ── Бос емес уақыт ──────────────────────────────────────────────
/** Қосымша уақытты 30 минуттан ұсынады (mobile/src/packs/hours.ts) */
const GRID = 30 * MIN;
/** Бір уақытқа неше клиент: филиал қойғаны; қоймаса — шаштаразда 1, тағам мен кофеде шектеу жоқ (null) */
export const capacityOf = (b: { slotCapacity: number | null }, kind: string): number | null => b.slotCapacity ?? (kind === "hair" ? 1 : null);
/** Қызмет қанша уақыт алады: мекеме ұсыныста «Ұзақтығы» (минут) жазса — сол, әйтпесе 30 минут */
export const serviceMs = (details: unknown): number => {
  const p = (details as { portion?: { value?: number; unit?: string } | null } | null)?.portion;
  return p?.unit === "min" && Number(p.value) >= 5 ? Math.min(480, Math.round(Number(p.value))) * MIN : GRID;
};
/** Тапсырысқа керек уақыт: жоспарда — қызмет ұзақтығы, «қазір» тапсырыста — кемі 15 мин (не details.prepMin) */
export const orderDurMs = (type: "now" | "plan", details?: unknown): number => {
  if (type === "plan") return serviceMs(details);
  const prep = Number((details as { prepMin?: number } | null)?.prepMin);
  return Math.max(PREP_NOW_MS, Number.isFinite(prep) && prep > 0 ? Math.min(240, Math.round(prep)) * MIN : PREP_NOW_MS);
};
export interface Booking { from: number; to: number }
/** Филиалдың алдағы жазылулары. except — ауыстырылып жатқан жоспар (өз орнын «бос емес» деп санамаймыз) */
export async function bookingsOf(db: Q, branchId: string, except?: string): Promise<Booking[]> {
  const list = await rows<{ at: Date; details: unknown }>(db, sql`select o.scheduled_at as at, case when p.offer_snapshot ? 'portion' then p.offer_snapshot else f.details end as details from app.orders o join app.packs p on p.id = o.pack_id join app.offers f on f.id = p.offer_id
    where o.branch_id = ${branchId} and o.type = 'plan' and o.status in ('sent','accepted','ready') and o.scheduled_at > now() - interval '8 hours' ${except ? sql`and o.id <> ${except}` : sql``}`);
  return list.map((x) => { const from = new Date(x.at).getTime(); return { from, to: from + serviceMs(x.details) }; });
}
/** [from, to) аралығында қатар жүретін жазылудың ең көбі */
export function peak(list: Booking[], from: number, to: number): number {
  const hit = list.filter((b) => b.from < to && b.to > from);
  return [from, ...hit.map((b) => b.from).filter((t) => t > from)].reduce((m, t) => Math.max(m, hit.filter((b) => b.from <= t && b.to > t).length), 0);
}
export const fits = (list: Booking[], cap: number | null, at: number, dur: number) => cap === null || peak(list, at, at + dur) < cap;
/** Клиентке: орын қалмаған уақыттар (30 минуттық тор бойынша) */
export function busySlots(list: Booking[], cap: number | null, dur: number, now = Date.now()): string[] {
  if (cap === null) return [];
  const out = new Set<number>();
  for (const b of list) for (let t = (Math.floor((b.from - dur) / GRID) + 1) * GRID; t < b.to; t += GRID) if (t > now && !out.has(t) && !fits(list, cap, t, dur)) out.add(t);
  return [...out].sort((a, b) => a - b).map((t) => new Date(t).toISOString());
}
/** Мекеменің тапсырыстары кезекпен жазылады: екі клиент бір орынды да, бірдей кодты да қатар алмайды. Құлып транзакция біткенде босайды */
export const lockVenue = (tx: Tx, venueId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('medeo-orders'), hashtext(${venueId}))`);
/** Кассирге айтылатын 4 таңбалы код: мекеменің ашық тапсырыстарында қайталанбайды (lockVenue ішінде шақырылады) */
export async function newCode(tx: Tx, venueId: string): Promise<string> {
  const used = new Set((await rows<{ code: string }>(tx, sql`select o.code from app.orders o join app.branches b on b.id = o.branch_id where b.venue_id = ${venueId} and o.status in ('sent','accepted','ready')`)).map((x) => x.code));
  for (;;) { const c = String(randomInt(1000, 10000)); if (!used.has(c) || used.size >= 9000) return c; }
}

// ── Бірліктің қайтуы ────────────────────────────────────────────
export interface OrderRow { id: string; no: number; type: string; status: string; scheduled_at: Date | null; created_at: Date; pack_id: string; branch_id?: string }
const receiptStatus = (tx: Tx, orderId: string, status: string) => {
  const pubStatus = status === "cancelled" ? "Бас тартылды" : status === "missed" ? "Келмеді" : "Орындалмады";
  return tx.execute(sql`update app.receipts set public = jsonb_set(public, '{status}', ${JSON.stringify(pubStatus)}::jsonb), internal = jsonb_set(jsonb_set(internal, '{status,current}', ${JSON.stringify(status)}::jsonb), '{status,history}',
    (internal->'status'->'history') || jsonb_build_object('status', ${status}::text, 'at', now())) where internal->>'orderId' = ${orderId}`);
};
/** Тапсырысты жауып, бірлігін пакетке қайтарады. Тапсырыс жолы алдын ала бұғатталған және ашық болуы керек — әйтпесе бірлік екі рет қайтар еді.
 *  venueFault — мекеме орындамаған (жауап бермеді, жабық): пакет мерзімі өтіп кетсе де клиент пайдалана алуы үшін кемі 7 күн қалады
 *  («Мекеме қабылдамады» шағымындағы ережемен бірдей, routes/complaints.ts). */
export async function returnUnit(tx: Tx, o: OrderRow, status: "cancelled" | "failed", meta: Record<string, unknown> = {}, venueFault = false) {
  await tx.execute(sql`update app.orders set status = ${status} where id = ${o.id}`);
  await tx.execute(venueFault
    ? sql`update app.packs set units_left = units_left + 1, status = case when status in ('used','expired') then 'active' else status end, valid_until = greatest(valid_until, now() + interval '7 days') where id = ${o.pack_id}`
    : sql`update app.packs set units_left = units_left + 1, status = case when status = 'used' then 'active' else status end where id = ${o.pack_id}`);
  await tx.insert(packEvents).values({ packId: o.pack_id, type: "cancel", unitsDelta: 1, meta: { orderId: o.id, orderNo: o.no, ...meta } });
  await receiptStatus(tx, o.id, status);
}
/** Жоспармен келген клиент кассада код айтпай, QR сканерлесе: сол жоспар жабылып, бірлігі қайтады — бір келгеніне екі бірлік кетпейді.
 *  Бірдей offer_id + user_id + venue_id ішінде ±3 сағат терезесіндегі жоспарларды жабады (алдымен сол пакеттікі). (#9) */
export async function settlePlans(tx: Tx, packId: string, venueId: string, units: number): Promise<{ ids: string[]; packIds: string[] }> {
  const [target] = await rows<{ user_id: string; offer_id: string }>(tx, sql`select user_id, offer_id from app.packs where id = ${packId} limit 1`);
  if (!target) return { ids: [], packIds: [] };
  const list = await rows<OrderRow>(tx, sql`select o.* from app.orders o
    join app.branches b on b.id = o.branch_id
    join app.packs p_plan on p_plan.id = o.pack_id
    where o.user_id = ${target.user_id} and b.venue_id = ${venueId} and p_plan.offer_id = ${target.offer_id}
      and o.type = 'plan' and o.status in ('sent','accepted','ready')
      and o.scheduled_at between now() - interval '3 hours' and now() + interval '3 hours'
    order by (o.pack_id = ${packId}) desc, o.scheduled_at asc limit ${units} for update of o`);
  for (const o of list) await returnUnit(tx, o, "cancelled", { via: "scan" });
  return { ids: list.map((o) => o.id), packIds: [...new Set(list.map((o) => o.pack_id))] };
}

// ── Мекеме ол уақытта жабық болып қалса ─────────────────────────
/** Белгі: мекеме клиенттің жоспарланған/тапсырыс уақытын жауып тастады (уақытша жабу, мереке, кесте, филиал өшірілді).
 *  closedKey (pclosed:) — қазіргі жабылу белгісі (қайта ашылғанда өшіріледі).
 *  closedEverKey (pclosed_ever:) — тарихи белгі (ЕШҚАШАН өшірілмейді — A нұсқасы, #12): клиент келмесе де бірлігі күймейді. */
export const closedKey = (id: string) => `pclosed:${id}`;
export const closedEverKey = (id: string) => `pclosed_ever:${id}`;
export const isClosedPlan = async (db: Q, id: string) => (await rows(db, sql`select 1 from app.notify_log where key = ${closedKey(id)}`)).length > 0;
export const isEverClosed = async (db: Q, id: string) => (await rows(db, sql`select 1 from app.notify_log where key = ${closedEverKey(id)}`)).length > 0;

/** Тапсырыс/жоспар дәл қазір филиалдың жабық уақытына түсіп тұр ма (нақты кесте бойынша) */
export async function isOrderClosedNow(db: Q, o: { id: string; type: string; scheduled_at: Date | null; pack_id: string; branch_id?: string }): Promise<boolean> {
  const [x] = await rows<{ active: boolean; venue_status: string; hours: unknown; is_247: boolean; closed_until: Date | null; closed_reason: string | null; holidays: unknown; details: unknown }>(db, sql`
    select b.active, v.status as venue_status, b.hours, b.is_247, b.closed_until, b.closed_reason, b.holidays, case when p.offer_snapshot ? 'portion' then p.offer_snapshot else f.details end as details
    from app.orders o join app.branches b on b.id = o.branch_id join app.venues v on v.id = b.venue_id join app.packs p on p.id = o.pack_id join app.offers f on f.id = p.offer_id
    where o.id = ${o.id} limit 1`);
  if (!x) return false;
  if (!x.active || x.venue_status === "closed") return true;
  const bt = { hours: x.hours, is247: x.is_247, closedUntil: x.closed_until ? new Date(x.closed_until) : null, closedReason: x.closed_reason, holidays: x.holidays };
  if (o.type === "plan" && o.scheduled_at) return !branchOpenFor(bt, new Date(o.scheduled_at), serviceMs(x.details));
  return !branchStatus(bt).open;
}

/** Филиалдың уақыты өзгерген соң шақырылады: жабық уақытқа түскен алдағы жоспарлар мен тірі «қазір» тапсырыстарының иелеріне хабар барады. Қайтарады: нешеуі */
export async function markClosedPlans(db: Db, branchId: string, notify?: Notifier): Promise<number> {
  const [br] = await db.select().from(branches).where(eq(branches.id, branchId)).limit(1);
  if (!br) return 0;
  let n = 0;
  // Филиал біржола өшірілсе (!br.active), уақыты келіп қалған тірі жоспарларды да қамтимыз (#32.3)
  const list = await rows<{ id: string; type: string; at: Date | null; details: unknown }>(db, sql`
    select o.id, o.type, o.scheduled_at as at, case when p.offer_snapshot ? 'portion' then p.offer_snapshot else f.details end as details
    from app.orders o join app.packs p on p.id = o.pack_id join app.offers f on f.id = p.offer_id
    where o.branch_id = ${branchId} and o.status in ('sent','accepted','ready')
      ${br.active ? sql`and ((o.type = 'plan' and o.scheduled_at > now()) or o.type = 'now')` : sql``}
    order by coalesce(o.scheduled_at, o.created_at)`);
  for (const o of list) {
    const open = br.active && (o.type === "plan" && o.at ? branchOpenFor(br, new Date(o.at), serviceMs(o.details)) : branchStatus(br).open);
    if (open) continue;
    await rows(db, sql`insert into app.notify_log (key) values (${closedEverKey(o.id)}) on conflict do nothing`);
    if (!(await rows(db, sql`insert into app.notify_log (key) values (${closedKey(o.id)}) on conflict do nothing returning key`)).length) continue;
    n++;
    if (o.type === "plan") await notify?.planClosed(o.id);
    else await notify?.orderClosed(o.id);
  }
  return n;
}

/** Филиал қайта ашылғанда немесе кестесі ұзартылғанда (#12, Option A):
 *  pclosed:<id> өшіріліп еске салғыштар қайта қосылады, ал pclosed_ever:<id> сақталады! */
export async function syncReopenedOrders(db: Db, branchId: string, notify?: Notifier): Promise<number> {
  const [br] = await db.select().from(branches).where(eq(branches.id, branchId)).limit(1);
  if (!br || !br.active) return 0;
  let n = 0;
  const list = await rows<{ id: string; type: string; at: Date | null; details: unknown }>(db, sql`
    select o.id, o.type, o.scheduled_at as at, case when p.offer_snapshot ? 'portion' then p.offer_snapshot else f.details end as details
    from app.orders o join app.packs p on p.id = o.pack_id join app.offers f on f.id = p.offer_id
    where o.branch_id = ${branchId} and o.status in ('sent','accepted','ready')
      and exists (select 1 from app.notify_log l where l.key = ${closedKey("")} || o.id::text)
    order by coalesce(o.scheduled_at, o.created_at)`);
  for (const o of list) {
    const open = o.type === "plan" && o.at ? branchOpenFor(br, new Date(o.at), serviceMs(o.details)) : branchStatus(br).open;
    if (!open) continue;
    const del = await rows(db, sql`delete from app.notify_log where key = ${closedKey(o.id)} returning key`);
    if (!del.length) continue;
    n++;
    if (o.type === "plan") await notify?.planReopened(o.id);
  }
  return n;
}

// ── Ешкім жаппаған тапсырыс ─────────────────────────────────────
/** Жоспарлы жұмыс (/cron/tick): уақытынан бір тәулік өтсе де ашық тұрған тапсырыс өзі жабылады, бірлік «ауада» қалмайды:
 *  • «қазір» тапсырысын мекеме мүлде қабылдамаса, не уақытында мекеме жабық болған болса (pclosed_ever — A нұсқасы),
 *    не iiko-да жойылса/24с Unconfirmed қалса — failed, бірлік клиентке қайтады;
 *  • қалғаны — missed («келмеді»): клиентке жоспарлағанда айтылған ереже бойынша бірлік жұмсалады, мекеме ақысын алады.
 *  7 күннен ескісіне тимейміз: ол уақыттың есебі бітіп қойған, бұрынғы пакеттер қайта ашылып кетпеуі керек. */
export async function closeStaleOrders(db: Db, cfg: Config, notify?: Notifier): Promise<{ failed: number; missed: number }> {
  const out = { failed: 0, missed: 0 };
  const due = await rows<{ id: string }>(db, sql`select id from app.orders where status in ('sent','accepted','ready') and coalesce(scheduled_at, created_at) between now() - interval '7 days' and now() - interval '24 hours' order by created_at limit 300`);
  for (const { id } of due) {
    const res = await db.transaction(async (tx) => {
      const [o] = await rows<OrderRow>(tx, sql`select * from app.orders where id = ${id} and status in ('sent','accepted','ready') for update skip locked`);
      if (!o) return null;
      // iiko кассасына түскен тапсырысты мекеме алды деп санаймыз (бірақ Cancelled немесе 24с Unconfirmed қалса — failed!)
      const iikoRows = await rows<{ status: string; iiko_status: string | null }>(tx, sql`select status, iiko_status from app.iiko_orders where kind = 'order' and ref_id = ${id} limit 1`);
      const iiko = iikoRows[0];
      const iikoAccepted = Boolean(iiko && iiko.status === "created" && iiko.iiko_status !== "Cancelled" && iiko.iiko_status !== "Unconfirmed");
      const iikoBad = Boolean(iiko && (iiko.status === "cancelled" || iiko.iiko_status === "Cancelled" || iiko.iiko_status === "Unconfirmed"));
      const ignored = o.type === "now" && o.status === "sent" && !iikoAccepted;
      const wasClosed = (await isClosedPlan(tx, id)) || (await isEverClosed(tx, id));
      if (ignored || wasClosed || iikoBad) {
        await returnUnit(tx, o, "failed", { via: "stale" }, true);
        return { failed: true, at: new Date(o.scheduled_at ?? o.created_at) };
      }
      await tx.execute(sql`update app.orders set status = 'missed' where id = ${id}`);
      await receiptStatus(tx, id, "missed");
      return { failed: false };
    }).catch((e) => { console.error("stale order", id, (e as Error).message); return null; });
    if (!res) continue;
    out[res.failed ? "failed" : "missed"]++;
    if (!res.failed) { await notify?.orderMissed(id); continue; }
    await iikoCancel(db, cfg, "order", id);
    if (res.at!.getTime() > Date.now() - 3 * 86400_000) {
      await notify?.orderFailed(id); // ертеден қалғаны туралы кеш хабар жібермейміз
      await notify?.venueOrderFailed(id);
    }
  }
  return out;
}
