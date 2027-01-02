// Бағалау: жұлдыз мекеменің рейтингіне және соңғы қолдану чегінің ішкі бөлігіне жазылады.
import type { Hono } from "hono";
import { and, avg, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../../app.js";
import type { Config } from "../../core/config.js";
import type { Db } from "../../db/client.js";
import { offers, packs, ratings, venues } from "../../db/schema.js";
import type { Notifier } from "../../notify/index.js";
import { kickReviewAi } from "../../services/reviewAi.js";

export function registerReviewRoutes(r: Hono<Env>, cfg: Config, db: Db, notify?: Notifier) {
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
}
