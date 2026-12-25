// Іздеу және карта (Figma 14 «Іздеу» A/B/D/E, 21 «Карта» A/B — Патша 2026-11-30 бекіткен). Ашық (кірусіз), каталог сияқты.
//   GET /v1/catalog/search?q=&kind=food|coffee|hair&lat=&lng=&sort=distance|price|discount|new|popular&limit=&offset=
//       → { items: [{ slug, title, titleRu, kind, category, price, units, unitName, discountPct, unitPrice, photo, promoted, status,
//                    venue: { slug, name, rating, reviews }, distanceKm, branch: { id, address, lat, lng } }], total, next }
//   GET /v1/catalog/map?minLat=&maxLat=&minLng=&maxLng=&kind= → { pins: [{ branchId, lat, lng, address, venue: {slug,name,kind,logoUrl}, offers, fromPrice, maxDiscount }] }
// Қашықтық — ең жақын белсенді филиалға дейін (гаверсинус, км). Мәтінмен іздеу: ұсыныс атауы (KZ/RU), санаты, мекеме аты — регистрсіз.
import { Hono } from "hono";
import { sql } from "drizzle-orm";
import type { Db } from "../db/client.js";

const num = (v: string | undefined, min: number, max: number) => { const n = Number(v); return v !== undefined && v !== "" && Number.isFinite(n) && n >= min && n <= max ? n : null; };
const KINDS = new Set(["food", "coffee", "hair"]);

export function searchRoutes(db: Db) {
  const r = new Hono();
  const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];

  r.get("/search", async (c) => {
    const q = (c.req.query("q") ?? "").trim().slice(0, 60).toLowerCase();
    const kind = c.req.query("kind"); const k = kind && KINDS.has(kind) ? kind : null;
    const cityQ = (c.req.query("city") ?? "").trim().toLowerCase();
    const city = /^[a-z0-9_-]{2,40}$/.test(cityQ) ? cityQ : null;
    const lat = num(c.req.query("lat"), -90, 90), lng = num(c.req.query("lng"), -180, 180);
    const geo = lat !== null && lng !== null;
    const sortQ = c.req.query("sort") ?? (geo ? "distance" : "popular");
    const sort = ["distance", "price", "discount", "new", "popular"].includes(sortQ) && (sortQ !== "distance" || geo) ? sortQ : "popular";
    const limit = num(c.req.query("limit"), 1, 50) ?? 20, offset = num(c.req.query("offset"), 0, 10000) ?? 0;
    const like = `%${q.replace(/[%_\\]/g, (m) => "\\" + m)}%`;
    const dist = geo ? sql`(6371 * 2 * asin(sqrt(power(sin(radians(b.lat - ${lat}) / 2), 2) + cos(radians(${lat})) * cos(radians(b.lat)) * power(sin(radians(b.lng - ${lng}) / 2), 2))))` : sql`null::float`;
    const order = { distance: sql`distance_km asc nulls last`, price: sql`price asc`, discount: sql`discount_pct desc`, new: sql`created_at desc`, popular: sql`promoted desc, sold desc` }[sort as "popular"];
    const list = await rows<{ slug: string; title: string; title_ru: string | null; kind: string; category: string | null; price: number; units: number; unit_name: string; discount_pct: number;
      photo: string | null; promoted: boolean; status: string; created_at: Date; sold: number; v_slug: string; v_name: string; rating: number | null; reviews: number;
      distance_km: number | null; branch_id: string | null; address: string | null; blat: number | null; blng: number | null; total: number }>(sql`
      with base as (
        select f.slug, f.title, f.title_ru, f.kind, f.category, f.price, f.units, f.unit_name, f.photos[1] as photo, f.promoted, f.status, f.created_at,
          greatest(0, round((1 - f.price::numeric / nullif(f.regular_unit_price * f.units, 0)) * 100))::int as discount_pct,
          (select count(*) from app.packs p where p.offer_id = f.id and p.status not in ('pending_payment', 'refunded') and p.source <> 'carry')::int as sold,
          v.slug as v_slug, v.name as v_name, v.rating, v.reviews_count as reviews,
          nb.id as branch_id, nb.address, nb.lat as blat, nb.lng as blng, nb.d as distance_km
        from app.offers f join app.venues v on v.id = f.venue_id
        left join lateral (select b.id, b.address, b.lat, b.lng, ${dist} as d from app.branches b
          where b.venue_id = v.id and b.active and b.lat is not null order by d asc nulls last limit 1) nb on true
        where f.status = 'active' and v.status = 'active'
          ${city ? sql`and v.city = ${city}` : sql``}
          ${k ? sql`and f.kind = ${k}` : sql``}
          ${q ? sql`and (lower(f.title) like ${like} or lower(coalesce(f.title_ru, '')) like ${like} or lower(coalesce(f.category, '')) like ${like} or lower(v.name) like ${like})` : sql``}
      )
      select *, count(*) over ()::int as total from base order by ${order}, slug limit ${limit} offset ${offset}`);
    const total = list[0]?.total ?? 0;
    return c.json({
      ok: true, sort, total, next: offset + list.length < total ? offset + list.length : null,
      items: list.map((x) => ({ slug: x.slug, title: x.title, titleRu: x.title_ru, kind: x.kind, category: x.category, price: x.price, units: x.units, unitName: x.unit_name,
        unitPrice: Math.round(x.price / Math.max(1, x.units)), discountPct: x.discount_pct, photo: x.photo, promoted: x.promoted, status: x.status, sold: x.sold,
        venue: { slug: x.v_slug, name: x.v_name, rating: x.rating, reviews: x.reviews },
        distanceKm: x.distance_km === null ? null : Math.round(x.distance_km * 10) / 10,
        branch: x.branch_id ? { id: x.branch_id, address: x.address, lat: x.blat, lng: x.blng } : null })),
    }, 200, { "Cache-Control": "public, max-age=30" });
  });

  r.get("/map", async (c) => {
    const minLat = num(c.req.query("minLat"), -90, 90), maxLat = num(c.req.query("maxLat"), -90, 90);
    const minLng = num(c.req.query("minLng"), -180, 180), maxLng = num(c.req.query("maxLng"), -180, 180);
    if (minLat === null || maxLat === null || minLng === null || maxLng === null || minLat > maxLat || minLng > maxLng) return c.json({ ok: false, error: "bad_bbox" }, 400);
    if (maxLat - minLat > 5 || maxLng - minLng > 5) return c.json({ ok: false, error: "bbox_too_large" }, 400);
    const kind = c.req.query("kind"); const k = kind && KINDS.has(kind) ? kind : null;
    const cityQ = (c.req.query("city") ?? "").trim().toLowerCase();
    const city = /^[a-z0-9_-]{2,40}$/.test(cityQ) ? cityQ : null;
    const pins = await rows<{ branch_id: string; lat: number; lng: number; address: string; slug: string; name: string; kind: string; logo_url: string | null; offers: number; from_price: number | null; max_discount: number | null }>(sql`
      select b.id as branch_id, b.lat, b.lng, b.address, v.slug, v.name, v.kind, v.logo_url,
        count(f.id)::int as offers, min(f.price)::int as from_price,
        max(greatest(0, round((1 - f.price::numeric / nullif(f.regular_unit_price * f.units, 0)) * 100)))::int as max_discount
      from app.branches b join app.venues v on v.id = b.venue_id join app.offers f on f.venue_id = v.id and f.status = 'active'
      where b.active and v.status = 'active' and b.lat between ${minLat} and ${maxLat} and b.lng between ${minLng} and ${maxLng} ${city ? sql`and v.city = ${city}` : sql``} ${k ? sql`and v.kind = ${k}` : sql``}
      group by b.id, v.id limit 500`);
    return c.json({ ok: true, pins: pins.map((p) => ({ branchId: p.branch_id, lat: p.lat, lng: p.lng, address: p.address,
      venue: { slug: p.slug, name: p.name, kind: p.kind, logoUrl: p.logo_url }, offers: p.offers, fromPrice: p.from_price, maxDiscount: p.max_discount })) },
      200, { "Cache-Control": "public, max-age=60" });
  });
  return r;
}
