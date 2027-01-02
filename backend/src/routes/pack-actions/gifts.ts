// Сыйлық: жіберу, қабылдау, бас тарту, 7 күннен кейін қайтару.
import { randomUUID } from "node:crypto";
import type { Hono, MiddlewareHandler } from "hono";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../../app.js";
import { maskPhone, normalizePhone } from "../../auth/native.js";
import { onPackChanged } from "../../bot/packCard.js";
import type { Config } from "../../core/config.js";
import { FEATURE_OFF, featureOn } from "../../core/settings.js";
import type { Db } from "../../db/client.js";
import { gifts, offers, packEvents, packs, receipts, users, venues } from "../../db/schema.js";
import type { Notifier } from "../../notify/index.js";
import { GIFT_DAYS } from "../purchases.js";
import { almaty, fail, PackActionError } from "./shared.js";

export function registerGiftRoutes(r: Hono<Env>, cfg: Config, db: Db, notify?: Notifier) {
  // Сыйлау өшірулі болса — /gifts* маршруттарының бәрі жабық
  const giftsGate: MiddlewareHandler<Env> = async (c, next) => { if (!(await featureOn(db, "gifts"))) return c.json(FEATURE_OFF, 409); await next(); };
  r.use("/gifts", giftsGate); r.use("/gifts/*", giftsGate);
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
        if (!g) throw new PackActionError("not_found", 404);
        if (g.from_user_id === u.id) throw new PackActionError("own_gift");
        if (g.to_username && g.to_username !== (u.username ?? "").toLowerCase()) throw new PackActionError("not_for_you");
        // Нөмір бойынша сыйлық (0047): алушының аккаунтындағы телефон (users.phone не телефонмен кіру жолы) сәйкес болуы керек
        if (g.to_phone) {
          const own = await tx.execute(sql`select 1 from app.users where id = ${u.id} and phone = ${g.to_phone}
            union all select 1 from app.user_identities where user_id = ${u.id} and provider = 'phone' and subject = ${g.to_phone} limit 1`);
          if (!own.rows.length) throw new PackActionError("not_for_you");
        }
        if (g.status !== "sent") throw new PackActionError("gift_" + g.status);
        if (new Date(g.expires_at).getTime() < Date.now()) throw new PackActionError("gift_expired");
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
        if (!g) throw new PackActionError("not_found", 404);
        if (g.from_user_id === u.id) throw new PackActionError("own_gift");
        if (g.to_user_id ? g.to_user_id !== u.id : g.to_username ? g.to_username !== (u.username ?? "").toLowerCase() : false) throw new PackActionError("not_for_you");
        if (g.to_phone && !g.to_user_id) {
          const own = await tx.execute(sql`select 1 from app.users where id = ${u.id} and phone = ${g.to_phone}
            union all select 1 from app.user_identities where user_id = ${u.id} and provider = 'phone' and subject = ${g.to_phone} limit 1`);
          if (!own.rows.length) throw new PackActionError("not_for_you");
        }
        if (g.status === "cancelled" || g.status === "returned") throw new PackActionError("gift_" + g.status);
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
        if (!g) throw new PackActionError("not_found", 404);
        if (g.status !== "sent") throw new PackActionError("gift_" + g.status);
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
