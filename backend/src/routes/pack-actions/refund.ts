// Автожаңарту және толық қайтару.
import type { Hono } from "hono";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../../app.js";
import type { Config } from "../../core/config.js";
import type { Db } from "../../db/client.js";
import { offers, packEvents, packs, paymentCards, venues } from "../../db/schema.js";
import type { Notifier } from "../../notify/index.js";
import { providerByName } from "../../payments/index.js";
import { refundPack, RefundError } from "../../services/refund.js";

export function registerRefundRoutes(r: Hono<Env>, cfg: Config, db: Db, notify?: Notifier) {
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

}
