// Нативті қосымшаның клиент экрандарына (Патша, 2026-11-30 бекіткен Figma нұсқалары):
// 1) Хабарламалар жәшігі — Figma 19-B «Хабарламалар · карточкалар», 06 профильдегі «Хабарлар» белгісі (оқылмағаны).
//    GET  /v1/me/inbox?before=<ISO>&limit=20 → { items, unread, next }
//    POST /v1/me/inbox/read { ids?: uuid[], all?: true } → { unread }
//    POST /v1/me/inbox/hide { ids: uuid[] } → { unread }   (жасыру: жәшікте көрінбейді, экспортта қалады)
// 2) Үнем — Figma 17-B «Айлар бағаны»: әр ай бағаны санат түсіне бөлінген (Тағам / Кофе / Шаштараз) + санат блоктары.
//    GET  /v1/me/savings?months=6 → { months: [{ month, total, byKind }], current: { month, total, full, paid, byKind, units, activePacks, avgPerUnit, deltaPrev }, allTime, lattePrice, byOffer }
//    Үнем = (бөлек баға × бірлік) − пакеттен жұмсалған құн. QR қолдану (болдырылмаған) + берілген тапсырыстар есептеледі.
// 3) Таңдаулылар — Figma 18-A: GET /v1/favorites → { count: { offers, venues }, items }; POST /v1/offers/:slug/favorite { on }
// 4) Мекемеге жазылу — Figma 12 A1/A2: GET /v1/follows; POST /v1/venues/:slug/follow { on } (жаңа ұсыныс хабары — notify.tick)
// 5) Қолдану тарихы — Figma 19-E: GET /v1/me/history?before=&limit= (QR + тапсырыс, үнем, чек нөмірі)
// 6) Дербес деректерді жүктеу: GET /v1/me/export (JSON файл, құпиясыз)
import { Hono } from "hono";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client.js";
import type { Env } from "../app.js";
import { langOf, loc } from "../core/i18n.js";
import { inboxVisible } from "../notify/inbox.js";
import { getSettings } from "../core/settings.js";

const KINDS = ["food", "coffee", "hair"] as const;
type Kind = (typeof KINDS)[number];
const zero = (): Record<Kind, number> => ({ food: 0, coffee: 0, hair: 0 });
/** Алматы уақытымен «YYYY-MM» */
const ym = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" }).slice(0, 7);

export function meExtraRoutes(db: Db) {
  const r = new Hono<Env>();
  const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];

  /** Оқылмағандар саны: өшірулі мүмкіндіктің хабарлары есептелмейді (inbox.ts), тек клиент жәшігі (#27) */
  const unreadOf = async (userId: string) => (await rows<{ n: number }>(sql`select count(*)::int as n from app.user_inbox where user_id = ${userId} and audience = 'client' and read_at is null and hidden_at is null ${inboxVisible((await getSettings(db)).features)}`))[0].n;
  r.get("/me/inbox", async (c) => {
    const u = c.get("user");
    const limit = Math.min(50, Math.max(1, Number(c.req.query("limit")) || 20));
    const beforeRaw = c.req.query("before");
    const before = beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? new Date(beforeRaw) : null;
    const lang = langOf(u.lang);
    const vis = inboxVisible((await getSettings(db)).features);
    const list = await rows<{ id: string; text_kk: string; text_ru: string; text_en: string | null; start: string | null; url: string | null; read_at: Date | null; created_at: Date }>(sql`
      select id, text_kk, text_ru, text_en, start, url, read_at, created_at from app.user_inbox
      where user_id = ${u.id} and audience = 'client' and hidden_at is null ${vis} ${before ? sql`and created_at < ${before}` : sql``}
      order by created_at desc, id desc limit ${limit + 1}`);
    const n = await unreadOf(u.id);
    const page = list.slice(0, limit);
    return c.json({
      ok: true, unread: n,
      items: page.map((x) => ({ id: x.id, text: loc(lang, x.text_kk, x.text_ru, x.text_en), start: x.start, url: x.url, read: Boolean(x.read_at), createdAt: new Date(x.created_at).toISOString() })),
      next: list.length > limit ? new Date(page[page.length - 1].created_at).toISOString() : null,
    });
  });

  const Read = z.union([z.object({ ids: z.array(z.string().uuid()).min(1).max(100) }).strict(), z.object({ all: z.literal(true) }).strict()]);
  r.post("/me/inbox/read", async (c) => {
    const u = c.get("user");
    const b = Read.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    if ("all" in b.data) await db.execute(sql`update app.user_inbox set read_at = now() where user_id = ${u.id} and audience = 'client' and read_at is null`);
    else await db.execute(sql`update app.user_inbox set read_at = now() where user_id = ${u.id} and audience = 'client' and read_at is null
      and id in (${sql.join(b.data.ids.map((id) => sql`${id}::uuid`), sql`, `)})`);
    const n = await unreadOf(u.id);
    return c.json({ ok: true, unread: n });
  });

  const Hide = z.object({ ids: z.array(z.string().uuid()).min(1).max(100) }).strict();
  r.post("/me/inbox/hide", async (c) => {
    const u = c.get("user");
    const b = Hide.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    await db.execute(sql`update app.user_inbox set hidden_at = now(), read_at = coalesce(read_at, now()) where user_id = ${u.id} and audience = 'client' and hidden_at is null
      and id in (${sql.join(b.data.ids.map((id) => sql`${id}::uuid`), sql`, `)})`);
    const n = await unreadOf(u.id);
    return c.json({ ok: true, unread: n });
  });

  r.get("/me/savings", async (c) => {
    const u = c.get("user");
    const months = Math.min(12, Math.max(1, Number(c.req.query("months")) || 6));
    // Айдың басы (Алматы): ағымдағы ай + алдыңғы (months-1) ай
    const now = new Date();
    const keys: string[] = [];
    // Ағымдағы ай — Алматы уақытымен (UTC бойынша есептесе, айдың соңғы түнінде 5 сағат бұрынғы айда қалып қоятын)
    const [cy, cm] = ym(now).split("-").map(Number);
    for (let i = months - 1; i >= 0; i--) keys.push(ym(new Date(Date.UTC(cy, cm - 1 - i, 15))));
    const from = `${keys[0]}-01`;
    const list = await rows<{ m: string; kind: Kind; saving: number; units: number; full: number; paid: number }>(sql`
      with used as (
        select r.created_at as at, r.units, r.amount, p.offer_id, coalesce((p.offer_snapshot->>'regularUnitPrice')::int, f0.regular_unit_price) as reg
        from app.redemptions r join app.packs p on p.id = r.pack_id join app.offers f0 on f0.id = p.offer_id
        where p.user_id = ${u.id} and r.cancelled_at is null and r.amount is not null
        union all
        select o.done_at as at, 1 as units, o.amount, p.offer_id, coalesce((p.offer_snapshot->>'regularUnitPrice')::int, f0.regular_unit_price) as reg
        from app.orders o join app.packs p on p.id = o.pack_id join app.offers f0 on f0.id = p.offer_id
        where o.user_id = ${u.id} and o.status = 'done' and o.done_at is not null and o.amount is not null
      )
      select to_char(timezone('Asia/Almaty', x.at), 'YYYY-MM') as m, v.kind,
        greatest(0, sum(x.reg * x.units - x.amount))::int as saving, sum(x.units)::int as units,
        sum(x.reg * x.units)::int as full, sum(x.amount)::int as paid
      from used x join app.offers f on f.id = x.offer_id join app.venues v on v.id = f.venue_id
      where timezone('Asia/Almaty', x.at) >= ${from}::date
      group by 1, 2`);
    const by = new Map(keys.map((k) => [k, { month: k, total: 0, units: 0, full: 0, paid: 0, byKind: zero() }]));
    for (const x of list) { const e = by.get(x.m); if (!e || !KINDS.includes(x.kind)) continue; e.byKind[x.kind] += x.saving; e.total += x.saving; e.units += x.units; e.full += x.full; e.paid += x.paid; }
    const out = keys.map((k) => by.get(k)!);
    const cur = out[out.length - 1], prev = out.length > 1 ? out[out.length - 2] : null;
    const [{ n }] = await rows<{ n: number }>(sql`select count(*)::int as n from app.packs where user_id = ${u.id} and status = 'active' and units_left > 0`);
    // «Пакеттер бойынша» (Figma 17-B): ағымдағы айдағы үнем ұсыныс бойынша, көбі жоғарыда
    const byOffer = await rows<{ slug: string; title: string; title_ru: string | null; title_en: string | null; venue: string; kind: Kind; photo: string | null; saving: number; units: number }>(sql`
      with used as (
        select r.created_at as at, r.units, r.amount, p.offer_id, coalesce((p.offer_snapshot->>'regularUnitPrice')::int, f0.regular_unit_price) as reg
        from app.redemptions r join app.packs p on p.id = r.pack_id join app.offers f0 on f0.id = p.offer_id
        where p.user_id = ${u.id} and r.cancelled_at is null and r.amount is not null
        union all
        select o.done_at as at, 1 as units, o.amount, p.offer_id, coalesce((p.offer_snapshot->>'regularUnitPrice')::int, f0.regular_unit_price) as reg
        from app.orders o join app.packs p on p.id = o.pack_id join app.offers f0 on f0.id = p.offer_id
        where o.user_id = ${u.id} and o.status = 'done' and o.done_at is not null and o.amount is not null
      )
      select f.slug, f.title, f.title_ru, f.title_en, v.name as venue, v.kind, f.photos[1] as photo, greatest(0, sum(x.reg * x.units - x.amount))::int as saving, sum(x.units)::int as units
      from used x join app.offers f on f.id = x.offer_id join app.venues v on v.id = f.venue_id
      where to_char(timezone('Asia/Almaty', x.at), 'YYYY-MM') = ${keys[keys.length - 1]}
      group by f.slug, f.title, f.title_ru, f.title_en, v.name, v.kind, f.photos[1] order by 8 desc limit 20`);
    // Duet 2 · 15 «Үнем» (883:14798): Medeo-мен барлық уақыттағы үнем және оны «шамамен N латте» деп көрсету үшін бір латтенің
    // әдеттегі бағасы (латте ұсыныстарының орташасы; жоқ болса — кофе санатының орташасы). Ақша ережесі емес — тек көрсету.
    const [{ alltime }] = await rows<{ alltime: number }>(sql`
      with used as (
        select r.units, r.amount, p.offer_id, coalesce((p.offer_snapshot->>'regularUnitPrice')::int, f0.regular_unit_price) as reg
        from app.redemptions r join app.packs p on p.id = r.pack_id join app.offers f0 on f0.id = p.offer_id
        where p.user_id = ${u.id} and r.cancelled_at is null and r.amount is not null
        union all
        select 1 as units, o.amount, p.offer_id, coalesce((p.offer_snapshot->>'regularUnitPrice')::int, f0.regular_unit_price) as reg
        from app.orders o join app.packs p on p.id = o.pack_id join app.offers f0 on f0.id = p.offer_id
        where o.user_id = ${u.id} and o.status = 'done' and o.done_at is not null and o.amount is not null
      )
      select coalesce(greatest(0, sum(x.reg * x.units - x.amount)), 0)::int as alltime from used x`);
    const [{ latte }] = await rows<{ latte: number | null }>(sql`
      select coalesce(
        (select round(avg(f.regular_unit_price)) from app.offers f where f.status = 'active' and (f.title ilike '%латте%' or f.title ilike '%latte%') and f.regular_unit_price > 0),
        (select round(avg(f.regular_unit_price)) from app.offers f join app.venues v on v.id = f.venue_id where f.status = 'active' and v.kind = 'coffee' and f.regular_unit_price > 0)
      )::int as latte`);
    return c.json({
      ok: true, currency: "KZT", allTime: alltime, lattePrice: latte ?? null,
      byOffer: byOffer.map((x) => ({ slug: x.slug, title: loc(langOf(u.lang), x.title, x.title_ru, x.title_en).split(" · ")[0], venue: x.venue, kind: x.kind, photo: x.photo, saving: x.saving, units: x.units })),
      months: out.map(({ month, total, byKind }) => ({ month, total, byKind })),
      // full — пакетсіз төлер еді (бөлек баға × бірлік), paid — пакетпен төлегені (Duet 2 · 15 «Пакетсіз … төлер едіңіз, … төледіңіз»)
      current: { ...cur, activePacks: n, avgPerUnit: cur.units ? Math.round(cur.total / cur.units) : 0, deltaPrev: prev ? cur.total - prev.total : null },
    });
  });

  // ♥ Таңдаулылар (Figma 18-A «Көлденең», профильдегі «5 ұсыныс · 2 мекеме»)
  r.get("/favorites", async (c) => {
    const u = c.get("user");
    const list = await rows<{ slug: string; title: string; title_ru: string | null; title_en: string | null; status: string; price: number; units: number; unit_name: string; regular_unit_price: number; photo: string | null; venue: string; venue_slug: string; kind: string; created_at: Date }>(sql`
      select f.slug, f.title, f.title_ru, f.title_en, f.status, f.price, f.units, f.unit_name, f.regular_unit_price, f.photos[1] as photo, v.name as venue, v.slug as venue_slug, v.kind, x.created_at
      from app.favorites x join app.offers f on f.id = x.offer_id join app.venues v on v.id = f.venue_id
      where x.user_id = ${u.id} order by x.created_at desc limit 200`);
    return c.json({
      ok: true, count: { offers: list.length, venues: new Set(list.map((x) => x.venue_slug)).size },
      items: list.map((x) => ({ slug: x.slug, title: loc(langOf(u.lang), x.title, x.title_ru, x.title_en), status: x.status, price: x.price, units: x.units, unitName: x.unit_name,
        discountPct: x.regular_unit_price * x.units > 0 ? Math.max(0, Math.round((1 - x.price / (x.regular_unit_price * x.units)) * 100)) : 0,
        photo: x.photo, venue: { name: x.venue, slug: x.venue_slug, kind: x.kind }, addedAt: new Date(x.created_at).toISOString() })),
    });
  });
  const On = z.object({ on: z.boolean() }).strict();
  r.post("/offers/:slug/favorite", async (c) => {
    const b = On.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [o] = await rows<{ id: string }>(sql`select id from app.offers where slug = ${c.req.param("slug")} and status in ('active', 'ended') limit 1`);
    if (!o) return c.json({ ok: false, error: "not_found" }, 404);
    const uid = c.get("user").id;
    if (b.data.on) await db.execute(sql`insert into app.favorites (user_id, offer_id) values (${uid}, ${o.id}) on conflict do nothing`);
    else await db.execute(sql`delete from app.favorites where user_id = ${uid} and offer_id = ${o.id}`);
    return c.json({ ok: true, on: b.data.on });
  });

  // 🔔 Мекемеге жазылу (Figma 12 A1/A2 «Хабарлама: рұқсат сұрау / қосулы»): жаңа ұсыныс шыққанда хабар келеді (notify.tick)
  r.get("/follows", async (c) => {
    const list = await rows<{ slug: string; name: string; kind: string }>(sql`select v.slug, v.name, v.kind from app.venue_follows x join app.venues v on v.id = x.venue_id
      where x.user_id = ${c.get("user").id} order by x.created_at desc limit 200`);
    return c.json({ ok: true, items: list });
  });
  r.post("/venues/:slug/follow", async (c) => {
    const b = On.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [v] = await rows<{ id: string }>(sql`select id from app.venues where slug = ${c.req.param("slug")} and status = 'active' limit 1`);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    const uid = c.get("user").id;
    if (b.data.on) await db.execute(sql`insert into app.venue_follows (user_id, venue_id) values (${uid}, ${v.id}) on conflict do nothing`);
    else await db.execute(sql`delete from app.venue_follows where user_id = ${uid} and venue_id = ${v.id}`);
    return c.json({ ok: true, on: b.data.on });
  });

  // 🧾 Қолдану тарихы (Figma 19-E): барлық пакет бойынша QR қолданулар мен берілген тапсырыстар, жаңасы жоғарыда.
  //    GET /v1/me/history?before=<ISO>&limit=30 → { items: [{ id, type: qr|order, at, units, title, venue, kind, address, amount, saved, cancelled, receiptNo, packId, offerSlug }], next }
  r.get("/me/history", async (c) => {
    const u = c.get("user");
    const limit = Math.min(100, Math.max(1, Number(c.req.query("limit")) || 30));
    const beforeRaw = c.req.query("before");
    const before = beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? new Date(beforeRaw) : null;
    const list = await rows<{ id: string; type: "qr" | "order"; at: Date; units: number; amount: number | null; cancelled: boolean; pack_id: string; slug: string; title: string; title_ru: string | null; title_en: string | null; regular: number;
      venue: string; kind: string; address: string; receipt_no: number | null }>(sql`
      with x as (
        select r.id, 'qr' as type, r.created_at as at, r.units, r.amount, r.cancelled_at is not null as cancelled, r.pack_id, r.branch_id
        from app.redemptions r join app.packs p on p.id = r.pack_id where p.user_id = ${u.id}
        union all
        select o.id, 'order', coalesce(o.done_at, o.created_at), 1, o.amount, false, o.pack_id, o.branch_id
        from app.orders o where o.user_id = ${u.id} and o.status = 'done'
      )
      select x.id, x.type, x.at, x.units, x.amount, x.cancelled, x.pack_id, f.slug, f.title, f.title_ru, f.title_en, coalesce((p.offer_snapshot->>'regularUnitPrice')::int, f.regular_unit_price) as regular, v.name as venue, v.kind, b.address,
        (select rc.no from app.receipts rc where rc.kind in ('use', 'order') and rc.user_id = ${u.id}
           and (rc.internal->>'redemptionId' = x.id::text or rc.internal->>'orderId' = x.id::text) limit 1) as receipt_no
      from x join app.packs p on p.id = x.pack_id join app.offers f on f.id = p.offer_id join app.venues v on v.id = f.venue_id join app.branches b on b.id = x.branch_id
      where ${before ? sql`x.at < ${before}` : sql`true`}
      order by x.at desc, x.id desc limit ${limit + 1}`);
    const page = list.slice(0, limit);
    return c.json({
      ok: true,
      items: page.map((x) => ({ id: x.id, type: x.type, at: new Date(x.at).toISOString(), units: x.units, packId: x.pack_id, offerSlug: x.slug, title: loc(langOf(u.lang), x.title, x.title_ru, x.title_en),
        venue: x.venue, kind: x.kind, address: x.address, amount: x.amount, saved: x.amount === null || x.cancelled ? 0 : Math.max(0, x.regular * x.units - x.amount),
        cancelled: x.cancelled, receiptNo: x.receipt_no ? `MD-${x.receipt_no}` : null })),
      next: list.length > limit ? new Date(page[page.length - 1].at).toISOString() : null,
    });
  });

  // 🧾 Сатып алу тарихы (Figma 23 P4): төленген және қайтарылған төлемдер, жаңасы жоғарыда.
  //    GET /v1/me/purchases?before=<ISO>&limit=30 → { items: [{ id, at, amount, bonus, total, method, label, auto, status, refunded, title, units, unitName, venue, kind, photo, packId }], next }
  r.get("/me/purchases", async (c) => {
    const u = c.get("user");
    const limit = Math.min(100, Math.max(1, Number(c.req.query("limit")) || 30));
    const beforeRaw = c.req.query("before");
    const before = beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? new Date(beforeRaw) : null;
    const list = await rows<{ id: string; at: Date; amount: number; status: string; method: string; refunded: number; refund_status: string | null; meta: Record<string, unknown> | null; pack_id: string | null;
      title: string | null; title_ru: string | null; title_en: string | null; units: number | null; unit_name: string | null; venue: string | null; kind: string | null; photo: string | null; brand: string | null; last4: string | null }>(sql`
      select y.id, coalesce(y.paid_at, y.created_at) as at, y.amount, y.status, y.method, y.refunded, y.refund_status, y.meta, y.pack_id,
        f.title, f.title_ru, f.title_en, f.units, f.unit_name, v.name as venue, v.kind, f.photos[1] as photo, pc.brand, pc.last4
      from app.payments y left join app.packs p on p.id = y.pack_id left join app.offers f on f.id = p.offer_id left join app.venues v on v.id = f.venue_id
      left join app.payment_cards pc on pc.id = y.card_id
      where y.user_id = ${u.id} and y.status in ('paid', 'refunded') ${before ? sql`and coalesce(y.paid_at, y.created_at) < ${before}` : sql``}
      order by 2 desc, y.id desc limit ${limit + 1}`);
    const page = list.slice(0, limit);
    const { features } = await getSettings(db);
    const bonusOn = features.bonus;
    return c.json({
      ok: true,
      items: page.map((x) => {
        const m = x.meta ?? {};
        const rawBonus = Number((m.bonus as { used?: number } | undefined)?.used ?? 0);
        const bonus = bonusOn ? rawBonus : 0;
        const count = Number(m.count ?? 1);
        const label = x.last4 ? `${x.brand ?? "Card"} •• ${x.last4}` : x.method === "kaspi" ? "Kaspi Pay" : x.method === "bonus" ? (bonusOn ? "Medeo бонусы" : "Medeo") : x.method === "card" ? "Банк картасы" : String(m.methodLabel ?? x.method);
        const status = x.status === "refunded" || (x.refund_status === "done" && ((x.amount === 0 && rawBonus > 0) || (x.refunded > 0 && x.refunded >= x.amount)))
          ? "refunded"
          : x.refund_status === "pending"
            ? "refunding"
            : x.refund_status === "failed"
              ? "refund_failed"
              : "paid";
        return { id: x.id, at: new Date(x.at).toISOString(), amount: x.amount, bonus, total: x.amount + rawBonus, method: x.method, label, auto: Boolean(m.auto),
          status, refundStatus: x.refund_status, refunded: x.refunded, count,
          title: x.title ? loc(langOf(u.lang), x.title, x.title_ru, x.title_en).split(" · ")[0] : null, units: x.units, unitName: x.unit_name, venue: x.venue, kind: x.kind, photo: x.photo, packId: x.pack_id };
      }),
      next: list.length > limit ? new Date(page[page.length - 1].at).toISOString() : null,
    });
  });

  // 📦 Дербес деректерді жүктеу (ҚР «Дербес деректер және оларды қорғау туралы» заңы: субъектінің өз деректеріне қол жеткізу құқығы).
  //    GET /v1/me/export → JSON файл. Құпиялар (токен, хэш, карта токені, IP) кірмейді. Шек: 10 минутта 3 рет (app.ts).
  r.get("/me/export", async (c) => {
    const u = c.get("user");
    const q = <T>(s: ReturnType<typeof sql>) => rows<T>(s);
    const [profile] = await q(sql`select first_name, last_name, username, phone, lang, city, notify, created_at, (pin_hash is not null) as has_pin from app.users where id = ${u.id}`);
    const data = {
      exportedAt: new Date().toISOString(), service: "Medeo",
      profile,
      signIn: await q(sql`select provider, case when provider = 'phone' then subject else null end as phone, created_at from app.user_identities where user_id = ${u.id}`),
      devices: await q(sql`select platform, device, app_version, created_at, last_used_at, revoked_at from app.auth_sessions where user_id = ${u.id} order by created_at desc`),
      packs: await q(sql`select f.title, v.name as venue, p.units_total, p.units_left, p.price_paid, p.status, p.source, p.valid_until, p.created_at
        from app.packs p join app.offers f on f.id = p.offer_id join app.venues v on v.id = f.venue_id where p.user_id = ${u.id} order by p.created_at desc`),
      payments: await q(sql`select no, amount, method, status, paid_at, created_at from app.payments where user_id = ${u.id} order by created_at desc`),
      cards: await q(sql`select brand, holder, exp_month, exp_year, created_at, removed_at from app.payment_cards where user_id = ${u.id}`),
      uses: await q(sql`select r.created_at, r.units, r.amount, r.cancelled_at, f.title, v.name as venue, b.address from app.redemptions r join app.packs p on p.id = r.pack_id
        join app.offers f on f.id = p.offer_id join app.venues v on v.id = f.venue_id join app.branches b on b.id = r.branch_id where p.user_id = ${u.id} order by r.created_at desc`),
      orders: await q(sql`select o.no, o.type, o.status, o.scheduled_at, o.created_at, o.done_at, b.address from app.orders o join app.branches b on b.id = o.branch_id where o.user_id = ${u.id} order by o.created_at desc`),
      gifts: await q(sql`select case when g.from_user_id = ${u.id} then 'sent' else 'received' end as direction, g.status, g.message, g.created_at, f.title
        from app.gifts g join app.packs p on p.id = g.pack_id join app.offers f on f.id = p.offer_id where g.from_user_id = ${u.id} or g.to_user_id = ${u.id} order by g.created_at desc`),
      reviews: await q(sql`select r.stars, r.text, r.tags, r.reply, r.created_at, v.name as venue from app.ratings r join app.venues v on v.id = r.venue_id where r.user_id = ${u.id} order by r.created_at desc`),
      complaints: await q(sql`select c.reason, c.text, c.status, c.reply, c.created_at, v.name as venue from app.complaints c join app.venues v on v.id = c.venue_id where c.user_id = ${u.id} order by c.created_at desc`),
      favorites: await q(sql`select f.title, v.name as venue, x.created_at from app.favorites x join app.offers f on f.id = x.offer_id join app.venues v on v.id = f.venue_id where x.user_id = ${u.id}`),
      follows: await q(sql`select v.name as venue, x.created_at from app.venue_follows x join app.venues v on v.id = x.venue_id where x.user_id = ${u.id}`),
      bonuses: await q(sql`select amount, "left", created_at from app.bonuses where user_id = ${u.id} order by created_at desc`).catch(() => []),
      notifications: await q(sql`select text_kk, text_ru, text_en, read_at, created_at from app.user_inbox where user_id = ${u.id} order by created_at desc limit 1000`),
    };
    return c.body(JSON.stringify(data, null, 2), 200, { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="medeo-data.json"`, "Cache-Control": "no-store" });
  });

  return r;
}
