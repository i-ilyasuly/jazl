// Мерзімді ұзарту: 7 күн (тегін), 14 күн (1 000 ₸), 30 күн (2 000 ₸).
import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../../app.js";
import { payReturnUrl } from "../../core/applinks.js";
import type { Config } from "../../core/config.js";
import { FEATURE_OFF, featureOn, getSettings } from "../../core/settings.js";
import type { Db } from "../../db/client.js";
import { offers, packEvents, packs, payments, receipts, users, venues } from "../../db/schema.js";
import { onPackChanged } from "../../bot/packCard.js";
import { kickFiscal } from "../../fiscal/index.js";
import type { Notifier } from "../../notify/index.js";
import { paymentProvider, providerByName } from "../../payments/index.js";
import { PaymentError } from "../../payments/types.js";
import { applyEvent } from "../payments.js";
import { CardBody, paymentReply, resolveCard, saveCard } from "../purchases.js";
import { almaty, canExtendPack, EXTEND, extendedDays, fail, PackActionError, pgCode, type Tx } from "./shared.js";

export function registerExtendRoutes(r: Hono<Env>, cfg: Config, db: Db, notify?: Notifier) {
  // ── Мерзімді ұзарту ──
  // Карта (сақталған id не жаңа картаның криптограммасы) — ақылы ұзарту нақты төлем ағынымен (3-D Secure, вебхук); картасыз — сынақ режимі
  const Extend = z.object({ days: z.union([z.literal(7), z.literal(14), z.literal(30)]), idempotencyKey: z.string().min(8).max(64),
    card: CardBody.optional() }).strict();
  r.post("/packs/:id/extend", async (c) => {
    const b = Extend.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const user = c.get("user"); const opt = EXTEND.find((x) => x.days === b.data.days)!;
    const packId = c.req.param("id");
    // Қайталанған сұрау (сол кілт) — бұрынғы төлемнің нәтижесі
    const [prev] = await db.select().from(payments).where(and(eq(payments.userId, user.id), eq(payments.idempotencyKey, b.data.idempotencyKey))).limit(1);
    if (prev) return c.json(...(await paymentReply(db, user.id, prev, true)));
    if (!(await featureOn(db, opt.price > 0 ? "extendPaid" : "extendFree"))) return c.json(FEATURE_OFF, 409);
    if (opt.price > 0 && b.data.card?.installment) {
      return c.json(!(await featureOn(db, "installment")) ? FEATURE_OFF : { ok: false, error: "installment_unavailable" }, 409);
    }
    const maxDays = (await getSettings(db)).extendMaxDays;
    if (opt.price > 0 && b.data.card) {
      const rc = await resolveCard(db, cfg, user.id, b.data.card);
      if ("error" in rc) return c.json({ ok: false, error: rc.error }, rc.status);
      const { provider, card } = rc;
      // Ескі аяқталмаған ұзарту төлемдерін тексеріп жабамыз (екі рет ақша алынбауы үшін #35)
      const priors = await db.select().from(payments).where(and(eq(payments.userId, user.id), eq(payments.packId, packId), inArray(payments.status, ["created", "pending"]), sql`meta->>'kind' = 'extend'`)).limit(5);
      for (const oldPay of priors) {
        if (oldPay.idempotencyKey === b.data.idempotencyKey) continue;
        const oldP = providerByName(cfg, oldPay.provider);
        if (oldPay.externalId && oldP?.check) {
          try {
            const ev = await oldP.check(oldPay.externalId);
            if (ev && ev.status === "paid") { await applyEvent(db, cfg, oldP, oldPay, ev); return c.json({ ok: false, error: "payment_in_progress" }, 409); }
          } catch { return c.json({ ok: false, error: "payment_in_progress" }, 409); }
        }
        await db.update(payments).set({ status: "failed", failure: "superseded" }).where(and(eq(payments.id, oldPay.id), inArray(payments.status, ["created", "pending"])));
      }
      let created: { repeated: typeof payments.$inferSelect } | { pay: typeof payments.$inferSelect };
      try {
        created = await db.transaction(async (tx) => {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"extend:" + packId}))`);
          const [prevTx] = await tx.select().from(payments).where(and(eq(payments.userId, user.id), eq(payments.idempotencyKey, b.data.idempotencyKey))).limit(1);
          if (prevTx) return { repeated: prevTx };
          const res = await tx.execute(sql`select p.id, p.status, p.units_left, p.offer_snapshot, o.rules from app.packs p join app.offers o on o.id = p.offer_id where p.id = ${packId} and p.user_id = ${user.id} for update of p`);
          const p = res.rows[0] as { id: string; status: string; units_left: number; offer_snapshot: unknown; rules: unknown } | undefined;
          if (!p) throw new PackActionError("not_found", 404);
          if (p.status !== "active" && p.status !== "expired") throw new PackActionError("pack_" + p.status);
          if (p.units_left < 1) throw new PackActionError("no_units");
          if (!canExtendPack(p.offer_snapshot, p.rules)) throw new PackActionError("extend_disabled");
          const used = await extendedDays(tx, p.id);
          if (used + opt.days > maxDays) throw new PackActionError("extend_limit", 409, { left: Math.max(0, maxDays - used), max: maxDays });
          await tx.update(payments).set({ status: "failed", failure: "superseded" })
            .where(and(eq(payments.userId, user.id), eq(payments.packId, packId), eq(payments.status, "created"), isNull(payments.externalId), sql`meta->>'kind' = 'extend'`));
          const [pay] = await tx.insert(payments).values({ userId: user.id, packId, provider: provider.name, method: "card", amount: opt.price, status: "created", idempotencyKey: b.data.idempotencyKey,
            meta: { kind: "extend", days: opt.days, price: opt.price, methodLabel: card.label ?? "Банк картасы" }, cardId: card.id ?? null }).returning();
          return { pay };
        });
      } catch (e) {
        if (pgCode(e) === "23505") {
          const [again] = await db.select().from(payments).where(and(eq(payments.userId, user.id), eq(payments.idempotencyKey, b.data.idempotencyKey))).limit(1);
          if (again) return c.json(...(await paymentReply(db, user.id, again, true)));
        }
        return fail(c, e);
      }
      if ("repeated" in created) return c.json(...(await paymentReply(db, user.id, created.repeated, true)));
      const pay = created.pay;
      let res: Awaited<ReturnType<typeof provider.charge>>;
      try {
        res = await provider.charge({ paymentId: pay.id, orderNo: pay.no, amount: opt.price, description: `Medeo · мерзімді ұзарту +${opt.days} күн`, user: { id: user.id, telegramId: user.telegramId },
          card: { token: card.token, cryptogram: card.cryptogram, save: card.save, hosted: card.hosted, qr: card.qr }, returnUrl: payReturnUrl(cfg, pay.id, new URL(c.req.url).origin) });
      } catch (e) { res = { status: "failed", reason: e instanceof PaymentError && e.code === "bad_card" ? "declined" : "provider_error" }; }
      if (res.status === "failed") {
        await db.update(payments).set({ status: "failed", failure: res.reason, externalId: sql`coalesce(${payments.externalId}, ${res.externalId ?? null})` })
          .where(and(eq(payments.id, pay.id), inArray(payments.status, ["created", "pending"])));
        return c.json({ ok: false, error: "payment_failed", reason: res.reason, paymentId: pay.id }, 402);
      }
      const [upd] = await db.update(payments).set({ externalId: res.externalId, status: res.status === "paid" ? "created" : "pending" })
        .where(and(eq(payments.id, pay.id), inArray(payments.status, ["created", "pending"]))).returning({ id: payments.id });
      if (!upd) {
        if (res.externalId) {
          await db.update(payments).set({ externalId: res.externalId })
            .where(and(eq(payments.id, pay.id), isNull(payments.externalId)));
        }
        const [fresh] = await db.select().from(payments).where(eq(payments.id, pay.id));
        return c.json(...(await paymentReply(db, user.id, fresh, true)));
      }
      if (res.status === "action_required") {
        await db.execute(sql`update app.payments set meta = meta || ${JSON.stringify({ confirmUrl: res.confirmUrl, ...(res.qr ? { qr: res.qr } : {}) })}::jsonb where id = ${pay.id}`);
        return c.json({ ok: true, status: "action_required", paymentId: pay.id, confirmUrl: res.confirmUrl, ...(res.qr ? { qr: res.qr } : {}) }, 202);
      }
      if (res.card) await saveCard(db, provider.name, user.id, res.card);
      const out = await finalizeExtend(db, cfg, pay.id);
      if ("error" in out) {
        const claimed = await db.transaction(async (tx) => {
          const [lk] = (await tx.execute(sql`select id, meta from app.payments where id = ${pay.id} for update`)).rows as { id: string; meta: { extendAutoRefunded?: boolean } | null }[];
          if (!lk || lk.meta?.extendAutoRefunded !== undefined) return null;
          await tx.execute(sql`update app.payments set status = 'failed', failure = ${out.error}, meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ extendAutoRefunded: false, extendAutoRefundAt: new Date() })}::jsonb where id = ${lk.id}`);
          return lk;
        });
        if (claimed) {
          let outcome: "done" | "pending" | "failed" = "failed"; let reason = out.error;
          try {
            const rr = res.externalId && provider.refund ? await provider.refund(res.externalId, opt.price, `auto_${pay.id}_${opt.price}`) : null;
            if (rr?.ok) outcome = "done";
            else if (rr?.pending) outcome = "pending";
            else if (rr && rr.reason) reason = rr.reason;
          } catch (e) { console.error("extend instant refund", pay.id, (e as Error).message); }
          if (outcome === "done") await db.execute(sql`update app.payments set refund_status = 'done', refund_failure = null, refunded = ${opt.price}, meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ extendAutoRefunded: true, autoRefundPending: false, lastRefund: opt.price, refundAt: new Date() })}::jsonb where id = ${pay.id}`);
          else if (outcome === "pending") await db.execute(sql`update app.payments set refund_status = 'pending', refund_failure = null, meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ extendAutoRefunded: false, autoRefundPending: true, lastRefund: opt.price, refundAt: new Date() })}::jsonb where id = ${pay.id}`);
          else await db.execute(sql`update app.payments set refund_status = 'failed', refund_failure = ${reason}, meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ extendAutoRefunded: false, autoRefundPending: false, lastRefund: opt.price, refundAt: new Date() })}::jsonb where id = ${pay.id}`);
        }
        return fail(c, new PackActionError(out.error));
      }
      kickFiscal(db, cfg);
      const [fresh] = await db.select().from(payments).where(eq(payments.id, pay.id));
      return c.json(...(await paymentReply(db, user.id, fresh)));
    }
    try {
      const out = await db.transaction(async (tx) => {
        const res = await tx.execute(sql`select p.*, o.venue_id as "venueId", o.title, o.rules, v.name as "venueName",
            (select b.address from app.branches b where b.venue_id = v.id and b.active order by b.created_at limit 1) as address
          from app.packs p join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id where p.id = ${packId} and p.user_id = ${user.id} for update of p`);
        const p = res.rows[0] as { id: string; status: string; units_left: number; valid_until: Date; free_extend_used: boolean; offer_snapshot: unknown; rules: unknown; venueId: string; title: string; venueName: string; address: string | null } | undefined;
        if (!p) throw new PackActionError("not_found", 404);
        if (opt.price === 0) {
          const prevEv = (await tx.execute(sql`select meta from app.pack_events where pack_id = ${p.id} and type = 'extend' and meta->>'idempotencyKey' = ${b.data.idempotencyKey} limit 1`)).rows[0] as { meta?: { until?: string } } | undefined;
          if (prevEv) {
            const [rc] = await tx.select({ id: receipts.id, no: receipts.no }).from(receipts).where(and(eq(receipts.packId, p.id), eq(receipts.kind, "extend"))).orderBy(desc(receipts.createdAt)).limit(1);
            return { repeated: true, validUntil: prevEv.meta?.until ? new Date(prevEv.meta.until) : p.valid_until, receipt: rc ? { id: rc.id, no: "MD-" + rc.no } : null };
          }
        }
        if (p.status !== "active" && p.status !== "expired") throw new PackActionError("pack_" + p.status);
        if (p.units_left < 1) throw new PackActionError("no_units");
        if (!canExtendPack(p.offer_snapshot, p.rules)) throw new PackActionError("extend_disabled");
        if (opt.price === 0 && p.free_extend_used) throw new PackActionError("free_used");
        const used = await extendedDays(tx, p.id);
        if (used + opt.days > maxDays) throw new PackActionError("extend_limit", 409, { left: Math.max(0, maxDays - used), max: maxDays }); // бұғаттан кейін қайта тексеру (қатар екі сұрау)
        if (opt.price && cfg.PAYMENTS_MODE === "live") throw new PackActionError("payment_method_unavailable"); // нақты режимде ақылы ұзарту тек картамен (жоғарыдағы карта жолы)
        const [pay] = opt.price ? await tx.insert(payments).values({ userId: user.id, packId: p.id, provider: cfg.PAYMENTS_MODE, method: "test", amount: opt.price, status: "paid", paidAt: new Date(), externalId: "test_" + randomUUID(), idempotencyKey: b.data.idempotencyKey, meta: { kind: "extend", days: opt.days, price: opt.price, methodLabel: "Сынақ төлемі" } }).returning() : [undefined];
        return applyExtend(tx, p, opt.days, opt.price, pay?.id ?? null, b.data.idempotencyKey);
      });
      void onPackChanged(packId);
      return c.json({ ok: true, ...out });
    } catch (e) { return fail(c, e); }
  });
}

/** Ұзартуды қолдану (транзакция ішінде): мерзім, тарих, чек */
async function applyExtend(tx: Tx, p: { id: string; valid_until: Date; free_extend_used: boolean; venueId: string; title: string; venueName?: string; address?: string | null }, days: number, price: number, paymentId: string | null, idempotencyKey?: string) {
  const base = Math.max(Date.now(), new Date(p.valid_until).getTime());
  const until = new Date(base + days * 86400_000);
  await tx.update(packs).set({ validUntil: until, status: "active", freeExtendUsed: p.free_extend_used || price === 0 }).where(eq(packs.id, p.id));
  await tx.insert(packEvents).values({ packId: p.id, type: "extend", meta: { days, price, until, paymentId, ...(idempotencyKey ? { idempotencyKey } : {}) } });
  const now = new Date();
  const [rc] = await tx.insert(receipts).values({ kind: "extend", userId: (await tx.select({ u: packs.userId }).from(packs).where(eq(packs.id, p.id)))[0].u, packId: p.id, paymentId, venueId: p.venueId, total: price,
    public: { title: "Мерзімі ұзартылды", status: price ? "Төленді" : "Тегін", dateLocal: almaty(now), seller: { name: p.venueName ?? "Medeo", address: p.address ?? null, bin: null }, item: { title: p.title, days }, newUntil: almaty(until) },
    internal: { version: 1, days, price, free: price === 0, oldUntil: p.valid_until, newUntil: until, paymentId, status: { current: "done", history: [{ status: "done", at: now }] } } }).returning();
  return { validUntil: until, receipt: { id: rc.id, no: "MD-" + rc.no } };
}

/** Карта арқылы ұзарту расталды (бірден, 3-D Secure-ден кейін не вебхукпен). Идемпотентті. */
export async function finalizeExtend(db: Db, cfg: Config, paymentId: string): Promise<{ validUntil: Date } | { error: string }> {
  void cfg;
  const res = await db.transaction(async (tx) => {
    const lk = (await tx.execute(sql`select id, status, pack_id, meta from app.payments where id = ${paymentId} for update`)).rows[0] as { id: string; status: string; pack_id: string; meta: { days: number; price: number } } | undefined;
    if (!lk) return { error: "not_found" as const };
    if (lk.status === "failed" || lk.status === "refunded") return { error: "payment_" + lk.status };
    const r = await tx.execute(sql`select p.*, o.venue_id as "venueId", o.title, o.rules, v.name as "venueName",
        (select b.address from app.branches b where b.venue_id = v.id and b.active order by b.created_at limit 1) as address,
        u.deleted_at as "userDeletedAt"
      from app.packs p join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id join app.users u on u.id = p.user_id where p.id = ${lk.pack_id} for update of p`);
    const p = r.rows[0] as { id: string; status: string; units_left: number; valid_until: Date; free_extend_used: boolean; offer_snapshot: unknown; rules: unknown; venueId: string; title: string; venueName: string; address: string | null; userDeletedAt: Date | null };
    if (!p || p.userDeletedAt) return { error: "account_deleted" as const };
    if (lk.status === "paid") return { validUntil: p.valid_until };
    // Қайтарылған/қолданылған/рұқсаты өшірілген пакетті 3DS кейін тірілтуге болмайды (#35)
    if (p.status !== "active" && p.status !== "expired") return { error: "pack_" + p.status };
    if (p.units_left < 1) return { error: "no_units" as const };
    if (!canExtendPack(p.offer_snapshot, p.rules)) return { error: "extend_disabled" as const };
    const maxDays = (await getSettings(db)).extendMaxDays;
    if ((await extendedDays(tx, p.id)) + lk.meta.days > maxDays) return { error: "extend_limit" as const };
    await tx.update(payments).set({ status: "paid", paidAt: new Date() }).where(eq(payments.id, lk.id));
    const out = await applyExtend(tx, p, lk.meta.days, lk.meta.price, lk.id);
    return { validUntil: out.validUntil, packId: p.id };
  });
  if ("packId" in res && res.packId) {
    void onPackChanged(res.packId);
    return { validUntil: res.validUntil };
  }
  return res;
}
