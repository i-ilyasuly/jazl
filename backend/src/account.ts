// Аккаунттың өмірлік циклі (Патша, 2026-11-29): жою және бос аккаунтты бар аккаунтқа біріктіру.
//
// ЖОЮ: барлық пакет пен бонус өшеді, ақша қайтарылмайды (Патша шешімі). Клиент жою алдында ескертіледі (Figma 22-бет).
// Қолданылмаған бірліктің ақшасы мекемеге бармайды (ереже: мекеме тек көрсеткен қызметі үшін алады) — Medeo-да қалады.
// Жеке деректер өшіріледі; төлем мен чек жазбалары (салық заңы бойынша сақталуы тиіс) аты-жөнсіз қалады.
//
// БІРІКТІРУ: нативті қосымшада жаңа (бос) аккаунт ашқан клиент кейін бұрынғы аккаунтының кіру жолын (Telegram, телефон…) қосса —
// бос аккаунт бұрынғысына қосылады. Екеуінде де дерек болса — біріктірмейміз (ақша мен пакеттерді автоматты араластыру қауіпті).
import { sql } from "drizzle-orm";
import type { Db } from "./db/client.js";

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
    // Кіру жолдары: to-да сол провайдер болмаса ғана көшеді (бір адамда екі телефон болмайды)
    await tx.execute(sql`update app.user_identities f set user_id = ${toId} where f.user_id = ${fromId}
      and not exists (select 1 from app.user_identities t where t.user_id = ${toId} and t.provider = f.provider)`);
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
    await tx.execute(sql`update app.auth_sessions set revoked_at = now(), revoke_reason = 'merged' where user_id = ${fromId} and revoked_at is null`);
    await tx.execute(sql`delete from app.auth_sessions where user_id = ${fromId}`);
    await tx.execute(sql`delete from app.users where id = ${fromId}`);
  });
}

export type DeleteResult = { ok: true; forfeited: { packs: number; units: number; bonus: number } } | { ok: false; error: "venue_staff" | "admin" | "not_found" };

/** Аккаунтты жою. Мекеме иесі/менеджері және Medeo Басқару иесі алдымен сол рөлін береді (мекеме иесіз қалмайды). */
export async function deleteAccount(db: Db, userId: string): Promise<DeleteResult> {
  return db.transaction(async (tx) => {
    const [u] = await rows<{ id: string; phone: string | null; deleted_at: Date | null }>(tx, sql`select id, phone, deleted_at from app.users where id = ${userId} for update`);
    if (!u || u.deleted_at) return { ok: false, error: "not_found" } as const;
    const [staff] = await rows<{ n: number }>(tx, sql`select count(*)::int as n from app.venue_staff where user_id = ${userId} and status = 'active' and role in ('owner', 'manager')`);
    if (staff.n > 0) return { ok: false, error: "venue_staff" } as const;
    const [adm] = await rows<{ n: number }>(tx, sql`select count(*)::int as n from app.admins where user_id = ${userId}`);
    if (adm.n > 0) return { ok: false, error: "admin" } as const;

    // Жіберілген, әлі қабылданбаған сыйлықтар — тоқтатылады (пакеті төменде бірге өшеді)
    await tx.execute(sql`update app.gifts set status = 'cancelled' where from_user_id = ${userId} and status = 'sent'`);
    // Пакеттер: белсенді, төлем күтуде, сыйлыққа жіберілген — өшеді, ақша қайтарылмайды
    const gone = await rows<{ id: string; units_left: number }>(tx, sql`
      select id, units_left from app.packs p where p.user_id = ${userId} and (p.status = 'active'
        or (p.status = 'pending_payment' and exists (select 1 from app.payments y where (y.pack_id = p.id or (y.meta->'packIds') @> to_jsonb(p.id::text)) and y.status in ('created','pending')))
        or (p.status = 'gifted' and p.units_left > 0)) for update`);
    for (const p of gone) {
      await tx.execute(sql`insert into app.pack_events (pack_id, type, units_delta, meta) values (${p.id}, 'account_deleted', ${-p.units_left}, ${JSON.stringify({ refund: false })}::jsonb)`);
    }
    await tx.execute(sql`update app.packs set status = 'expired', units_left = 0, auto_renew = false where id = any(${sql.raw(`'{${gone.map((p) => p.id).filter((id) => /^[0-9a-f-]{36}$/.test(id)).join(",")}}'::uuid[]`)})`);
    const [b] = await rows<{ left: number }>(tx, sql`select coalesce(sum("left"), 0)::int as left from app.bonuses where user_id = ${userId} and "left" > 0`);
    await tx.execute(sql`update app.bonuses set "left" = 0 where user_id = ${userId} and "left" > 0`);
    // Ашық тапсырыстар тоқтатылады
    await tx.execute(sql`update app.orders set status = 'cancelled' where user_id = ${userId} and status in ('sent', 'accepted', 'ready')`);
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
}
