// Карта төлемі (src/payments): сақталған карталар, төлем күйі, 3-D Secure, провайдер вебхугы, бас тарту және ескірген төлемдерді жабу (#18, #23).
import { releaseBonus } from "../services/bonus.js";
import { Hono } from "hono";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../app.js";
import { devToolsFor, type Config } from "../core/config.js";
import { withAdvisoryLock, type Db } from "../db/client.js";
import { paymentCards, payments } from "../db/schema.js";
import { hostedProviders, kaspiProvider, paymentProvider, providerByName, type PaymentProvider, type WebhookEvent } from "../payments/index.js";
import { PaymentError } from "../payments/types.js";
import { finalizePurchase, paymentReply, saveCard } from "./purchases.js";
import { finalizeExtend } from "./pack-actions/index.js";
import { kickFiscal, settleFiscal } from "../fiscal/index.js";
import { finalizeRefund } from "../services/refund.js";
import type { Notifier } from "../notify/index.js";

/** Төлем түріне қарай аяқтау: сатып алу (пакет, сыйлық, қайта алу) не мерзімді ұзарту */
const finalizePayment = async (db: Db, cfg: Config, pay: typeof payments.$inferSelect) =>
  (pay.meta as { kind?: string } | null)?.kind === "extend" ? finalizeExtend(db, cfg, pay.id) : finalizePurchase(db, cfg, pay.id);

// Мерзімі белгісіз карта (банк беті айтпайды, мысалы Halyk) — expMonth = 0: қосымша мерзімді көрсетпейді
const cardDto = (x: typeof paymentCards.$inferSelect) => ({ id: x.id, brand: x.brand, last4: x.last4, exp: x.expMonth ? `${String(x.expMonth).padStart(2, "0")}/${String(x.expYear % 100).padStart(2, "0")}` : "", holder: x.holder });

/** Провайдер оқиғасын төлемге қолдану (вебхук та, күту бетіндегі тексеру де, cron да осы арқылы). */
export async function applyEvent(db: Db, cfg: Config, p: PaymentProvider, pay: typeof payments.$inferSelect, ev: WebhookEvent, notify?: Notifier): Promise<{ ok: true } | { ok: false; error: string; status: 409 }> {
  if (ev.status === "pending") return { ok: true };
  if (ev.accountId && pay.userId && ev.accountId !== pay.userId) { console.error("payment account mismatch", pay.id); return { ok: false, error: "account_mismatch", status: 409 }; }
  if (ev.status === "paid" && ev.amount !== undefined && Number(ev.amount) !== Number(pay.amount)) {
    console.error("payment amount mismatch", pay.id, ev.amount, pay.amount);
    await db.update(payments).set({ meta: sql`coalesce(${payments.meta}, '{}'::jsonb) || ${JSON.stringify({ amountMismatch: ev.amount })}::jsonb` }).where(eq(payments.id, pay.id));
    return { ok: false, error: "amount_mismatch", status: 409 };
  }
  const runAutoRefund = async (extId: string | null, sum: number, flagKey: "autoRefunded" | "extendAutoRefunded", fallbackReason: string) => {
    let outcome: "done" | "pending" | "failed" = "failed";
    let reason = fallbackReason;
    try {
      const rr = extId && p.refund ? await p.refund(extId, sum, `auto_${pay.id}_${sum}`) : null;
      if (rr?.ok) outcome = "done";
      else if (rr?.pending) outcome = "pending";
      else if (rr && rr.reason) reason = rr.reason;
    } catch (e) { console.error("auto refund", flagKey, pay.id, (e as Error).message); }
    const now = new Date();
    if (outcome === "done") {
      await db.execute(sql`update app.payments set refund_status = 'done', refund_failure = null, refunded = ${sum},
        meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ [flagKey]: true, autoRefundPending: false, lastRefund: sum, refundAt: now })}::jsonb where id = ${pay.id}`);
    } else if (outcome === "pending") {
      await db.execute(sql`update app.payments set refund_status = 'pending', refund_failure = null,
        meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ [flagKey]: false, autoRefundPending: true, lastRefund: sum, refundAt: now })}::jsonb where id = ${pay.id}`);
    } else {
      await db.execute(sql`update app.payments set refund_status = 'failed', refund_failure = ${reason},
        meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ [flagKey]: false, autoRefundPending: false, lastRefund: sum, refundAt: now })}::jsonb where id = ${pay.id}`);
    }
    return outcome;
  };
  // Біз «өтпеді» деп белгілеген төлемге кейін банктен «төленді» келсе — құлыппен бір рет автоматты қайтарамыз (#23, 47-құжат №3)
  if (ev.status === "paid" && pay.status === "failed") {
    const claimed = await db.transaction(async (tx) => {
      const [lk] = (await tx.execute(sql`select id, status, amount, external_id, meta from app.payments where id = ${pay.id} for update`)).rows as { id: string; status: string; amount: number; external_id: string | null; meta: { paidAfterFail?: boolean } | null }[];
      if (!lk || lk.status !== "failed" || lk.meta?.paidAfterFail) return null;
      await tx.execute(sql`update app.payments set external_id = coalesce(external_id, ${ev.externalId ?? null}),
        meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ paidAfterFail: true, paidAfterFailAt: new Date() })}::jsonb where id = ${lk.id}`);
      return lk;
    });
    if (!claimed) return { ok: true };
    const sum = Number(ev.amount ?? claimed.amount);
    const out = await runAutoRefund(claimed.external_id ?? ev.externalId ?? null, sum, "autoRefunded", "paid_after_fail");
    console.error("payment paid after failed", pay.id, out === "done" ? "refunded" : out === "pending" ? "refund pending" : "REFUND NEEDED");
    return { ok: true };
  }
  if (ev.status === "paid") {
    // #26: жойылған аккаунтқа кеш төлем келсе — карта сақтамай, пакет жасамай бір рет автоқайтарамыз
    if (pay.userId) {
      const [usr] = (await db.execute(sql`select deleted_at from app.users where id = ${pay.userId} limit 1`)).rows as { deleted_at: Date | null }[];
      if (!usr || usr.deleted_at) {
        const claimed = await db.transaction(async (tx) => {
          const [lk] = (await tx.execute(sql`select id, amount, external_id, meta from app.payments where id = ${pay.id} for update`)).rows as { id: string; amount: number; external_id: string | null; meta: { paidAfterDelete?: boolean } | null }[];
          if (!lk || lk.meta?.paidAfterDelete) return null;
          await tx.execute(sql`update app.payments set status = 'failed', failure = 'account_deleted', external_id = coalesce(external_id, ${ev.externalId ?? null}),
            meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ paidAfterDelete: true, paidAfterDeleteAt: new Date() })}::jsonb where id = ${lk.id}`);
          return lk;
        });
        if (!claimed) return { ok: true };
        const sum = Number(ev.amount ?? claimed.amount);
        await runAutoRefund(claimed.external_id ?? ev.externalId ?? null, sum, "autoRefunded", "account_deleted");
        return { ok: true };
      }
    }
    if (ev.externalId && !pay.externalId) {
      await db.update(payments).set({ externalId: ev.externalId })
        .where(and(eq(payments.id, pay.id), isNull(payments.externalId)));
      pay = { ...pay, externalId: ev.externalId };
    }
    if (ev.card && pay.userId) await saveCard(db, p.name, pay.userId, ev.card);
    const out = await finalizePayment(db, cfg, pay);
    if ("error" in out) {
      console.error("payment finalize", pay.id, out.error);
      if ((pay.meta as { kind?: string } | null)?.kind === "extend") {
        const claimed = await db.transaction(async (tx) => {
          const [lk] = (await tx.execute(sql`select id, amount, external_id, meta from app.payments where id = ${pay.id} for update`)).rows as { id: string; amount: number; external_id: string | null; meta: { extendAutoRefunded?: boolean } | null }[];
          if (!lk || lk.meta?.extendAutoRefunded !== undefined) return null;
          await tx.execute(sql`update app.payments set status = 'failed', failure = ${out.error}, external_id = coalesce(external_id, ${ev.externalId ?? null}),
            meta = coalesce(meta, '{}'::jsonb) || ${JSON.stringify({ extendAutoRefunded: false, extendAutoRefundAt: new Date() })}::jsonb where id = ${lk.id}`);
          return lk;
        });
        if (claimed) {
          const sum = Number(ev.amount ?? claimed.amount);
          await runAutoRefund(claimed.external_id ?? ev.externalId ?? null, sum, "extendAutoRefunded", out.error);
        }
      }
      return { ok: false, error: out.error, status: 409 };
    }
    kickFiscal(db, cfg);
    if ("autoRenewInfo" in out && out.autoRenewInfo) {
      const a = out.autoRenewInfo;
      await notify?.autoRenew(a.userId, a.title, a.titleRu, { ok: true, amount: a.amount, packId: a.packId }, a.titleEn);
    }
  } else {
    // paid/refunded күйінің үстінен failed жазылмайды, бонус тек нақты failed-ке өткенде қайтады (#23)
    const [upd] = await db.update(payments).set({
      status: "failed",
      failure: ev.reason ?? "declined",
      externalId: sql`coalesce(${payments.externalId}, ${ev.externalId ?? null})`,
    }).where(and(eq(payments.id, pay.id), inArray(payments.status, ["created", "pending"]))).returning({ id: payments.id });
    if (upd) await releaseBonus(db, pay.id);
  }
  return { ok: true };
}

/** Жоспарлы жұмыс (/cron/tick): ескірген аяқталмаған төлемдерді жабу және бонусты қайтару (#18, 47-құжат №4).
 *  Жабар алдында міндетті түрде p.check() арқылы банктен тексереді — өткен төлемді жоғалтпайды. */
export async function expireStalePayments(db: Db, cfg: Config, notify?: Notifier): Promise<{ expired: number; paid: number }> {
  const locked = await withAdvisoryLock(db, "medeo-expire-payments", async () => {
    let expired = 0; let paid = 0;
    const stale = await db.select().from(payments).where(sql`(
      (${payments.status} = 'created' and ${payments.createdAt} < now() - interval '5 minutes')
      or (${payments.status} = 'pending' and ${payments.provider} = 'xpayment' and ${payments.createdAt} < now() - interval '15 minutes')
      or (${payments.status} = 'pending' and ${payments.provider} <> 'xpayment' and ${payments.createdAt} < now() - interval '30 minutes')
    )`).orderBy(payments.createdAt).limit(50);
    for (const pay of stale) {
      const p = providerByName(cfg, pay.provider);
      if (pay.externalId && p?.check) {
        let ev: WebhookEvent | null = null;
        try { ev = await p.check(pay.externalId); }
        catch (e) { console.error("expire check", pay.id, (e as Error).message); continue; } // банк жауап бермесе — келесі tick-те қайта көреміз
        if (ev && ev.status === "paid") {
          const res = await applyEvent(db, cfg, p, pay, ev, notify);
          if (res.ok) paid++;
          continue;
        }
      }
      const [upd] = await db.update(payments).set({ status: "failed", failure: "expired" })
        .where(and(eq(payments.id, pay.id), inArray(payments.status, ["created", "pending"]))).returning({ id: payments.id });
      if (upd) { await releaseBonus(db, pay.id); expired++; }
    }
    return { expired, paid };
  });
  return locked.acquired ? locked.value : { expired: 0, paid: 0 };
}

export function paymentRoutes(cfg: Config, db: Db, notify?: Notifier) {
  const r = new Hono<Env>();

  r.get("/cards", async (c) => {
    const rows = await db.select().from(paymentCards).where(and(eq(paymentCards.userId, c.get("user").id), isNull(paymentCards.removedAt))).orderBy(desc(paymentCards.createdAt));
    return c.json({ ok: true, cards: rows.map(cardDto) });
  });
  r.post("/cards", async (c) => {
    const b = z.object({ cryptogram: z.string().min(8).max(4000) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const p = paymentProvider(cfg);
    try {
      const info = await p.tokenize(b.data.cryptogram, { id: c.get("user").id });
      return c.json({ ok: true, card: cardDto(await saveCard(db, p.name, c.get("user").id, info)) });
    } catch (e) { return c.json({ ok: false, error: e instanceof PaymentError ? e.code : "provider_error" }, 422); }
  });
  r.post("/cards/:id/remove", async (c) => {
    const id = c.req.param("id");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return c.json({ ok: false, error: "not_found" }, 404);
    const userId = c.get("user").id;
    const disabled = await db.transaction(async (tx) => {
      await tx.update(paymentCards).set({ removedAt: new Date() }).where(and(eq(paymentCards.id, id), eq(paymentCards.userId, userId), isNull(paymentCards.removedAt)));
      const rows = (await tx.execute(sql`update app.packs set auto_renew = false, auto_renew_card = null where user_id = ${userId} and auto_renew_card = ${id}::uuid and auto_renew returning id`)).rows as { id: string }[];
      for (const row of rows) {
        await tx.execute(sql`insert into app.pack_events (pack_id, type, units_delta, meta) values (${row.id}::uuid, 'auto_renew_off', 0, ${JSON.stringify({ via: "card_removed", cardId: id })}::jsonb)`);
      }
      return rows.length;
    });
    return c.json({ ok: true, disabledAutoRenew: disabled });
  });

  r.get("/payments/config", (c) => c.json({ ok: true, live: cfg.PAYMENTS_MODE === "live", kaspi: Boolean(kaspiProvider(cfg)), hosted: hostedProviders(cfg).map((p) => ({ id: p.name, test: Boolean(p.testMode), qr: Boolean(p.qr), installment: p.name === "halyk" && cfg.HALYK_INSTALLMENT === "on" })) }));

  r.post("/payments/qr-lookup", async (c) => {
    const b = z.object({ qr: z.string().min(10).max(1000) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [row] = (await db.execute(sql`select id, meta->>'confirmUrl' as url from app.payments where user_id = ${c.get("user").id} and status = 'pending'
      and meta->>'qr' = ${b.data.qr} and created_at > now() - interval '25 minutes' order by created_at desc limit 1`)).rows as { id: string; url: string | null }[];
    if (!row?.url) return c.json({ ok: false, error: "not_found" }, 404);
    return c.json({ ok: true, paymentId: row.id, confirmUrl: row.url });
  });

  r.get("/payments/:id", async (c) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.req.param("id"))) return c.json({ ok: false, error: "not_found" }, 404);
    let [pay] = await db.select().from(payments).where(and(eq(payments.id, c.req.param("id")), eq(payments.userId, c.get("user").id))).limit(1);
    if (!pay) return c.json({ ok: false, error: "not_found" }, 404);
    const p = providerByName(cfg, pay.provider);
    if (pay.status === "pending" && pay.externalId && p?.check) {
      try {
        const ev = await p.check(pay.externalId);
        if (ev && ev.status !== "pending") { await applyEvent(db, cfg, p, pay, ev, notify); [pay] = await db.select().from(payments).where(eq(payments.id, pay.id)); }
      } catch (e) { console.error("payment check", pay.id, (e as Error).message); }
    }
    return c.json(...(await paymentReply(db, c.get("user").id, pay)));
  });

  // Аяқталмаған төлемді клиенттің өзі жабуы («Бас тарту» / «Басқа тәсіл») — алдымен банктен тексереді (#18)
  r.post("/payments/:id/cancel", async (c) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.req.param("id"))) return c.json({ ok: false, error: "not_found" }, 404);
    const [pay] = await db.select().from(payments).where(and(eq(payments.id, c.req.param("id")), eq(payments.userId, c.get("user").id))).limit(1);
    if (!pay) return c.json({ ok: false, error: "not_found" }, 404);
    if (pay.status !== "created" && pay.status !== "pending") return c.json(...(await paymentReply(db, c.get("user").id, pay)));
    const p = providerByName(cfg, pay.provider);
    if (pay.externalId && p?.check) {
      let ev: WebhookEvent | null = null;
      try { ev = await p.check(pay.externalId); }
      catch { return c.json({ ok: false, error: "payment_check_failed" }, 409); }
      if (ev && ev.status === "paid") {
        await applyEvent(db, cfg, p, pay, ev, notify);
        const [fresh] = await db.select().from(payments).where(eq(payments.id, pay.id));
        return c.json(...(await paymentReply(db, c.get("user").id, fresh)));
      }
    }
    const [upd] = await db.update(payments).set({ status: "failed", failure: "cancelled" })
      .where(and(eq(payments.id, pay.id), inArray(payments.status, ["created", "pending"]))).returning({ id: payments.id });
    if (upd) { await releaseBonus(db, pay.id); return c.json({ ok: true, cancelled: true }); }
    const [fresh] = await db.select().from(payments).where(eq(payments.id, pay.id));
    return c.json(...(await paymentReply(db, c.get("user").id, fresh)));
  });

  r.post("/payments/:id/test-3ds", async (c) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.req.param("id"))) return c.json({ ok: false, error: "not_found" }, 404);
    if (cfg.PAYMENTS_MODE === "live" || paymentProvider(cfg).name !== "test") return c.json({ ok: false, error: "not_found" }, 404);
    const b = z.object({ approve: z.boolean() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [pay] = await db.select().from(payments).where(and(eq(payments.id, c.req.param("id")), eq(payments.userId, c.get("user").id), eq(payments.provider, "test"))).limit(1);
    if (!pay) return c.json({ ok: false, error: "not_found" }, 404);
    if (pay.status === "pending") {
      if (b.data.approve) {
        const out = await finalizePayment(db, cfg, pay);
        if ("error" in out) return c.json({ ok: false, error: out.error }, 409);
        if ("autoRenewInfo" in out && out.autoRenewInfo) {
          const a = out.autoRenewInfo;
          await notify?.autoRenew(a.userId, a.title, a.titleRu, { ok: true, amount: a.amount, packId: a.packId }, a.titleEn);
        }
      }
      else {
        const [upd] = await db.update(payments).set({ status: "failed", failure: "3ds_failed" })
          .where(and(eq(payments.id, pay.id), inArray(payments.status, ["created", "pending"]))).returning({ id: payments.id });
        if (upd) await releaseBonus(db, pay.id);
      }
    }
    const [fresh] = await db.select().from(payments).where(eq(payments.id, pay.id));
    return c.json(...(await paymentReply(db, c.get("user").id, fresh)));
  });

  r.post("/payments/:id/kaspi-simulate", async (c) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.req.param("id"))) return c.json({ ok: false, error: "not_found" }, 404);
    if (!devToolsFor(cfg, c.get("user").telegramId)) return c.json({ ok: false, error: "not_found" }, 404);
    const b = z.object({ outcome: z.enum(["paid", "declined", "expired", "failed"]) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [pay] = await db.select().from(payments).where(and(eq(payments.id, c.req.param("id")), eq(payments.userId, c.get("user").id), eq(payments.provider, "xpayment"))).limit(1);
    const p = kaspiProvider(cfg);
    if (!pay?.externalId || !p || !("simulate" in p)) return c.json({ ok: false, error: "not_found" }, 404);
    if (!(await (p as { simulate(id: string, o: string): Promise<boolean> }).simulate(pay.externalId, b.data.outcome))) return c.json({ ok: false, error: "simulate_failed" }, 409);
    return c.json({ ok: true });
  });
  return r;
}

export function paymentWebhookRoutes(cfg: Config, db: Db, notify?: import("../notify/index.js").Notifier) {
  const r = new Hono();
  r.post("/:provider", async (c) => {
    if (cfg.PAYMENTS_MODE === "live" && c.req.param("provider") === "test") return c.json({ ok: false, error: "not_found" }, 404);
    const p = providerByName(cfg, c.req.param("provider"));
    if (!p) return c.json({ ok: false, error: "not_found" }, 404);
    const raw = await c.req.text();
    const headers: Record<string, string> = {}; c.req.raw.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    const ev = await p.webhook({ headers, body: raw, query: c.req.query() });
    if (!ev) return c.json({ ok: false, error: "bad_signature" }, 401);
    let [pay] = ev.paymentId
      ? await db.select().from(payments).where(and(eq(payments.id, ev.paymentId), eq(payments.provider, p.name))).limit(1)
      : await db.select().from(payments).where(and(eq(payments.externalId, ev.externalId), eq(payments.provider, p.name))).limit(1);
    if (!pay && !ev.paymentId && p.name === "halyk" && /^\d{6,15}$/.test(ev.externalId)) {
      const orderNo = Number(ev.externalId);
      if (Number.isSafeInteger(orderNo)) {
        [pay] = await db.select().from(payments)
          .where(and(eq(payments.no, orderNo), eq(payments.provider, "halyk"), isNull(payments.externalId)))
          .limit(1);
      }
    }
    if (!pay) return c.json({ ok: true, ignored: true });
    if (ev.refund) {
      const st = ev.refund.status;
      if (st === "done") {
        // Екі фазалы қайтаруды (pendingRefund бар болса) вебхук арқылы аяқтау (#23 A)
        if ((pay.meta as { pendingRefund?: unknown } | null)?.pendingRefund) {
          await finalizeRefund(db, cfg, pay.id);
        } else {
          await db.execute(sql`update app.payments set
            refund_status = 'done',
            refund_failure = null,
            refunded = greatest(refunded, coalesce((meta->>'lastRefund')::int, amount)),
            meta = case
              when meta ? 'extendAutoRefunded' then coalesce(meta, '{}'::jsonb) || jsonb_build_object('extendAutoRefunded', true, 'autoRefundPending', false)
              when meta ? 'autoRefunded' or meta ? 'paidAfterFail' or meta ? 'paidAfterDelete' then coalesce(meta, '{}'::jsonb) || jsonb_build_object('autoRefunded', true, 'autoRefundPending', false)
              else meta
            end
            where id = ${pay.id} and refund_status is not null and refund_status <> 'done'`);
          await settleFiscal(db, cfg);
        }
        await notify?.refundResolved(pay.id, "done");
      } else {
        await db.execute(sql`update app.payments set refund_status = ${st}, refund_failure = ${ev.refund.reason ?? "declined"}
          where id = ${pay.id} and refund_status is not null and refund_status <> 'done'`);
        if (st === "failed") await notify?.refundResolved(pay.id, "failed");
      }
      return c.json({ ok: true });
    }
    const res = await applyEvent(db, cfg, p, pay, ev, notify);
    return res.ok ? c.json({ ok: true }) : c.json({ ok: false, error: res.error }, res.status);
  });
  return r;
}
