// Аккаунттың өмірлік циклі (Патша, 2026-11-29): жою және бос аккаунтты бар аккаунтқа біріктіру.
//
// ЖОЮ: барлық пакет пен бонус өшеді, ақша қайтарылмайды (Патша шешімі). Клиент жою алдында ескертіледі (Figma 22-бет).
// Қолданылмаған бірліктің ақшасы мекемеге бармайды (ереже: мекеме тек көрсеткен қызметі үшін алады) — Medeo-да қалады.
// Жеке деректер өшіріледі; төлем мен чек жазбалары (салық заңы бойынша сақталуы тиіс) аты-жөнсіз қалады.
//
// БІРІКТІРУ: нативті қосымшада жаңа (бос) аккаунт ашқан клиент кейін бұрынғы аккаунтының кіру жолын (Telegram, телефон…) қосса —
// бос аккаунт бұрынғысына қосылады. Екеуінде де дерек болса — біріктірмейміз (ақша мен пакеттерді автоматты араластыру қауіпті).
import { sql } from "drizzle-orm";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import { iikoCancel, kickIiko } from "../iiko/index.js";
import type { Notifier } from "../notify/index.js";
import { leftValueSql } from "./value.js";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Q = Db | Tx;
const rows = async <T>(db: Q, q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];

/** Бос аккаунтта болуы мүмкін, біріктіргенде көшірілетін не өшірілетін кестелер (ақша/пакет емес) */
const SOFT = new Set(["user_identities", "auth_sessions", "push_tokens", "favorites", "venue_follows", "offer_waits", "client_events", "feedback", "sticker_scans", "user_inbox", "gift_lookups"]);

/** app.users(id)-ге сілтейтін барлық баған (жаңа кесте қосылса да автоматты ескеріледі) */
async function userRefs(db: Q) {
  return rows<{ tbl: string; col: string }>(db, sql`
    select cl.relname as tbl, a.attname as col
    from pg_constraint c
      join pg_class cl on cl.oid = c.conrelid join pg_namespace n on n.oid = cl.relnamespace
      join pg_class rt on rt.oid = c.confrelid join pg_namespace rn on rn.oid = rt.relnamespace
      join lateral unnest(c.conkey) as k(attnum) on true
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
    where c.contype = 'f' and n.nspname = 'app' and rn.nspname = 'app' and rt.relname = 'users'`);
}

/** Аккаунтта ақшаға/пакетке/мекемеге қатысты ештеңе жоқ па (тек кіру жолдары, таңдаулылар, оқиғалар болуы мүмкін) */
export async function isEmptyAccount(db: Q, userId: string): Promise<boolean> {
  for (const r of await userRefs(db)) {
    if (SOFT.has(r.tbl)) continue;
    const [x] = await rows<{ n: number }>(db, sql`select count(*)::int as n from ${sql.identifier("app")}.${sql.identifier(r.tbl)} where ${sql.identifier(r.col)} = ${userId}`);
    if (x.n > 0) return false;
  }
  return true;
}

/** Бос аккаунтты (from) бар аккаунтқа (to) қосу. from жойылады. Шақырушы алдын ала isEmptyAccount(from) тексереді. */
export async function mergeEmptyInto(db: Db, fromId: string, toId: string) {
  if (fromId === toId) return;
  await db.transaction(async (tx) => {
    if (!(await isEmptyAccount(tx, fromId))) throw new Error("merge: source not empty");
    // #24/#25: екі жолды ретімен құлыптап оқимыз (legacy telegram_id / phone қабаттаспауы үшін)
    const locked = await rows<{
      id: string;
      phone: string | null;
      telegram_id: string | number | null;
      username: string | null;
      first_name: string | null;
      last_name: string | null;
      photo_url: string | null;
    }>(tx, sql`select id, phone, telegram_id, username, first_name, last_name, photo_url from app.users where id in (${fromId}, ${toId}) order by id for update`);
    const src = locked.find((x) => x.id === fromId);
    const dst = locked.find((x) => x.id === toId);
    // Кіру жолдары: to-да сол провайдер (не ескі users.telegram_id/phone) болмаса ғана көшеді
    await tx.execute(sql`update app.user_identities f set user_id = ${toId} where f.user_id = ${fromId}
      and not exists (select 1 from app.user_identities t where t.user_id = ${toId} and t.provider = f.provider)
      and not (f.provider = 'telegram' and ${dst?.telegram_id != null})
      and not (f.provider = 'phone' and ${dst?.phone != null})`);
    await tx.execute(sql`delete from app.user_identities where user_id = ${fromId}`);
    await tx.execute(sql`update app.push_tokens set user_id = ${toId}, session_id = null where user_id = ${fromId}`);
    for (const t of ["favorites", "venue_follows", "offer_waits"]) {
      const cols = await rows<{ col: string }>(tx, sql`select column_name as col from information_schema.columns where table_schema = 'app' and table_name = ${t} and column_name <> 'user_id'`);
      const list = sql.join(cols.map((c) => sql.identifier(c.col)), sql`, `);
      await tx.execute(sql`insert into ${sql.identifier("app")}.${sql.identifier(t)} (user_id, ${list}) select ${toId}, ${list} from ${sql.identifier("app")}.${sql.identifier(t)} where user_id = ${fromId} on conflict do nothing`);
      await tx.execute(sql`delete from ${sql.identifier("app")}.${sql.identifier(t)} where user_id = ${fromId}`);
    }
    // Оқиғалар мен пікір-сауалнамалар (бар болса) — жаңа иесіне
    for (const r of (await userRefs(tx)).filter((x) => ["client_events", "feedback", "sticker_scans", "user_inbox", "gift_lookups"].includes(x.tbl))) {
      await tx.execute(sql`update ${sql.identifier("app")}.${sql.identifier(r.tbl)} set ${sql.identifier(r.col)} = ${toId} where ${sql.identifier(r.col)} = ${fromId}`);
    }
    await tx.execute(sql`update app.auth_sessions set revoked_at = now(), revoke_reason = 'merged', bio_hash = null where user_id = ${fromId} and revoked_at is null`);
    await tx.execute(sql`delete from app.auth_sessions where user_id = ${fromId}`);
    await tx.execute(sql`delete from app.users where id = ${fromId}`);
    if (src) {
      const tg = src.telegram_id == null ? null : Number(src.telegram_id);
      const nextUsername = dst?.telegram_id == null ? src.username : null;
      await tx.execute(sql`update app.users set
        phone = coalesce(phone, ${src.phone}),
        telegram_id = coalesce(telegram_id, ${tg}),
        username = coalesce(username, ${nextUsername}),
        first_name = coalesce(nullif(first_name, ''), ${src.first_name}),
        last_name = coalesce(last_name, ${src.last_name}),
        photo_url = coalesce(photo_url, ${src.photo_url})
        where id = ${toId}`);
    }
  });
}

export type DeleteBlocker = "venue_staff" | "admin" | "active_orders" | "pending_refunds";
export type DeletePreview = {
  ok: true;
  canDelete: boolean;
  blockers: DeleteBlocker[];
  activePacks: { count: number; units: number; value: number };
  carryPacks: { count: number; units: number; value: number };
  pendingGifts: { count: number; value: number };
  activeOrders: { blocking: number; cancellable: number };
  pendingRefunds: { count: number; amount: number };
  bonus: number;
  totalValue: number;
};

/** Тек жалғыз белсенді owner (жабылмаған мекемеде) болса ғана бұғатталады (#26) */
async function countSoleOwnedOpenVenues(db: Q, userId: string): Promise<number> {
  const [x] = await rows<{ n: number }>(db, sql`
    select count(*)::int as n from app.venue_staff s
    join app.venues v on v.id = s.venue_id
    where s.user_id = ${userId} and s.status = 'active' and s.role = 'owner' and v.status <> 'closed'
      and not exists (
        select 1 from app.venue_staff o2
        where o2.venue_id = s.venue_id and o2.user_id <> ${userId} and o2.status = 'active' and o2.role = 'owner'
      )`);
  return Number(x?.n ?? 0);
}

/** Жою алдындағы нақты көрініс (#26): белсенді + 3 күндік көшірудегі пакеттер, сыйлықтар, тапсырыстар, қайтарулар, бонус */
export async function deletePreview(db: Db, userId: string): Promise<DeletePreview> {
  const blockers: DeleteBlocker[] = [];
  if (await countSoleOwnedOpenVenues(db, userId) > 0) blockers.push("venue_staff");
  const [adm] = await rows<{ n: number }>(db, sql`select count(*)::int as n from app.admins where user_id = ${userId}`);
  if (Number(adm?.n ?? 0) > 0) blockers.push("admin");

  const [act] = await rows<{ c: number; u: number; v: number }>(db, sql`
    select count(*)::int as c, coalesce(sum(p.units_left), 0)::int as u, coalesce(sum(${leftValueSql("p")}), 0)::int as v
    from app.packs p where p.user_id = ${userId} and p.status = 'active' and p.units_left > 0 and p.valid_until > now()`);
  const [carry] = await rows<{ c: number; u: number; v: number }>(db, sql`
    select count(*)::int as c, coalesce(sum(p.units_left), 0)::int as u, coalesce(sum(${leftValueSql("p")}), 0)::int as v
    from app.packs p where p.user_id = ${userId} and p.units_left > 0 and p.valid_until <= now()
      and p.valid_until >= now() - interval '3 days' and p.status in ('active', 'expired')`);
  const [gifts] = await rows<{ c: number; v: number }>(db, sql`
    select count(*)::int as c, coalesce(sum(p.price_paid), 0)::int as v
    from app.gifts g join app.packs p on p.id = g.pack_id
    where g.from_user_id = ${userId} and g.status = 'sent'`);
  const [ord] = await rows<{ blocking: number; cancellable: number }>(db, sql`
    select
      count(*) filter (where status in ('accepted', 'ready') or (type = 'plan' and scheduled_at is not null and scheduled_at < now() + interval '2 hours'))::int as blocking,
      count(*) filter (where not (status in ('accepted', 'ready') or (type = 'plan' and scheduled_at is not null and scheduled_at < now() + interval '2 hours')))::int as cancellable
    from app.orders where user_id = ${userId} and status in ('sent', 'accepted', 'ready')`);
  const [refs] = await rows<{ c: number; v: number }>(db, sql`
    select count(*)::int as c, coalesce(sum(price_paid), 0)::int as v
    from app.packs where user_id = ${userId} and status = 'refunding'`);
  const [bon] = await rows<{ left: number }>(db, sql`
    select coalesce(sum("left"), 0)::int as left from app.bonuses where user_id = ${userId} and "left" > 0 and expires_at > now()`);

  if (Number(ord?.blocking ?? 0) > 0) blockers.push("active_orders");
  if (Number(refs?.c ?? 0) > 0) blockers.push("pending_refunds");

  const activePacks = { count: Number(act?.c ?? 0), units: Number(act?.u ?? 0), value: Number(act?.v ?? 0) };
  const carryPacks = { count: Number(carry?.c ?? 0), units: Number(carry?.u ?? 0), value: Number(carry?.v ?? 0) };
  const pendingGifts = { count: Number(gifts?.c ?? 0), value: Number(gifts?.v ?? 0) };
  const activeOrders = { blocking: Number(ord?.blocking ?? 0), cancellable: Number(ord?.cancellable ?? 0) };
  const pendingRefunds = { count: Number(refs?.c ?? 0), amount: Number(refs?.v ?? 0) };
  const bonus = Number(bon?.left ?? 0);
  const totalValue = activePacks.value + carryPacks.value + pendingGifts.value + bonus;
  return { ok: true, canDelete: blockers.length === 0, blockers, activePacks, carryPacks, pendingGifts, activeOrders, pendingRefunds, bonus, totalValue };
}

export type DeleteResult =
  | { ok: true; forfeited: { packs: number; units: number; bonus: number } }
  | { ok: false; error: "venue_staff" | "admin" | "active_orders" | "pending_refunds" | "not_found" };

/** Аккаунтты жою (#26 A нұсқасы). Жалғыз белсенді owner, admin, accepted/ready тапсырыс және refunding пакет бұғатталады. */
export async function deleteAccount(db: Db, userId: string, opts: { cfg?: Config; notify?: Notifier } = {}): Promise<DeleteResult> {
  let cancelledOrderIds: string[] = [];
  const res = await db.transaction(async (tx) => {
    const [u] = await rows<{ id: string; phone: string | null; deleted_at: Date | null }>(tx, sql`select id, phone, deleted_at from app.users where id = ${userId} for update`);
    if (!u || u.deleted_at) return { ok: false, error: "not_found" } as const;
    if (await countSoleOwnedOpenVenues(tx, userId) > 0) return { ok: false, error: "venue_staff" } as const;
    const [adm] = await rows<{ n: number }>(tx, sql`select count(*)::int as n from app.admins where user_id = ${userId}`);
    if (Number(adm?.n ?? 0) > 0) return { ok: false, error: "admin" } as const;
    const [ref] = await rows<{ n: number }>(tx, sql`select count(*)::int as n from app.packs where user_id = ${userId} and status = 'refunding'`);
    if (Number(ref?.n ?? 0) > 0) return { ok: false, error: "pending_refunds" } as const;
    const [blkOrd] = await rows<{ n: number }>(tx, sql`
      select count(*)::int as n from app.orders
      where user_id = ${userId} and status in ('sent', 'accepted', 'ready')
        and (status in ('accepted', 'ready') or (type = 'plan' and scheduled_at is not null and scheduled_at < now() + interval '2 hours'))`);
    if (Number(blkOrd?.n ?? 0) > 0) return { ok: false, error: "active_orders" } as const;

    // Жіберілген, әлі қабылданбаған сыйлықтар — тоқтатылады (пакеті төменде бірге өшеді)
    await tx.execute(sql`update app.gifts set status = 'cancelled' where from_user_id = ${userId} and status = 'sent'`);
    // Пакеттер: белсенді, 3 күндік көшірудегі (expired & units_left > 0), төлем күтуде, сыйлыққа жіберілген — өшеді
    const gone = await rows<{ id: string; units_left: number }>(tx, sql`
      select id, units_left from app.packs p where p.user_id = ${userId} and (p.status = 'active'
        or (p.status = 'expired' and p.units_left > 0)
        or (p.status = 'pending_payment' and exists (select 1 from app.payments y where (y.pack_id = p.id or (y.meta->'packIds') @> to_jsonb(p.id::text)) and y.status in ('created','pending')))
        or (p.status = 'gifted' and p.units_left > 0)) for update`);
    for (const p of gone) {
      await tx.execute(sql`insert into app.pack_events (pack_id, type, units_delta, meta) values (${p.id}, 'account_deleted', ${-p.units_left}, ${JSON.stringify({ refund: false })}::jsonb)`);
    }
    if (gone.length) {
      await tx.execute(sql`update app.packs set status = 'expired', units_left = 0, auto_renew = false where id = any(${sql.raw(`'{${gone.map((p) => p.id).filter((id) => /^[0-9a-f-]{36}$/.test(id)).join(",")}}'::uuid[]`)})`);
    }
    await tx.execute(sql`update app.packs set auto_renew = false where user_id = ${userId} and auto_renew`);
    // Жолдағы төлемдерді failed (account_deleted) ету (#26)
    await tx.execute(sql`update app.payments set status = 'failed', failure = 'account_deleted' where user_id = ${userId} and status in ('created', 'pending')`);
    const [b] = await rows<{ left: number }>(tx, sql`select coalesce(sum("left"), 0)::int as left from app.bonuses where user_id = ${userId} and "left" > 0`);
    await tx.execute(sql`update app.bonuses set "left" = 0 where user_id = ${userId} and "left" > 0`);
    // Қабылданбаған (sent / алыс plan) тапсырыстар тоқтатылады + чек күйі + мекеме/iiko хабарламасы
    const cancelled = await rows<{ id: string }>(tx, sql`update app.orders set status = 'cancelled' where user_id = ${userId} and status in ('sent', 'accepted', 'ready') returning id`);
    cancelledOrderIds = cancelled.map((x) => x.id);
    if (cancelledOrderIds.length) {
      const idsSql = sql.raw(`'{${cancelledOrderIds.filter((id) => /^[0-9a-f-]{36}$/.test(id)).join(",")}}'::uuid[]`);
      await tx.execute(sql`update app.receipts set public = jsonb_set(public, '{status}', '"Бас тартылды"'::jsonb), internal = jsonb_set(internal, '{status,current}', '"cancelled"'::jsonb, true) where kind = 'order' and (internal->>'orderId')::uuid = any(${idsSql})`);
    }
    // Ашық мекеме өтінімдері мен жеке құжаттарын тазалау (#26)
    const openApps = await rows<{ id: string }>(tx, sql`select id from app.venue_applications where user_id = ${userId} and status in ('draft', 'review', 'need_info') for update`);
    if (openApps.length) {
      const appIdsSql = sql.raw(`'{${openApps.map((x) => x.id).filter((id) => /^[0-9a-f-]{36}$/.test(id)).join(",")}}'::uuid[]`);
      await tx.execute(sql`delete from app.venue_docs where application_id = any(${appIdsSql})`);
      await tx.execute(sql`update app.venue_applications set status = 'rejected', note = 'account_deleted', decided_at = now(), data = data - 'phone' - 'email' - 'contactName' - 'director' - 'bin' - 'iban' - 'regDate' - 'legalName' where id = any(${appIdsSql})`);
    }
    // Кіру жолдары, сессиялар, құрылғылар, сақталған карталар, таңдаулылар — толық өшеді
    for (const t of ["user_identities", "auth_sessions", "push_tokens", "payment_cards", "favorites", "venue_follows", "offer_waits", "user_inbox", "gift_lookups"]) {
      await tx.execute(sql`delete from ${sql.identifier("app")}.${sql.identifier(t)} where user_id = ${userId}`);
    }
    await tx.execute(sql`delete from app.venue_staff where user_id = ${userId}`);
    if (u.phone) await tx.execute(sql`delete from app.otp_codes where phone = ${u.phone}`);
    // Чектердегі клиент деректері (аты, username, телефон, Telegram ID) — аты-жөнсіз; сомалар мен нөмірлер қалады
    await tx.execute(sql`update app.receipts set internal = jsonb_set(
        case when internal ? 'customer' then jsonb_set(internal, '{customer}', '{"firstName": null, "lastName": null, "fullName": "Жойылған клиент", "username": null, "phone": null}'::jsonb) else internal end,
        '{user,telegramId}', 'null'::jsonb, false)
      where user_id = ${userId}`);
    // Аккаунт жолы: тек салық/есеп үшін қалады, жеке дерек жоқ. telegram_id бос — сол Telegram-мен қайта кірсе, жаңа аккаунт ашылады.
    await tx.execute(sql`update app.users set first_name = 'Жойылған клиент', last_name = null, username = null, photo_url = null, phone = null,
        telegram_id = null, pin_hash = null, bio_hash = null, pin_failed = 0, pin_locked_until = null, notify = null, deleted_at = now()
      where id = ${userId}`);
    return { ok: true, forfeited: { packs: gone.length, units: gone.reduce((a, p) => a + Number(p.units_left), 0), bonus: Number(b.left) } } as const;
  });

  if (res.ok && cancelledOrderIds.length) {
    for (const oid of cancelledOrderIds) {
      await opts.notify?.orderCancelled(oid).catch(() => undefined);
      if (opts.cfg) await iikoCancel(db, opts.cfg, "order", oid).catch(() => undefined);
    }
    if (opts.cfg) kickIiko(db, opts.cfg, opts.notify);
  }
  return res;
}
