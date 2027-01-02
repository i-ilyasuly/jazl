// iiko кезегі (Патша, 2026-12-07). Клиент Medeo-да тапсырыс берсе не мекемедегі QR-ды сканерлесе — iiko-ға «самовывоз» тапсырысы
// жіберіледі: ас үй көреді, қоймадан есептен шығады, төлемі «Medeo» сыртқы төлем түрімен (клиент алдын ала төлеген, чек Medeo-да шыққан).
// Ереже: Medeo-ның өз ағыны iiko-ға тәуелді емес. iiko жауап бермесе — клиент бәрібір бірлігін алады, тапсырыс кейін қайта жіберіледі.
//   • order — Medeo тапсырысы («қазір» не жоспар). Жоспар уақытқа 45 минут қалғанда жіберіледі (одан ертерек бас тартса — iiko-ға бармайды).
//   • redemption — мекемедегі QR-мен жұмсау.
// iiko-дан вебхук: «дайын» (CookingCompleted/Waiting) → клиентке «дайын» хабары; «жабылды» (Closed/Delivered) → Medeo-да тапсырыс берілді.
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import { openKeys, signKey } from "../core/secret.js";
import type { Notifier } from "../notify/index.js";
import { LIVE, returnUnit, type OrderRow } from "../services/orders.js";
import { IikoRejected, IikoTemporary, iikoClient, iikoTime, openKey, sealKey, type IikoClient, type IikoOrderInfo } from "./client.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const iikoEnabled = (cfg: Config) => Boolean(cfg.IIKO_APP_ID && cfg.IIKO_CLIENT_SECRET);
export const newWebhookToken = () => randomBytes(24).toString("hex");
const PLAN_LEAD_MS = 45 * 60_000;
const MAX_ATTEMPTS = 10;
const backoff = (n: number) => [1, 2, 5, 10, 20, 30, 60, 120, 240, 480][Math.min(n, 9)] * 60_000;
/** Асхана пісіруді бастады / жеткізіп жатыр деген iiko күйлері (Unconfirmed МҰНДА ЖОҚ!) */
export const IIKO_COOKING_STATUSES = ["WaitCooking", "ReadyForCooking", "CookingStarted", "CookingCompleted", "Waiting", "OnWay", "Delivered", "Closed"] as const;
const IIKO_ACCEPTED_STATUSES = new Set(["WaitCooking", "ReadyForCooking", "CookingStarted", "OnWay"]);

type Row = { id: string; venue_id: string; kind: "order" | "redemption"; ref_id: string; status: string; iiko_order_id: string | null; attempts: number };
type Cfg = { api_key_enc: string; organization_id: string | null; payment_type_id: string | null; payment_type_kind: string; enabled: boolean };

/** Сақталған iiko кілтін ашу: ағымдағы кілтпен, болмаса ескісімен (APP_SECRET_PREV / бот токені). stale — ескі кілтпен шифрланған. */
export function openVenueKey(cfg: Config, enc: string): { apiKey: string; stale: boolean } | null {
  const keys = openKeys(cfg);
  for (let i = 0; i < keys.length; i++) { const apiKey = openKey(keys[i], enc); if (apiKey) return { apiKey, stale: i > 0 }; }
  return null;
}
/** Ескі кілтпен шифрланған iiko кілтін жаңа APP_SECRET-пен қайта шифрлау (APP_SECRET ауысқаннан кейін бірінші қолданғанда) */
export async function resealVenueKey(db: Db, cfg: Config, venueId: string, enc: string) {
  const o = openVenueKey(cfg, enc);
  if (o?.stale) await db.execute(sql`update app.venue_iiko set api_key_enc = ${sealKey(signKey(cfg), o.apiKey)} where venue_id = ${venueId} and api_key_enc = ${enc}`);
}

/** Мекеменің iiko клиенті (кілт ешбір кілтпен ашылмаса — null: мекеме кілтті қайта енгізуі керек) */
export function clientFor(cfg: Config, enc: string, fetchFn?: typeof fetch): IikoClient | null {
  if (!iikoEnabled(cfg)) return null;
  const apiKey = openVenueKey(cfg, enc)?.apiKey;
  return apiKey ? iikoClient({ base: cfg.IIKO_BASE, appId: cfg.IIKO_APP_ID!, clientSecret: cfg.IIKO_CLIENT_SECRET!, apiKey, fetch: fetchFn }) : null;
}

/** Тапсырыс/жұмсау болған соң шақырылады. Мекемеде iiko қосулы болмаса — ештеңе істемейді. Қате болса — тек журналға (клиент ағыны тоқтамайды). */
export async function iikoEnqueue(db: Db, cfg: Config, kind: "order" | "redemption", refId: string) {
  if (!iikoEnabled(cfg)) return;
  try {
    const q = kind === "order"
      ? sql`select b.venue_id, o.scheduled_at from app.orders o join app.branches b on b.id = o.branch_id join app.venue_iiko vi on vi.venue_id = b.venue_id and vi.enabled where o.id = ${refId}`
      : sql`select b.venue_id, null::timestamptz as scheduled_at from app.redemptions r join app.branches b on b.id = r.branch_id join app.venue_iiko vi on vi.venue_id = b.venue_id and vi.enabled where r.id = ${refId}`;
    const [x] = (await db.execute(q)).rows as { venue_id: string; scheduled_at: Date | null }[];
    if (!x) return;
    const at = x.scheduled_at ? new Date(Math.max(Date.now(), new Date(x.scheduled_at).getTime() - PLAN_LEAD_MS)) : new Date();
    await db.execute(sql`insert into app.iiko_orders (venue_id, kind, ref_id, next_at) values (${x.venue_id}, ${kind}, ${refId}, ${at.toISOString()}::timestamptz) on conflict (kind, ref_id) do nothing`);
  } catch (e) { console.error("iiko enqueue", kind, refId, (e as Error).message); }
}

/** Medeo-да бас тартылды: iiko-ға әлі жетпесе — жібермейміз; жетсе — iiko-да да бас тартамыз */
export async function iikoCancel(db: Db, cfg: Config, kind: "order" | "redemption", refId: string) {
  if (!iikoEnabled(cfg)) return;
  try {
    await db.execute(sql`update app.iiko_orders set status = case when status in ('queued','error') then 'skipped' else 'cancel_queued' end, next_at = now(), updated_at = now()
      where kind = ${kind} and ref_id = ${refId} and status in ('queued','error','sent','created')`);
  } catch (e) { console.error("iiko cancel", kind, refId, (e as Error).message); }
}

/** iiko-ға жіберілетін тапсырыстың мазмұны */
async function payload(db: Db, cfg: Config, r: Row, vc: Cfg) {
  const q = r.kind === "order"
    ? sql`select o.no, o.code, o.type, o.scheduled_at, o.amount, o.choice, 1 as units, u.first_name, b.iiko_terminal_group_id as tg, f.iiko_product_id as product, f.iiko_size_id as size, f.title
        from app.orders o join app.packs p on p.id = o.pack_id join app.offers f on f.id = p.offer_id join app.users u on u.id = o.user_id join app.branches b on b.id = o.branch_id where o.id = ${r.ref_id}`
    : sql`select null::bigint as no, null as code, 'scan' as type, null::timestamptz as scheduled_at, rd.amount, null::jsonb as choice, rd.units, u.first_name, b.iiko_terminal_group_id as tg, f.iiko_product_id as product, f.iiko_size_id as size, f.title
        from app.redemptions rd join app.packs p on p.id = rd.pack_id join app.offers f on f.id = p.offer_id join app.users u on u.id = p.user_id join app.branches b on b.id = rd.branch_id where rd.id = ${r.ref_id}`;
  const [x] = (await db.execute(q)).rows as { no: number | null; code: string | null; type: string; scheduled_at: Date | null; amount: number | null; choice: Record<string, string> | null; units: number; first_name: string | null; tg: string | null; product: string | null; size: string | null; title: string }[];
  if (!x) return { missing: "not_found" } as const;
  if (!vc.organization_id || !vc.payment_type_id) return { missing: "no_settings" } as const;
  if (!x.tg) return { missing: "no_terminal_group" } as const;
  if (!x.product) return { missing: "no_product" } as const;
  const units = Number(x.units) || 1;
  const total = Number(x.amount ?? 0);
  const name = (x.first_name ?? "").slice(0, 30);
  const choice = x.choice && Object.keys(x.choice).length ? Object.values(x.choice).join(", ") : "";
  // Кассир Medeo тапсырысын осы мәтіннен таниды: тапсырыста — клиент айтатын 4 таңбалы код; QR-да — «берілді»
  const comment = r.kind === "order"
    ? `Medeo · №${x.no} · код ${x.code}${name ? ` · ${name}` : ""}${choice ? ` · ${choice}` : ""} · ТӨЛЕНГЕН`
    : `Medeo QR · ${name || "клиент"} · ${units} × ${x.title} · ТӨЛЕНГЕН, клиентке берілді`;
  return {
    organizationId: vc.organization_id,
    request: {
      organizationId: vc.organization_id,
      terminalGroupId: x.tg,
      createOrderSettings: { transportToFrontTimeout: 600 },
      order: {
        // Біздің кезек ID-і — iiko-да тапсырыс ID-і: қайта жіберсек, екінші тапсырыс жасалмайды
        id: r.id,
        externalNumber: r.kind === "order" ? `MD-${x.no}` : `MDQ-${r.id.slice(0, 8)}`,
        phone: cfg.IIKO_ORDER_PHONE,
        orderServiceType: "DeliveryByClient",
        ...(x.scheduled_at ? { completeBefore: iikoTime(new Date(x.scheduled_at)) } : {}),
        comment: comment.slice(0, 500),
        sourceKey: "Medeo",
        // 47-құжат №14a: көп бірлікті QR-да қалдық теңгені соңғы бірлікке теңестіреміз (items сомасы === total)
        items: (() => {
          const base = units > 0 ? Math.floor(total / units) : 0;
          const rem = units > 0 ? total - base * units : 0;
          const itemBase = { type: "Product" as const, productId: x.product, ...(x.size ? { productSizeId: x.size } : {}), ...(choice ? { comment: choice.slice(0, 255) } : {}) };
          return rem > 0 && units > 1
            ? [{ ...itemBase, amount: units - 1, price: base }, { ...itemBase, amount: 1, price: base + rem }]
            : [{ ...itemBase, amount: units, price: base }];
        })(),
        // Клиент Medeo-да алдын ала төлеген, фискалдық чекті Medeo берген (re:Kassa). iiko нұсқаулығы, «Вариант 1. Платит агрегатор»:
        // isProcessedExternally: true (ақша қабылданған), isFiscalizedExternally: false, төлем түрінде printCheque: false — қос чек болмайды.
        // isPrepay жіберілмейді: ол кассада жеке «аванс» чегін шығарады.
        payments: total > 0 ? [{ paymentTypeKind: vc.payment_type_kind || "External", paymentTypeId: vc.payment_type_id, sum: total, isProcessedExternally: true, isFiscalizedExternally: false }] : [],
      },
    },
  };
}

const set = (db: Db, id: string, s: Record<string, unknown>) => {
  const parts = Object.entries(s).map(([k, v]) => sql`${sql.raw(k)} = ${v === null ? null : v instanceof Date ? v.toISOString() : v}`);
  return db.execute(sql`update app.iiko_orders set ${sql.join(parts, sql`, `)}, updated_at = now() where id = ${id}`);
};
/** Шартты жаңарту: егер аралықта iikoCancel status-ты өзгерткен болса false қайтарады (47-құжат №14b) */
const setIf = async (db: Db, id: string, allowed: string[], s: Record<string, unknown>) => {
  const parts = Object.entries(s).map(([k, v]) => sql`${sql.raw(k)} = ${v === null ? null : v instanceof Date ? v.toISOString() : v}`);
  const res = await db.execute(sql`update app.iiko_orders set ${sql.join(parts, sql`, `)}, updated_at = now() where id = ${id} and status in (${sql.join(allowed.map((x) => sql`${x}`), sql`, `)}) returning id`);
  return res.rows.length > 0;
};
const errText = (i: IikoOrderInfo) => (i.errorInfo?.message || i.errorInfo?.description || i.errorInfo?.code || "error").slice(0, 300);

/** iiko-да тапсырыс күйі өзгергенде app.orders-ті жаңарту (#15a, #15b) */
async function syncOrderStatus(db: Db, row: { id: string; kind: string; ref_id: string }, st: string | null, creationStatus: string | undefined, notify?: Notifier): Promise<"ready" | "failed" | null> {
  if (row.kind !== "order") return null;
  if (st === "Cancelled" || creationStatus === "Cancelled") {
    await set(db, row.id, { status: "cancelled", iiko_status: "Cancelled" });
    const returned = await db.transaction(async (tx) => {
      const [o] = (await tx.execute(sql`select * from app.orders where id = ${row.ref_id} and status in ('sent','accepted','ready') for update`)).rows as unknown as OrderRow[];
      if (!o || !(LIVE as readonly string[]).includes(o.status)) return false;
      await returnUnit(tx, o, "failed", { via: "iiko" }, true);
      return true;
    });
    if (returned) {
      await notify?.orderFailed(row.ref_id);
      return "failed";
    }
    return null;
  }
  if (!st) return null;
  if (IIKO_ACCEPTED_STATUSES.has(st)) {
    await db.execute(sql`update app.orders set status = 'accepted' where id = ${row.ref_id} and status = 'sent'`);
  } else if (st === "CookingCompleted" || st === "Waiting") {
    const up = (await db.execute(sql`update app.orders set status = 'ready' where id = ${row.ref_id} and status in ('sent','accepted') returning id`)).rows;
    if (up.length) return "ready";
  } else if (st === "Closed" || st === "Delivered") {
    // Кассир iiko-да тапсырысты жапты — клиент алды: Medeo-да да «берілді» (кодты қайта енгізу керек емес)
    const up = (await db.execute(sql`update app.orders set status = 'done', done_at = now() where id = ${row.ref_id} and status in ('sent','accepted','ready') returning id`)).rows;
    if (up.length) await db.execute(sql`update app.receipts set public = jsonb_set(public, '{status}', '"Берілді"'::jsonb), internal = jsonb_set(jsonb_set(internal, '{status,current}', '"done"'), '{status,history}', (internal->'status'->'history') || jsonb_build_object('status','done','at', now(), 'by', 'iiko')) where internal->>'orderId' = ${row.ref_id}`);
  }
  return null;
}

/** Бір жолды өңдеу: жіберу / күйін тексеру / бас тарту */
async function step(db: Db, cfg: Config, r: Row, fetchFn?: typeof fetch, notify?: Notifier) {
  const [vc] = (await db.execute(sql`select api_key_enc, organization_id, payment_type_id, payment_type_kind, enabled from app.venue_iiko where venue_id = ${r.venue_id}`)).rows as Cfg[];
  const cl = vc ? clientFor(cfg, vc.api_key_enc, fetchFn) : null;
  if (vc && cl) await resealVenueKey(db, cfg, r.venue_id, vc.api_key_enc);
  if (!vc || !cl) {
    await set(db, r.id, { status: "error", last_error: "no_key", attempts: MAX_ATTEMPTS });
    await notify?.iikoError(r.id);
    return;
  }
  try {
    if (r.status === "cancel_queued") {
      if (r.iiko_order_id && vc.organization_id) await cl.cancelDelivery(vc.organization_id, r.iiko_order_id, "Medeo: клиент тапсырыстан бас тартты");
      return set(db, r.id, { status: "cancelled" });
    }
    if (r.status === "sent" && r.iiko_order_id && vc.organization_id) {
      const [o] = (await cl.deliveriesById(vc.organization_id, [r.iiko_order_id])).orders ?? [];
      if (!o || o.creationStatus === "InProgress") {
        const n = r.attempts + 1;
        if (n >= MAX_ATTEMPTS) {
          await set(db, r.id, { status: "error", last_error: "in_progress_timeout", attempts: MAX_ATTEMPTS });
          await notify?.iikoError(r.id);
          return;
        }
        return set(db, r.id, { attempts: n, next_at: new Date(Date.now() + 60_000) });
      }
      const st = o.order?.status ?? null;
      if (o.creationStatus === "Success") {
        const ok = await setIf(db, r.id, ["sent"], { status: "created", iiko_status: st });
        if (!ok) return;
        const out = await syncOrderStatus(db, r, st, o.creationStatus, notify);
        if (out === "ready") await notify?.orderReady(r.ref_id);
        return;
      }
      if ((o.creationStatus as string) === "Cancelled" || st === "Cancelled") {
        await syncOrderStatus(db, r, "Cancelled", o.creationStatus, notify);
        return;
      }
      await set(db, r.id, { status: "error", last_error: errText(o), attempts: MAX_ATTEMPTS });
      await notify?.iikoError(r.id);
      return;
    }
    if (!vc.enabled) return set(db, r.id, { status: "skipped", last_error: "disabled" });
    const p = await payload(db, cfg, r, vc);
    if ("missing" in p) {
      await set(db, r.id, { status: "error", last_error: p.missing, attempts: MAX_ATTEMPTS }); // мекеме баптауды толтырмаған — қайталамаймыз
      await notify?.iikoError(r.id);
      return;
    }
    let info: IikoOrderInfo;
    try { info = (await cl.createDelivery(p.request)).orderInfo; }
    catch (e) {
      // Бұрын жіберілген (жауабы жоғалған) — ID бірдей болғандықтан iiko қабылдамайды: күйін сұраймыз
      if (e instanceof IikoRejected && /already exist|duplicate|существует/i.test(e.message)) return set(db, r.id, { status: "sent", iiko_order_id: r.id, next_at: new Date() });
      throw e;
    }
    const cancelIfRaced = async (orderId: string) => {
      await set(db, r.id, { status: "cancel_queued", iiko_order_id: orderId, next_at: new Date() });
      if (vc.organization_id) {
        try {
          await cl.cancelDelivery(vc.organization_id, orderId, "Medeo: клиент тапсырыстан бас тартты");
          await set(db, r.id, { status: "cancelled" });
        } catch { /* cancel_queued күйінде қалып, келесі tick қайталайды */ }
      }
    };
    if (info.creationStatus === "Success") {
      const st = info.order?.status ?? null;
      const ok = await setIf(db, r.id, ["queued", "sent", "error"], { status: "created", iiko_order_id: info.id, iiko_status: st, last_error: null });
      if (!ok) { await cancelIfRaced(info.id); return; }
      const out = await syncOrderStatus(db, r, st, info.creationStatus, notify);
      if (out === "ready") await notify?.orderReady(r.ref_id);
      return;
    }
    if (info.creationStatus === "InProgress") {
      const ok = await setIf(db, r.id, ["queued", "sent", "error"], { status: "sent", iiko_order_id: info.id, next_at: new Date(Date.now() + 30_000), last_error: null });
      if (!ok) { await cancelIfRaced(info.id); return; }
      return;
    }
    if ((info.creationStatus as string) === "Cancelled" || info.order?.status === "Cancelled") {
      await syncOrderStatus(db, r, "Cancelled", info.creationStatus, notify);
      return;
    }
    await set(db, r.id, { status: "error", iiko_order_id: info.id, last_error: errText(info), attempts: MAX_ATTEMPTS });
    await notify?.iikoError(r.id);
  } catch (e) {
    const n = r.attempts + 1;
    if (e instanceof IikoTemporary && n < MAX_ATTEMPTS) return set(db, r.id, { attempts: n, last_error: e.message.slice(0, 300), next_at: new Date(Date.now() + backoff(n)) });
    // Қабылданбады (4xx) не тым көп әрекет — кезекте «қате» болып қалады, мекеме панелінде көрінеді
    const nextStatus = r.status === "cancel_queued" ? "cancel_queued" : "error";
    await set(db, r.id, { status: nextStatus, attempts: e instanceof IikoTemporary ? n : MAX_ATTEMPTS, last_error: (e as Error).message.slice(0, 300), next_at: new Date(Date.now() + backoff(n)) });
    if (nextStatus === "error") await notify?.iikoError(r.id);
  }
}

/** Жоспарлы жұмыс (/cron/tick) және әр тапсырыстан кейінгі «түрткі» */
export async function iikoTick(db: Db, cfg: Config, fetchFn?: typeof fetch, notify?: Notifier) {
  if (!iikoEnabled(cfg)) return null;
  // Жолдарды «ұстап аламыз» (2 минутқа): cron мен түрткі қатар жүрсе де бір тапсырыс екі рет жіберілмейді
  const rows = (await db.execute(sql`update app.iiko_orders set next_at = now() + interval '2 minutes' where id in (
      select id from app.iiko_orders where next_at <= now() and (status in ('queued','sent') or (status in ('error','cancel_queued') and attempts < ${MAX_ATTEMPTS}))
      order by next_at limit 25 for update skip locked)
    returning id, venue_id, kind, ref_id, status, iiko_order_id, attempts`)).rows as Row[];
  for (const r of rows) await step(db, cfg, r, fetchFn, notify).catch((e) => console.error("iiko step", r.id, (e as Error).message));
  return { processed: rows.length };
}
export function kickIiko(db: Db, cfg: Config, notify?: Notifier) {
  if (!iikoEnabled(cfg)) return;
  void iikoTick(db, cfg, undefined, notify).catch((e) => console.error("iiko kick", (e as Error).message));
}

/** iiko вебхугы: оқиғалар тізімі (не біреуі). Қайтарады: Medeo тапсырысы «дайын» болды ма (клиентке хабар үшін) */
export async function iikoWebhook(db: Db, venueId: string, body: unknown, notify?: Notifier): Promise<{ readyOrders: string[]; failedOrders: string[]; erroredOrders: string[] }> {
  const events = (Array.isArray(body) ? body : [body]) as { eventType?: string; eventInfo?: IikoOrderInfo }[];
  const readyOrders: string[] = [];
  const failedOrders: string[] = [];
  const erroredOrders: string[] = [];
  for (const ev of events) {
    const info = ev?.eventInfo;
    // id — uuid (iiko да, біз де): басқа пішін келсе SQL қатесі (500) емес, елемейміз
    if (typeof info?.id !== "string" || !UUID.test(info.id) || (ev.eventType !== "DeliveryOrderUpdate" && ev.eventType !== "DeliveryOrderError")) continue;
    const [row] = (await db.execute(sql`select id, kind, ref_id, status from app.iiko_orders where venue_id = ${venueId} and (iiko_order_id = ${info.id} or id = ${info.id}) limit 1`)).rows as { id: string; kind: string; ref_id: string; status: string }[];
    if (!row) continue;
    if (ev.eventType === "DeliveryOrderError" || info.creationStatus === "Error") {
      await set(db, row.id, { status: "error", last_error: errText(info), attempts: MAX_ATTEMPTS });
      erroredOrders.push(row.id);
      await notify?.iikoError(row.id);
      continue;
    }
    const st = info.order?.status ?? null;
    await set(db, row.id, { iiko_status: st, iiko_order_id: info.id, ...(row.status === "sent" && info.creationStatus === "Success" ? { status: "created" } : {}) });
    const res = await syncOrderStatus(db, row, st, info.creationStatus, notify);
    if (res === "ready") readyOrders.push(row.ref_id);
    if (res === "failed") failedOrders.push(row.ref_id);
  }
  return { readyOrders, failedOrders, erroredOrders };
}
