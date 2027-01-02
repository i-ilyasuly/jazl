// Қайтару (Патша, 2026-11-18; 2026-12-25 3-кезең #22a A / #23 A екі фазалы қайтару).
// Ереже: пакеттен бір де бірлік жұмсалмаса және сатып алғанына 14 күн толмаса — толық қайтарылады.
//  • Екі фазалы қорғаныс (#23 A): ақшалай қайтару алдымен пакетті 'refunding' күйінде құлыптайды (payments.status өзгермейді,
//    «Ақша қайтарылды» чегі берілмейді). Банк 'done' десе ғана finalizeRefund пакетті 'refunded' қылып, бонус пен көшірілген
//    бірлікті қайтарып, чек жазады. Банк нақты бас тартса (синхронды decline) — rollbackRefund пакетті 'active' күйіне оралтады.
//    Асинхронды/белгісіз (pending / 5xx / таймаут) болса — пакет 'refunding' күйінде қалып, вебхук не Басқару Пульсі күтіледі.
//  • Halyk < 10 ₸ алдын ала тексеріледі (пакетке тимей 409 refund_min_amount).
//  • Medeo бонусымен төленген бөлігі — бонус шотына қайтады (мерзімі өткен болса — 30 күнге ұзартылады).
//  • Сыйлық: тек беруші қайтара алады (алушы қабылдамай тұрып).
//  • Көшірілген бірліктер ескі пакетке оралады (#22a A): renewed_to тазаланады; ескі пакеттің мерзімі өтіп кеткен болса —
//    valid_until = now() - 1s қойылады (тегін қайта-қайта ұзартуға болмайды, бірақ 3 күн ішінде жаңа пакетке көшіре алады).
import { settleFiscal } from "../fiscal/index.js";
import { sql } from "drizzle-orm";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import { providerByName } from "../payments/index.js";
import type { RefundResult } from "../payments/types.js";
import { pruneUnusedPackRating } from "./venueScore.js";
import { onPackChanged } from "../bot/packCard.js";

export const REFUND_DAYS = 14;
const BONUS_GRACE_DAYS = 30;
export class RefundError extends Error {
  constructor(public code: string, public status: 404 | 409 = 409, public reason?: string) {
    super(code);
  }
}
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Row = Record<string, unknown>;
const one = async <T = Row>(tx: Tx | Db, q: ReturnType<typeof sql>) => (await tx.execute(q)).rows[0] as T | undefined;
const almaty = (d: Date) => d.toLocaleString("ru-RU", { timeZone: "Asia/Almaty", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const fmt = (n: number) => n.toLocaleString("ru-RU").replace(/,/g, " ") + " ₸";

type PayMeta = {
  kind?: string;
  price?: number;
  count?: number;
  packIds?: string[];
  bonus?: { used: number; from: { id: string; n: number }[] };
  bonusRefunded?: number;
  bonusRestoredById?: Record<string, number>;
  refundAttempts?: number;
  lastRefund?: number;
  pendingRefund?: PendingRefund;
};

export type PendingRefund = {
  packId: string;
  userId: string;
  prevStatus: "active" | "gifted";
  giftId: string | null;
  cash: number;
  bonus: number;
  pricePaid: number;
  unitsTotal: number;
  venueId: string;
  title: string;
  unitName: string;
  venueName: string;
  address: string | null;
};

export type FinalizedRefund = {
  paymentId: string | null;
  refunded: number;
  cash: number;
  bonus: number;
  carriedBack: number;
  receipt: { id: string; no: string };
};

/** Қайтаруды транзакция ішінде аяқтау: бонус, carry_back (#22a A), пакет 'refunded', сыйлықты жабу, чек. */
async function finalizeRefundTx(tx: Tx, pr: PendingRefund, pay: { id: string; amount: number; refunded: number; status: string; meta: PayMeta | null } | null): Promise<{ result: FinalizedRefund; packId: string; carriedBackIds: string[] }> {
  const m = pay?.meta ?? {};
  // Бонус бөлігін бонус шотына қайтару (мерзімі өткен болса — 30 күнге ұзартылады; көп пакетті қайтаруда әр жол бөлек есептеледі #37)
  const prevRestored: Record<string, number> = { ...(m.bonusRestoredById ?? {}) };
  let restore = pr.bonus;
  for (const x of m.bonus?.from ?? []) {
    if (restore <= 0) break;
    const already = Number(prevRestored[x.id] ?? 0);
    const canGive = Math.max(0, x.n - already);
    if (canGive <= 0) continue;
    const n = Math.min(canGive, restore);
    await tx.execute(sql`update app.bonuses set "left" = least(amount, "left" + ${n}), expires_at = greatest(expires_at, now() + make_interval(days => ${BONUS_GRACE_DAYS})) where id = ${x.id}`);
    prevRestored[x.id] = already + n;
    restore -= n;
  }
  const bonusBack = pr.bonus - restore;

  // Автожаңартумен алынған пакет қайтарылса — ескі пакеттің автожаңартуын өшіреміз (жалған «төлем өтпеді» хабары кетпеуі үшін, AUD-005)
  const autoParents = (await tx.execute(sql`update app.packs set auto_renew = false where renewed_to = ${pr.packId} and auto_renew returning id`)).rows as { id: string }[];
  for (const ap of autoParents) {
    await tx.execute(sql`insert into app.pack_events (pack_id, type, units_delta, meta) values (${ap.id}, 'auto_renew_off', 0, ${JSON.stringify({ via: "refund", packId: pr.packId })}::jsonb)`);
  }

  // Көшірілген бірліктер ескі пакетке оралады (#22a A)
  const carries = (await tx.execute(sql`select (meta->>'fromPackId') as "from", units_delta::int as units from app.pack_events where pack_id = ${pr.packId} and type = 'carry_in' order by created_at, id`)).rows as { from: string | null; units: number }[];
  let carriedBack = 0;
  const carriedBackIds = new Set<string>(autoParents.map((ap) => ap.id));
  for (const x of carries) {
    if (!x.from) continue;
    await tx.execute(sql`select id from app.packs where id = ${x.from} for update`);
    await tx.execute(sql`update app.packs set
      units_left = least(units_total, units_left + ${x.units}),
      status = 'active',
      renewed_to = case when renewed_to = ${pr.packId} then null else renewed_to end,
      valid_until = case when valid_until <= now() then now() - interval '1 second' else valid_until end
      where id = ${x.from}`);
    await tx.execute(sql`insert into app.pack_events (pack_id, type, units_delta, meta) values (${x.from}, 'carry_back', ${x.units}, ${JSON.stringify({ fromPackId: pr.packId, reason: "refund" })}::jsonb)`);
    carriedBack += x.units;
    carriedBackIds.add(x.from);
  }

  const before = await one<{ units_left: number }>(tx, sql`select units_left from app.packs where id = ${pr.packId}`);
  const prevUnits = Number(before?.units_left ?? pr.unitsTotal);
  await tx.execute(sql`update app.packs set status = 'refunded', units_left = 0, auto_renew = false where id = ${pr.packId}`);
  if (pr.giftId) await tx.execute(sql`update app.gifts set status = 'cancelled' where id = ${pr.giftId} and status = 'sent'`);
  if (pay) {
    const refundedAll = Number(pay.refunded) + pr.cash;
    let allRefunded = refundedAll >= Number(pay.amount) && (m.count ?? 1) <= 1;
    if ((m.count ?? 1) > 1 && m.packIds?.length) {
      const idsSql = sql.join(m.packIds.map((id) => sql`${id}::uuid`), sql`, `);
      const rem = await one<{ n: number }>(tx, sql`select count(*)::int as n from app.packs where id in (${idsSql}) and status <> 'refunded'`);
      allRefunded = Number(rem?.n ?? 0) === 0;
    }
    const patchMeta = { bonusRefunded: (m.bonusRefunded ?? 0) + bonusBack, bonusRestoredById: prevRestored, lastRefund: pr.cash };
    await tx.execute(sql`update app.payments set
      refunded = ${refundedAll},
      refund_status = 'done',
      refund_failure = null,
      status = ${allRefunded ? "refunded" : pay.status}::app.payment_status,
      meta = (coalesce(meta, '{}'::jsonb) - 'pendingRefund') || ${JSON.stringify(patchMeta)}::jsonb
      where id = ${pay.id}`);
  }
  await tx.execute(sql`insert into app.pack_events (pack_id, type, units_delta, meta) values (${pr.packId}, 'refund', ${-prevUnits}, ${JSON.stringify({ amount: pr.pricePaid, cash: pr.cash, bonus: bonusBack, paymentId: pay?.id ?? null, by: pr.userId, carriedBack })}::jsonb)`);
  await pruneUnusedPackRating(tx, pr.packId);
  const now = new Date();
  const note = [pr.cash ? `${fmt(pr.cash)} төлем тәсіліңізге 1–3 жұмыс күнінде түседі` : "", bonusBack ? `${fmt(bonusBack)} Medeo бонусыңызға қайтты` : ""].filter(Boolean).join(". ");
  const rc = await one<{ id: string; no: number }>(tx, sql`insert into app.receipts (kind, user_id, pack_id, payment_id, venue_id, total, public, internal) values ('refund', ${pr.userId}, ${pr.packId}, ${pay?.id ?? null}, ${pr.venueId}, ${-pr.pricePaid},
    ${JSON.stringify({ title: "Ақша қайтарылды", status: "Қайтарылды", dateLocal: almaty(now), seller: { name: pr.venueName, address: pr.address, bin: null }, item: { title: pr.title, units: pr.unitsTotal, unitName: pr.unitName }, refund: { cash: pr.cash, bonus: bonusBack, carriedBack }, note })}::jsonb,
    ${JSON.stringify({ version: 1, amount: pr.pricePaid, cash: pr.cash, bonus: bonusBack, reason: "unused_within_" + REFUND_DAYS + "d", gift: pr.giftId, status: { current: "refunded", history: [{ status: "refunded", at: now }] } })}::jsonb) returning id, no`);
  return { result: { paymentId: pr.cash > 0 ? pay?.id ?? null : null, refunded: pr.pricePaid, cash: pr.cash, bonus: bonusBack, carriedBack, receipt: { id: rc!.id, no: "MD-" + rc!.no } } as FinalizedRefund, packId: pr.packId, carriedBackIds: [...carriedBackIds] };
}

/** Вебхук не pushRefund арқылы күтудегі қайтаруды аяқтау (идемпотентті). */
export async function finalizeRefund(db: Db, cfg: Config, paymentId: string): Promise<FinalizedRefund | null> {
  const out = await db.transaction(async (tx) => {
    const pay = await one<{ id: string; amount: number; refunded: number; status: string; meta: PayMeta | null }>(tx,
      sql`select id, amount, refunded, status, meta from app.payments where id = ${paymentId} for update`);
    if (!pay) return null;
    const pr = pay.meta?.pendingRefund;
    if (!pr) {
      await tx.execute(sql`update app.payments set
        refund_status = 'done',
        refund_failure = null,
        refunded = greatest(refunded, coalesce((meta->>'lastRefund')::int, amount)),
        meta = case
          when meta ? 'extendAutoRefunded' then coalesce(meta, '{}'::jsonb) || jsonb_build_object('extendAutoRefunded', true, 'autoRefundPending', false)
          when meta ? 'autoRefunded' or meta ? 'paidAfterFail' or meta ? 'paidAfterDelete' then coalesce(meta, '{}'::jsonb) || jsonb_build_object('autoRefunded', true, 'autoRefundPending', false)
          else meta
        end
        where id = ${pay.id} and refund_status is not null and refund_status <> 'done'`);
      return null;
    }
    await one(tx, sql`select id from app.packs where id = ${pr.packId} for update`);
    return finalizeRefundTx(tx, pr, pay);
  });
  await settleFiscal(db, cfg);
  if (out) {
    void onPackChanged(out.packId);
    for (const id of out.carriedBackIds) void onPackChanged(id);
  }
  return out?.result ?? null;
}

/** Синхронды банк бас тартқанда пакетті бастапқы күйіне қайтару (#23 A). */
export async function rollbackRefund(db: Db, paymentId: string, reason: string): Promise<void> {
  await db.transaction(async (tx) => {
    const pay = await one<{ id: string; refunded: number; meta: PayMeta | null }>(tx,
      sql`select id, refunded, meta from app.payments where id = ${paymentId} for update`);
    if (!pay) return;
    const pr = pay.meta?.pendingRefund;
    if (pr) {
      await tx.execute(sql`update app.packs set status = ${pr.prevStatus}::app.pack_status where id = ${pr.packId} and status = 'refunding'`);
    }
    await tx.execute(sql`update app.payments set
      refund_status = ${Number(pay.refunded) > 0 ? "done" : null},
      refund_failure = ${reason},
      meta = (coalesce(meta, '{}'::jsonb) - 'pendingRefund') || ${JSON.stringify({ refundAttempts: (pay.meta?.refundAttempts ?? 0) + 1, refundAt: new Date() })}::jsonb
      where id = ${pay.id}`);
  });
}

export async function refundPack(db: Db, cfg: Config, userId: string, packId: string) {
  const prep = await db.transaction(async (tx) => {
    const p = await one<{ id: string; user_id: string; status: string; source: string; units_left: number; units_total: number; price_paid: number; created_at: Date; venue_id: string; title: string; unit_name: string; venue_name: string; address: string | null }>(tx,
      sql`select p.*, o.venue_id, o.title, o.unit_name, v.name as venue_name,
            (select b.address from app.branches b where b.venue_id = v.id and b.active order by b.created_at limit 1) as address
          from app.packs p join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id where p.id = ${packId} for update of p`);
    if (!p) throw new RefundError("not_found", 404);
    if (p.status === "refunding") throw new RefundError("pack_refunding", 409);
    const gift = await one<{ id: string; status: string; from_user_id: string }>(tx, sql`select id, status, from_user_id from app.gifts where pack_id = ${p.id} for update`);
    // Кім қайтара алады
    const giverWaiting = gift && gift.from_user_id === userId && gift.status === "sent";
    if (giverWaiting) {
      if (p.status !== "gifted") throw new RefundError("pack_" + p.status);
    } else if (p.user_id === userId) {
      if (gift && gift.status === "accepted" && gift.from_user_id !== userId) throw new RefundError("gift_refund_giver");
      if (p.status !== "active") throw new RefundError("pack_" + p.status);
    } else if (gift && gift.from_user_id === userId) throw new RefundError("gift_accepted");
    else throw new RefundError("not_found", 404);
    if (p.units_left !== p.units_total) throw new RefundError("units_used");
    if (Date.now() - new Date(p.created_at).getTime() > REFUND_DAYS * 86400_000) throw new RefundError("too_late");

    const pay = await one<{ id: string; amount: number; refunded: number; provider: string; external_id: string | null; meta: PayMeta | null; status: string; refund_status: string | null }>(tx,
      sql`select id, amount, refunded, provider, external_id, meta, status, refund_status from app.payments
          where status in ('paid','refunded') and coalesce(meta->>'kind','purchase') = 'purchase' and (pack_id = ${p.id} or coalesce(meta->'packIds','[]'::jsonb) ? ${p.id}::text)
          order by created_at limit 1 for update`);
    const m = pay?.meta ?? {};
    if (pay && (pay.refund_status === "pending" || m.pendingRefund)) throw new RefundError("refund_pending", 409);
    const bonusUsed = m.bonus?.used ?? 0;
    const total = pay ? Number(pay.amount) + bonusUsed : p.price_paid;
    let cash = 0;
    let bonus = 0;
    let isLastBulk = false;
    if (pay && (m.count ?? 1) > 1 && m.packIds?.length) {
      const idsSql = sql.join(m.packIds.map((id) => sql`${id}::uuid`), sql`, `);
      const rem = await one<{ n: number }>(tx, sql`select count(*)::int as n from app.packs where id in (${idsSql}) and status <> 'refunded'`);
      isLastBulk = Number(rem?.n ?? 0) === 1;
    }
    if (pay && isLastBulk) {
      cash = Math.max(0, Number(pay.amount) - Number(pay.refunded));
      bonus = Math.max(0, bonusUsed - (m.bonusRefunded ?? 0));
    } else {
      cash = pay && total > 0 ? Math.round((Number(pay.amount) * p.price_paid) / total) : 0;
      cash = Math.min(cash, pay ? Number(pay.amount) - Number(pay.refunded) : 0);
      bonus = Math.max(0, p.price_paid - cash);
      bonus = Math.min(bonus, bonusUsed - (m.bonusRefunded ?? 0));
    }

    // Halyk 10 ₸-ден аз соманы қайтармайды — дерекқорды өзгертпей тоқтатамыз (#23)
    if (cash > 0 && cash < 10 && pay?.provider === "halyk") throw new RefundError("refund_min_amount", 409);

    const pr: PendingRefund = {
      packId: p.id, userId, prevStatus: giverWaiting ? "gifted" : "active", giftId: giverWaiting ? gift!.id : null,
      cash, bonus, pricePaid: p.price_paid, unitsTotal: p.units_total,
      venueId: p.venue_id, title: p.title, unitName: p.unit_name, venueName: p.venue_name, address: p.address,
    };

    // Ақшалай қайтару жоқ (толық бонус / 0 ₸) — бірден транзакцияда аяқтаймыз
    if (cash <= 0 || !pay || pay.provider === "bonus") {
      const done = await finalizeRefundTx(tx, pr, pay ?? null);
      return { phase: "done" as const, done };
    }

    // 1-фаза (#23 A): пакетті уақытша 'refunding' күйіне құлыптаймыз; payments.status пен чекке тимейміз
    await tx.execute(sql`update app.packs set status = 'refunding', auto_renew = false where id = ${p.id}`);
    await tx.execute(sql`update app.payments set
      refund_status = 'pending',
      refund_failure = null,
      meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ pendingRefund: pr, lastRefund: cash, refundAt: new Date() })}::jsonb
      where id = ${pay.id}`);
    return { phase: "pending" as const, paymentId: pay.id, cash, bonus, pricePaid: p.price_paid };
  });

  if (prep.phase === "done") {
    void onPackChanged(prep.done.packId);
    for (const id of prep.done.carriedBackIds) void onPackChanged(id);
    return { ...prep.done.result, refundStatus: "done" as const };
  }

  // 2-фаза: провайдерге транзакциядан тыс сұрау
  const res = await pushRefundDetailed(db, cfg, prep.paymentId, prep.cash, { syncRollback: true });
  if (res.status === "done") {
    if (res.finalized) return { ...res.finalized, refundStatus: "done" as const };
    return { paymentId: prep.paymentId, refunded: prep.pricePaid, cash: prep.cash, bonus: prep.bonus, carriedBack: 0, receipt: null, refundStatus: "done" as const };
  }
  if (res.status === "failed") {
    throw new RefundError("refund_failed", 409, res.reason);
  }
  return { paymentId: prep.paymentId, refunded: prep.pricePaid, cash: prep.cash, bonus: prep.bonus, carriedBack: 0, receipt: null, refundStatus: "pending" as const };
}

/** Толық нәтижесімен қайтару (pushRefund осының орауышы) */
export async function pushRefundDetailed(
  db: Db,
  cfg: Config,
  paymentId: string,
  amount?: number,
  opts: { syncRollback?: boolean } = {},
): Promise<{ status: "done" | "failed" | "unknown"; reason?: string; finalized?: FinalizedRefund | null }> {
  const pay = await one<{ id: string; provider: string; external_id: string | null; refunded: number; meta: PayMeta | null }>(db, sql`select id, provider, external_id, refunded, meta from app.payments where id = ${paymentId}`);
  if (!pay) return { status: "failed", reason: "not_found" };
  const sum = amount ?? pay.meta?.pendingRefund?.cash ?? pay.meta?.lastRefund ?? Number(pay.refunded);
  const provider = pay.provider === "bonus" ? null : providerByName(cfg, pay.provider);
  let res: RefundResult;
  if (pay.provider === "bonus") res = { ok: true };
  else if (!provider) res = { ok: false, reason: "provider_unavailable" };
  else if (!provider.refund) res = { ok: false, reason: "refund_not_supported" };
  else if (!pay.external_id) res = { ok: false, reason: "no_external_id" };
  else {
    const refundKey = pay.meta?.pendingRefund?.packId
      ? `pack_${pay.meta.pendingRefund.packId}`
      : `auto_${pay.id}_${sum}`;
    try { res = await provider.refund(pay.external_id, sum, refundKey); }
    catch {
      await db.execute(sql`update app.payments set refund_failure = 'provider_no_answer',
          meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ refundAttempts: (pay.meta?.refundAttempts ?? 0) + 1, refundAt: new Date(), refundUnknown: true })}::jsonb where id = ${pay.id}`);
      return { status: "unknown", reason: "provider_no_answer" };
    }
  }
  if (res.pending) {
    await db.execute(sql`update app.payments set refund_status = 'pending', refund_failure = null,
        meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ refundAttempts: (pay.meta?.refundAttempts ?? 0) + 1, refundAt: new Date(), refundPending: true })}::jsonb where id = ${pay.id}`);
    return { status: "unknown", reason: res.reason ?? "refund_pending" };
  }
  if (res.ok) {
    await db.execute(sql`update app.payments set meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ refundAttempts: (pay.meta?.refundAttempts ?? 0) + 1, refundAt: new Date() })}::jsonb where id = ${pay.id}`);
    const finalized = await finalizeRefund(db, cfg, pay.id);
    return { status: "done", finalized };
  }
  const reason = res.reason ?? "provider_error";
  if (opts.syncRollback) {
    await rollbackRefund(db, pay.id, reason);
  } else {
    await db.execute(sql`update app.payments set refund_status = 'failed', refund_failure = ${reason},
        meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ refundAttempts: (pay.meta?.refundAttempts ?? 0) + 1, refundAt: new Date() })}::jsonb where id = ${pay.id}`);
  }
  return { status: "failed", reason };
}

/** Ақшаны провайдер арқылы қайтару (Басқару қайта жіберуі және ескі шақырушылар үшін). */
export async function pushRefund(db: Db, cfg: Config, paymentId: string, amount?: number): Promise<"done" | "failed" | "unknown"> {
  const r = await pushRefundDetailed(db, cfg, paymentId, amount, { syncRollback: false });
  return r.status;
}
