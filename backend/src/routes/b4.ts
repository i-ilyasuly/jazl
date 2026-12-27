// B4 · Сыйлық, мерзімді ұзарту, қайтару, бағалау. (Қайта алу мен көшіру — POST /v1/purchases {fromPackId}.)
// Ережелер (14-құжат): сыйлық 7 күн ішінде қабылданбаса — пакет жіберушіге қайтады; 30 күн мерзімі алушы қабылдаған сәттен басталады.
// Ұзарту: 7 күн — мекеменің бір реттік тегін мүмкіндігі, 14 күн — 1 000 ₸, 30 күн — 2 000 ₸ (баға серверде).
// Сыйлау мен ұзарту — қосымша мүмкіндіктер (settings.features: gifts, extendFree, extendPaid): өшірулі кезде 409 «feature_off».
// Қайтару: src/refund.ts (карта бөлігі провайдер арқылы, бонус бөлігі бонусқа, сыйлықты тек беруші).
import { payReturnUrl } from "../applinks.js";
import { kickFiscal } from "../fiscal/index.js";
import { randomUUID } from "node:crypto";
import { kickReviewAi } from "../reviewAi.js";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { and, avg, count, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../app.js";
import type { Config } from "../config.js";
import type { Db } from "../db/client.js";
import type { Notifier } from "../notify.js";
import { maskPhone, normalizePhone } from "../auth/native.js";
import { gifts, offers, packEvents, packs, paymentCards, payments, ratings, receipts, users, venues } from "../db/schema.js";
import { CardBody, GIFT_DAYS, paymentReply, resolveCard, saveCard } from "./purchases.js";
import { paymentProvider, providerByName } from "../payments/index.js";
import { PaymentError } from "../payments/types.js";
import { refundPack, RefundError } from "../refund.js";
import { FEATURE_OFF, featureOn, getSettings } from "../settings.js";
import { applyEvent } from "./payments.js";
import { onPackChanged } from "../bot/packCard.js";

const pgCode = (e: unknown): string | undefined => ((e as { code?: string; cause?: { code?: string } } | null)?.code ?? (e as { cause?: { code?: string } } | null)?.cause?.code);
const canExtendPack = (snap: unknown, rules: unknown): boolean => {
  const s = snap as { extend?: boolean } | null;
  if (s && typeof s.extend === "boolean") return s.extend;
  const r = rules as { extend?: boolean } | null;
  return r?.extend !== false;
};

export const EXTEND = [{ days: 7, price: 0 }, { days: 14, price: 1000 }, { days: 30, price: 2000 }] as const;
class B4Error extends Error { constructor(public code: string, public status: 400 | 404 | 409 = 409, public extra?: Record<string, unknown>) { super(code); } }
const almaty = (d: Date) => d.toLocaleString("ru-RU", { timeZone: "Asia/Almaty", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Клиент бұл пакетті осы уақытқа дейін неше күнге ұзартты (Басқару мен шағым бойынша ұзарту есептелмейді) */
export async function extendedDays(q: Db | Tx, packId: string): Promise<number> {
  const [x] = (await q.execute(sql`select coalesce(sum((meta->>'days')::int), 0)::int as d from app.pack_events where pack_id = ${packId} and type = 'extend' and meta->>'via' is null`)).rows as { d: number }[];
  return Number(x?.d ?? 0);
}

export function b4Routes(cfg: Config, db: Db, notify?: Notifier) {
  const r = new Hono<Env>();
  // Сыйлау өшірулі болса — /gifts* маршруттарының бәрі жабық
  const giftsGate: MiddlewareHandler<Env> = async (c, next) => { if (!(await featureOn(db, "gifts"))) return c.json(FEATURE_OFF, 409); await next(); };
  r.use("/gifts", giftsGate); r.use("/gifts/*", giftsGate);
  const fail = (c: Context<Env>, e: unknown) => { if (e instanceof B4Error) return c.json({ ok: false, error: e.code, ...(e.extra ?? {}) }, e.status); throw e; };

  // ── Бағалау: жұлдыз мекеменің рейтингіне және соңғы қолдану чегінің ішкі бөлігіне жазылады ──
  const Rate = z.object({ packId: z.string().uuid(), stars: z.number().int().min(1).max(5), tags: z.array(z.string().max(30)).max(8).default([]), text: z.string().max(500).optional() }).strict();
  r.post("/ratings", async (c) => {
    const b = Rate.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const user = c.get("user");
    const [p] = await db.select({ p: packs, o: offers }).from(packs).innerJoin(offers, eq(packs.offerId, offers.id)).where(and(eq(packs.id, b.data.packId), eq(packs.userId, user.id))).limit(1);
    if (!p) return c.json({ ok: false, error: "not_found" }, 404);
    // Баға тек нақты қызмет алғаннан кейін (Патша, 2026-11-18): кем дегенде бір қолдану не орындалған тапсырыс
    const [{ used }] = (await db.execute(sql`select (exists (select 1 from app.redemptions where pack_id = ${p.p.id} and cancelled_at is null)
      or exists (select 1 from app.orders where pack_id = ${p.p.id} and status = 'done')) as used`)).rows as { used: boolean }[];
    if (!used) return c.json({ ok: false, error: "not_used_yet" }, 409);
    // Белгілер бөлек (ұсыныс бетінде чип), мәтін — клиент жазғаны ғана. Мекемеге хабарламада екеуі бірге
    const tags = [...new Set(b.data.tags.map((x) => x.trim()).filter(Boolean))];
    const text = b.data.text?.trim() || null;
    // Бір пакетке — бір баға: қайта бағаласа, бұрынғысы ауыстырылады (рейтингті бір адам шексіз «құлата» алмайды)
    const [prev] = await db.select({ id: ratings.id }).from(ratings).where(and(eq(ratings.userId, user.id), eq(ratings.packId, p.p.id))).limit(1);
    // Мәтін не жұлдыз өзгерсе — Gemini қайта тексереді (сайттағы пікір ескі тексеріспен қалмауы үшін)
    if (prev) await db.update(ratings).set({ stars: b.data.stars, text, tags, aiStatus: "pending", aiAttempts: 0, aiConfidence: null }).where(eq(ratings.id, prev.id));
    else await db.insert(ratings).values({ userId: user.id, venueId: p.o.venueId, packId: p.p.id, stars: b.data.stars, text, tags }).onConflictDoNothing();
    await db.execute(sql`update app.receipts set internal = jsonb_set(internal, '{rating}', ${JSON.stringify({ stars: b.data.stars, tags: b.data.tags, text: b.data.text ?? null, at: new Date() })}::jsonb)
      where id = (select id from app.receipts where pack_id = ${p.p.id} and kind in ('use','order') order by created_at desc limit 1)`);
    const [agg] = await db.select({ a: avg(ratings.stars), n: count() }).from(ratings).where(eq(ratings.venueId, p.o.venueId));
    await db.update(venues).set({ rating: Math.round(Number(agg.a) * 10) / 10, reviewsCount: Number(agg.n) }).where(eq(venues.id, p.o.venueId));
    kickReviewAi(db, cfg);
    if (!prev) await notify?.review(p.o.venueId, b.data.stars, [tags.join(", "), text].filter(Boolean).join(" — ") || null);
    return c.json({ ok: true, updated: Boolean(prev), venueRating: Math.round(Number(agg.a) * 10) / 10 });
  });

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
          if (!p) throw new B4Error("not_found", 404);
          if (p.status !== "active" && p.status !== "expired") throw new B4Error("pack_" + p.status);
          if (p.units_left < 1) throw new B4Error("no_units");
          if (!canExtendPack(p.offer_snapshot, p.rules)) throw new B4Error("extend_disabled");
          const used = await extendedDays(tx, p.id);
          if (used + opt.days > maxDays) throw new B4Error("extend_limit", 409, { left: Math.max(0, maxDays - used), max: maxDays });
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
        return fail(c, new B4Error(out.error));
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
        if (!p) throw new B4Error("not_found", 404);
        if (opt.price === 0) {
          const prevEv = (await tx.execute(sql`select meta from app.pack_events where pack_id = ${p.id} and type = 'extend' and meta->>'idempotencyKey' = ${b.data.idempotencyKey} limit 1`)).rows[0] as { meta?: { until?: string } } | undefined;
          if (prevEv) {
            const [rc] = await tx.select({ id: receipts.id, no: receipts.no }).from(receipts).where(and(eq(receipts.packId, p.id), eq(receipts.kind, "extend"))).orderBy(desc(receipts.createdAt)).limit(1);
            return { repeated: true, validUntil: prevEv.meta?.until ? new Date(prevEv.meta.until) : p.valid_until, receipt: rc ? { id: rc.id, no: "MD-" + rc.no } : null };
          }
        }
        if (p.status !== "active" && p.status !== "expired") throw new B4Error("pack_" + p.status);
        if (p.units_left < 1) throw new B4Error("no_units");
        if (!canExtendPack(p.offer_snapshot, p.rules)) throw new B4Error("extend_disabled");
        if (opt.price === 0 && p.free_extend_used) throw new B4Error("free_used");
        const used = await extendedDays(tx, p.id);
        if (used + opt.days > maxDays) throw new B4Error("extend_limit", 409, { left: Math.max(0, maxDays - used), max: maxDays }); // бұғаттан кейін қайта тексеру (қатар екі сұрау)
        if (opt.price && cfg.PAYMENTS_MODE === "live") throw new B4Error("payment_method_unavailable"); // нақты режимде ақылы ұзарту тек картамен (жоғарыдағы карта жолы)
        const [pay] = opt.price ? await tx.insert(payments).values({ userId: user.id, packId: p.id, provider: cfg.PAYMENTS_MODE, method: "test", amount: opt.price, status: "paid", paidAt: new Date(), externalId: "test_" + randomUUID(), idempotencyKey: b.data.idempotencyKey, meta: { kind: "extend", days: opt.days, price: opt.price, methodLabel: "Сынақ төлемі" } }).returning() : [undefined];
        return applyExtend(tx, p, opt.days, opt.price, pay?.id ?? null, b.data.idempotencyKey);
      });
      void onPackChanged(packId);
      return c.json({ ok: true, ...out });
    } catch (e) { return fail(c, e); }
  });

  // ── Автожаңарту (src/autoRenew.ts): клиент өзі қосады/өшіреді; қосу үшін сақталған карта керек. Келісім уақыты жазылады. ──
  const Renew = z.object({ on: z.boolean(), cardId: z.string().uuid().optional() }).strict();
  r.post("/packs/:id/auto-renew", async (c) => {
    const b = Renew.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const user = c.get("user");
    const [row] = await db.select({ p: packs, o: offers, v: venues }).from(packs).innerJoin(offers, eq(packs.offerId, offers.id)).innerJoin(venues, eq(offers.venueId, venues.id))
      .where(and(eq(packs.id, c.req.param("id")), eq(packs.userId, user.id))).limit(1);
    if (!row) return c.json({ ok: false, error: "not_found" }, 404);
    const { p, o, v } = row;
    if (!b.data.on) {
      await db.update(packs).set({ autoRenew: false }).where(eq(packs.id, p.id));
      await db.insert(packEvents).values({ packId: p.id, type: "auto_renew_off", meta: {} });
      return c.json({ ok: true, autoRenew: false });
    }
    if (!["active", "used", "expired"].includes(p.status) || p.renewedTo) return c.json({ ok: false, error: "pack_" + p.status }, 409);
    // Біткен пакетте қосуға болмайды (бірден ақша алынып кетер еді) — оны «Қайта алу» арқылы аласыз
    if (p.unitsLeft < 1 || p.validUntil.getTime() < Date.now()) return c.json({ ok: false, error: "pack_finished" }, 409);
    // Ұсыныс пен мекеме белсенді, сатылым мерзімі өтпеген, көлем/баға/бос сағат жарамды (#21)
    const rules = (o.rules ?? {}) as { saleUntil?: string | null; offPeak?: { pct: number }; planOnly?: boolean };
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
    if (o.status !== "active" || v.status !== "active" || (rules.saleUntil && rules.saleUntil < today)) {
      return c.json({ ok: false, error: "offer_unavailable" }, 409);
    }
    const [ci] = (await db.execute(sql`select coalesce(sum(units_delta), 0)::int as n from app.pack_events where pack_id = ${p.id} and type = 'carry_in'`)).rows as { n: number }[];
    const boughtUnits = Number(p.unitsTotal) - Number(ci?.n ?? 0);
    const sizes = (o.sizes as { units: number; price: number }[] | null) ?? [];
    const size = boughtUnits === o.units ? { units: boughtUnits, price: o.price } : sizes.find((x) => x.units === boughtUnits);
    if (!size) return c.json({ ok: false, error: "offer_unavailable" }, 409);
    if (p.offPeak && (!rules.offPeak || !rules.planOnly)) return c.json({ ok: false, error: "offer_unavailable" }, 409);
    const nextPrice = p.offPeak && rules.offPeak ? Math.round((size.price * (100 - rules.offPeak.pct)) / 100 / 10) * 10 : size.price;
    if (nextPrice > p.pricePaid) return c.json({ ok: false, error: "price_changed", price: nextPrice }, 409);
    if (!b.data.cardId) return c.json({ ok: false, error: "card_required" }, 400);
    const [pc] = await db.select().from(paymentCards).where(and(eq(paymentCards.id, b.data.cardId), eq(paymentCards.userId, user.id), isNull(paymentCards.removedAt))).limit(1);
    if (!pc) return c.json({ ok: false, error: "card_not_found" }, 404);
    const prov = providerByName(cfg, pc.provider);
    if (!prov || (cfg.PAYMENTS_MODE === "live" && pc.provider === "test")) return c.json({ ok: false, error: "card_unavailable" }, 409);
    const at = new Date();
    await db.update(packs).set({ autoRenew: true, autoRenewCard: pc.id, autoRenewAt: at }).where(eq(packs.id, p.id));
    await db.insert(packEvents).values({ packId: p.id, type: "auto_renew_on", meta: { cardId: pc.id, at, ua: c.req.header("user-agent") ?? null } });
    return c.json({ ok: true, autoRenew: true, card: `${pc.brand} •• ${pc.last4}` });
  });

  // ── Қайтару (толық, қолданылмаған пакет): карта бөлігі — провайдер арқылы, бонус бөлігі — бонусқа (src/refund.ts) ──
  r.post("/packs/:id/refund", async (c) => {
    try { return c.json({ ok: true, ...(await refundPack(db, cfg, c.get("user").id, c.req.param("id"))) }); }
    catch (e) { if (e instanceof RefundError) return c.json({ ok: false, error: e.code, ...(e.reason ? { reason: e.reason } : {}) }, e.status); throw e; }
  });

  // ── Сыйлық ──
  const expireGift = (id: string) => returnGift(db, id, false, notify);

  r.get("/gifts", async (c) => {
    const u = c.get("user");
    const rows = await db.select({ g: gifts, o: offers, v: venues, from: users }).from(gifts).innerJoin(packs, eq(gifts.packId, packs.id)).innerJoin(offers, eq(packs.offerId, offers.id))
      .innerJoin(venues, eq(offers.venueId, venues.id)).innerJoin(users, eq(gifts.fromUserId, users.id)).where(or(eq(gifts.fromUserId, u.id), eq(gifts.toUserId, u.id))).orderBy(desc(gifts.createdAt));
    for (const x of rows) if (x.g.status === "sent" && x.g.expiresAt.getTime() < Date.now()) { await expireGift(x.g.id); x.g.status = "returned"; }
    return c.json({ ok: true, gifts: rows.map((x) => ({ id: x.g.id, code: x.g.code, dir: x.g.fromUserId === u.id ? "sent" : "got", status: x.g.status, title: x.o.title, titleRu: x.o.titleRu, titleEn: x.o.titleEn, venue: x.v.name,
      from: x.g.anonymous && x.g.fromUserId !== u.id ? null : x.from.firstName, message: x.g.message, expiresAt: x.g.expiresAt, createdAt: x.g.createdAt })) });
  });

  r.get("/gifts/:code", async (c) => {
    const [x] = await db.select({ g: gifts, o: offers, v: venues, from: users, p: { unitsTotal: packs.unitsTotal, offerSnapshot: packs.offerSnapshot } }).from(gifts).innerJoin(packs, eq(gifts.packId, packs.id)).innerJoin(offers, eq(packs.offerId, offers.id))
      .innerJoin(venues, eq(offers.venueId, venues.id)).innerJoin(users, eq(gifts.fromUserId, users.id)).where(eq(gifts.code, c.req.param("code"))).limit(1);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    if (x.g.status === "sent" && x.g.expiresAt.getTime() < Date.now()) { await expireGift(x.g.id); x.g.status = "returned"; }
    const me = c.get("user");
    const mine = x.g.fromUserId === me.id;
    let forMe = !x.g.toUsername || x.g.toUsername === (me.username ?? "").toLowerCase();
    if (forMe && x.g.toPhone) {
      const own = await db.execute(sql`select 1 from app.users where id = ${me.id} and phone = ${x.g.toPhone}
        union all select 1 from app.user_identities where user_id = ${me.id} and provider = 'phone' and subject = ${x.g.toPhone} limit 1`);
      forMe = own.rows.length > 0;
    }
    // Duet 2 · 18: алушы алғаш ашқанда «Ашылды» қадамы белгіленеді (жіберуші мен бөгде адам есепке алынбайды #37)
    if (!mine && forMe && !x.g.openedAt && x.g.status === "sent") { x.g.openedAt = new Date(); await db.update(gifts).set({ openedAt: x.g.openedAt }).where(eq(gifts.id, x.g.id)); }
    // Жіберушіге — алушының аты (аты + тегінің бас әрпі, іздеудегідей): қабылдаған адам не нөмірі Medeo-да тіркелген клиент
    let toName: string | null = null;
    if (mine && (x.g.toUserId || x.g.toPhone)) {
      const r = await db.execute(x.g.toUserId ? sql`select first_name, last_name from app.users where id = ${x.g.toUserId}`
        : sql`select x.first_name, x.last_name from app.users x where x.deleted_at is null and x.id <> ${me.id} and (x.phone = ${x.g.toPhone}
          or exists (select 1 from app.user_identities i where i.user_id = x.id and i.provider = 'phone' and i.subject = ${x.g.toPhone})) limit 1`);
      const f = r.rows[0] as { first_name: string | null; last_name: string | null } | undefined;
      toName = f ? [f.first_name, f.last_name ? f.last_name.slice(0, 1) + "." : null].filter(Boolean).join(" ") || null : null;
    }
    const validDays = Number((x.p.offerSnapshot as { validDays?: number } | null)?.validDays ?? x.o.validDays);
    return c.json({ ok: true, gift: { code: x.g.code, status: x.g.status, title: x.o.title, titleRu: x.o.titleRu, titleEn: x.o.titleEn, offerSlug: x.o.slug, venue: x.v.name, units: x.p.unitsTotal, validDays,
      photo: x.o.photos[0] ?? null, from: x.g.anonymous ? null : x.from.firstName, message: x.g.message, expiresAt: x.g.expiresAt, createdAt: x.g.createdAt, mine,
      openedAt: x.g.openedAt, thanked: Boolean(x.g.thankedAt), toName: mine ? toName : null, anonymous: x.g.anonymous,
      toUsername: x.g.toUsername, forMe } });
  });

  // Нөмір бойынша сыйлау (Figma 20 G1-C / G1-D): алушы Medeo-да бар ма — тек аты мен тегінің бас әрпі (жеке дерек ашылмайды).
  // Шектеу: /v1/gifts/* — минутына 20 сұрау (app.ts), өзіне және жойылған аккаунтқа — «табылмады».
  const LOOKUPS_PER_DAY = 30;
  r.post("/gifts/lookup", async (c) => {
    const u = c.get("user");
    const b = z.object({ phone: z.string().max(24) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const phone = normalizePhone(b.data.phone);
    if (!phone) return c.json({ ok: false, error: "bad_phone" }, 400);
    // Тәулігіне 30 іздеу (0050, AUD-Q02): нөмірлерді бағдарламамен сұрыптап, иелерінің атын жинауға жол бермейміз (жарыссыз)
    const allowed = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('gift_lookup:' || ${u.id}))`);
      const [lk] = (await tx.execute(sql`with old as (delete from app.gift_lookups where at < now() - interval '1 day')
        select count(*)::int as n from app.gift_lookups where user_id = ${u.id} and at > now() - interval '1 day'`)).rows as { n: number }[];
      if (lk.n >= LOOKUPS_PER_DAY) return false;
      await tx.execute(sql`insert into app.gift_lookups (user_id) values (${u.id})`);
      return true;
    });
    if (!allowed) return c.json({ ok: false, error: "too_many_lookups" }, 429);
    const res = await db.execute(sql`select x.id, x.first_name, x.last_name from app.users x
      where x.deleted_at is null and x.id <> ${u.id} and (x.phone = ${phone}
        or exists (select 1 from app.user_identities i where i.user_id = x.id and i.provider = 'phone' and i.subject = ${phone})) limit 1`);
    const f = res.rows[0] as { id: string; first_name: string | null; last_name: string | null } | undefined;
    if (!f) return c.json({ ok: true, found: false, phone: maskPhone(phone) });
    const name = [f.first_name, f.last_name ? f.last_name.slice(0, 1) + "." : null].filter(Boolean).join(" ") || null;
    return c.json({ ok: true, found: true, name, phone: maskPhone(phone) });
  });

  r.post("/gifts/:code/accept", async (c) => {
    const u = c.get("user");
    try {
      const out = await db.transaction(async (tx) => {
        const res = await tx.execute(sql`select * from app.gifts where code = ${c.req.param("code")} for update`);
        const g = res.rows[0] as { id: string; status: string; expires_at: Date; pack_id: string; from_user_id: string; to_username: string | null; to_phone: string | null } | undefined;
        if (!g) throw new B4Error("not_found", 404);
        if (g.from_user_id === u.id) throw new B4Error("own_gift");
        if (g.to_username && g.to_username !== (u.username ?? "").toLowerCase()) throw new B4Error("not_for_you");
        // Нөмір бойынша сыйлық (0047): алушының аккаунтындағы телефон (users.phone не телефонмен кіру жолы) сәйкес болуы керек
        if (g.to_phone) {
          const own = await tx.execute(sql`select 1 from app.users where id = ${u.id} and phone = ${g.to_phone}
            union all select 1 from app.user_identities where user_id = ${u.id} and provider = 'phone' and subject = ${g.to_phone} limit 1`);
          if (!own.rows.length) throw new B4Error("not_for_you");
        }
        if (g.status !== "sent") throw new B4Error("gift_" + g.status);
        if (new Date(g.expires_at).getTime() < Date.now()) throw new B4Error("gift_expired");
        const [o] = await tx.select({ d: offers.validDays, snap: packs.offerSnapshot }).from(packs).innerJoin(offers, eq(packs.offerId, offers.id)).where(eq(packs.id, g.pack_id));
        const days = Number((o.snap as { validDays?: number } | null)?.validDays ?? o.d);
        const until = new Date(Date.now() + days * 86400_000); // мерзім алушы қабылдаған сәттен
        await tx.update(gifts).set({ status: "accepted", toUserId: u.id }).where(eq(gifts.id, g.id));
        await tx.update(packs).set({ userId: u.id, status: "active", validUntil: until, source: "gift" }).where(eq(packs.id, g.pack_id));
        await tx.insert(packEvents).values({ packId: g.pack_id, type: "gift_accepted", meta: { giftId: g.id, from: g.from_user_id, to: u.id } });
        return { packId: g.pack_id, validUntil: until, giftId: g.id };
      });
      void notify?.giftUpdated(out.giftId, "accepted");
      void onPackChanged(out.packId);
      return c.json({ ok: true, packId: out.packId, validUntil: out.validUntil });
    } catch (e) { return fail(c, e); }
  });

  // «Рақмет айту» (Duet 2 · 18, алушы беті): алушы сыйлықты ашқан соң, қабылдамай-ақ, бір рет. Жіберушіге хабар барады.
  r.post("/gifts/:code/thanks", async (c) => {
    const u = c.get("user");
    try {
      const id = await db.transaction(async (tx) => {
        const res = await tx.execute(sql`select * from app.gifts where code = ${c.req.param("code")} for update`);
        const g = res.rows[0] as { id: string; status: string; from_user_id: string; to_user_id: string | null; to_username: string | null; to_phone: string | null; thanked_at: Date | null } | undefined;
        if (!g) throw new B4Error("not_found", 404);
        if (g.from_user_id === u.id) throw new B4Error("own_gift");
        if (g.to_user_id ? g.to_user_id !== u.id : g.to_username ? g.to_username !== (u.username ?? "").toLowerCase() : false) throw new B4Error("not_for_you");
        if (g.to_phone && !g.to_user_id) {
          const own = await tx.execute(sql`select 1 from app.users where id = ${u.id} and phone = ${g.to_phone}
            union all select 1 from app.user_identities where user_id = ${u.id} and provider = 'phone' and subject = ${g.to_phone} limit 1`);
          if (!own.rows.length) throw new B4Error("not_for_you");
        }
        if (g.status === "cancelled" || g.status === "returned") throw new B4Error("gift_" + g.status);
        if (g.thanked_at) return null; // бір рет қана — қайталанса үнсіз «ok»
        await tx.update(gifts).set({ thankedAt: new Date(), thankedBy: u.id }).where(eq(gifts.id, g.id));
        return g.id;
      });
      if (id) void notify?.giftThanks(id);
      return c.json({ ok: true });
    } catch (e) { return fail(c, e); }
  });

  r.post("/gifts/:code/cancel", async (c) => {
    const u = c.get("user");
    try {
      const packId = await db.transaction(async (tx) => {
        const res = await tx.execute(sql`select * from app.gifts where code = ${c.req.param("code")} and from_user_id = ${u.id} for update`);
        const g = res.rows[0] as { id: string; status: string; pack_id: string } | undefined;
        if (!g) throw new B4Error("not_found", 404);
        if (g.status !== "sent") throw new B4Error("gift_" + g.status);
        const [o] = await tx.select({ d: offers.validDays, snap: packs.offerSnapshot }).from(packs).innerJoin(offers, eq(packs.offerId, offers.id)).where(eq(packs.id, g.pack_id));
        const days = Number((o.snap as { validDays?: number } | null)?.validDays ?? o.d);
        await tx.update(gifts).set({ status: "cancelled" }).where(eq(gifts.id, g.id));
        await tx.update(packs).set({ status: "active", source: "purchase", validUntil: new Date(Date.now() + days * 86400_000) }).where(eq(packs.id, g.pack_id));
        await tx.insert(packEvents).values({ packId: g.pack_id, type: "gift_cancelled", meta: { giftId: g.id } });
        return g.pack_id;
      });
      void onPackChanged(packId);
      return c.json({ ok: true });
    } catch (e) { return fail(c, e); }
  });

  return r;
}
export { GIFT_DAYS };

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** Қабылданбаған сыйлықты жіберушіге қайтару: мерзімі өткенде не (force) сыйлау өшірілгенде */
async function returnGift(db: Db, id: string, force = false, notify?: Notifier) {
  const packId = await db.transaction(async (tx) => {
    const res = await tx.execute(sql`select * from app.gifts where id = ${id} for update`);
    const g = res.rows[0] as { id: string; status: string; expires_at: Date; pack_id: string } | undefined;
    if (!g || g.status !== "sent" || (!force && new Date(g.expires_at).getTime() > Date.now())) return null;
    await tx.update(gifts).set({ status: "returned" }).where(eq(gifts.id, g.id));
    const [o] = await tx.select({ d: offers.validDays, snap: packs.offerSnapshot }).from(packs).innerJoin(offers, eq(packs.offerId, offers.id)).where(eq(packs.id, g.pack_id));
    const days = Number((o.snap as { validDays?: number } | null)?.validDays ?? o.d);
    await tx.update(packs).set({ status: "active", source: "purchase", validUntil: new Date(Date.now() + days * 86400_000) }).where(eq(packs.id, g.pack_id));
    await tx.insert(packEvents).values({ packId: g.pack_id, type: "gift_returned", meta: { giftId: g.id } });
    return g.pack_id;
  });
  if (packId) {
    if (!force) void notify?.giftUpdated(id, "returned");
    void onPackChanged(packId);
  }
  return Boolean(packId);
}
/** Жоспарлы жұмыс: сыйлау қосулы болса — мерзімі өткендерін қайтарады (хабарламамен); өшірулі болса — барлық жолдағы сыйлықтарды хабарламасыз жіберушіге қайтарады (#37) */
export async function returnPendingGifts(db: Db, notify?: Notifier): Promise<number> {
  const giftsOn = await featureOn(db, "gifts");
  const list = giftsOn
    ? (await db.execute(sql`select id from app.gifts where status = 'sent' and expires_at <= now() order by expires_at limit 200`)).rows as { id: string }[]
    : (await db.execute(sql`select id from app.gifts where status = 'sent' order by created_at limit 200`)).rows as { id: string }[];
  let n = 0;
  for (const g of list) if (await returnGift(db, g.id, !giftsOn, notify)) n++;
  return n;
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
