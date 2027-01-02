// Іздеу және карта (Figma 14 «Іздеу» A/B/D/E, 21 «Карта» A/B — Патша 2026-11-30 бекіткен). Ашық (кірусіз), каталог сияқты.
//   GET /v1/catalog/search?q=&kind=food|coffee|hair&lat=&lng=&sort=distance|price|discount|new|popular&limit=&offset=
//       → { items: [{ slug, title, titleRu, kind, category, price, units, unitName, discountPct, unitPrice, photo, promoted, status,
//                    venue: { slug, name, rating, reviews }, distanceKm, branch: { id, address, lat, lng } }], total, next }
//   GET /v1/catalog/map?minLat=&maxLat=&minLng=&maxLng=&kind= → { pins: [{ branchId, lat, lng, address, venue: {slug,name,kind,logoUrl}, offers, fromPrice, maxDiscount }] }
// Қашықтық — ең жақын белсенді филиалға дейін (гаверсинус, км). Мәтінмен іздеу: ұсыныс атауы (KZ/RU), санаты, мекеме аты — регистрсіз.
import { Hono } from "hono";
import { sql } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { branchDisplayStatus } from "../core/hours.js";

const num = (v: string | undefined, min: number, max: number) => { const n = Number(v); return v !== undefined && v !== "" && Number.isFinite(n) && n >= min && n <= max ? n : null; };
const KINDS = new Set(["food", "coffee", "hair"]);
const MONTH = sql`(date_trunc('month', now() at time zone 'Asia/Almaty') at time zone 'Asia/Almaty')`;
const HOLDS = sql`p.status <> 'refunded' and p.source <> 'carry' and p.created_at >= ${MONTH}
  and (p.status <> 'pending_payment' or (p.created_at > now() - interval '2 hours'
    and exists (select 1 from app.payments y where (y.pack_id = p.id or (y.meta->'packIds') @> to_jsonb(p.id::text)) and y.status in ('created','pending'))))`;
const SELLABLE = sql`f.status = 'active'
  and (f.rules->>'saleUntil' is null or (f.rules->>'saleUntil')::date >= (now() at time zone 'Asia/Almaty')::date)
  and (case when jsonb_typeof(f.rules->'monthlyLimit') = 'number' and (f.rules->>'monthlyLimit')::int > 0
       then (select count(*) from app.packs p where p.offer_id = f.id and ${HOLDS}) + coalesce(case when v.demo and jsonb_typeof(f.details->'demo'->'month') = 'number' then (f.details->'demo'->>'month')::int end, 0) < (f.rules->>'monthlyLimit')::int
       else true end)`;
const BRANCH_ALLOWED = sql`(case when jsonb_typeof(f.rules->'branches') = 'array' and jsonb_array_length(f.rules->'branches') > 0
  then ((f.rules->'branches') @> to_jsonb(b.id::text)
    or not exists (select 1 from app.branches b2 where b2.venue_id = f.venue_id and b2.active and (f.rules->'branches') @> to_jsonb(b2.id::text)))
  else true end)`;

export function searchRoutes(db: Db) {
  const r = new Hono();
  const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];

  r.get("/search", async (c) => {
    const q = (c.req.query("q") ?? "").trim().slice(0, 60).toLowerCase();
    const kind = c.req.query("kind"); const k = kind && KINDS.has(kind) ? kind : null;
    const cityQ = (c.req.query("city") ?? "").trim().toLowerCase();
    const city = /^[a-z0-9_-]{2,40}$/.test(cityQ) ? cityQ : null;
    const openNow = c.req.query("openNow") === "1" || c.req.query("open") === "1";
    const lat = num(c.req.query("lat"), -90, 90), lng = num(c.req.query("lng"), -180, 180);
    const geo = lat !== null && lng !== null;
    const sortQ = c.req.query("sort") ?? (geo ? "distance" : "popular");
    const sort = ["distance", "price", "discount", "new", "popular"].includes(sortQ) && (sortQ !== "distance" || geo) ? sortQ : "popular";
    const limit = num(c.req.query("limit"), 1, 50) ?? 20, offset = num(c.req.query("offset"), 0, 10000) ?? 0;
    const like = `%${q.replace(/[%_\\]/g, (m) => "\\" + m)}%`;
    const dist = geo ? sql`(6371 * 2 * asin(sqrt(power(sin(radians(b.lat - ${lat}) / 2), 2) + cos(radians(${lat})) * cos(radians(b.lat)) * power(sin(radians(b.lng - ${lng}) / 2), 2))))` : sql`null::float`;
    const order = { distance: sql`distance_km asc nulls last`, price: sql`price asc`, discount: sql`discount_pct desc`, new: sql`created_at desc`, popular: sql`promoted desc, sold desc` }[sort as "popular"];
    const now = new Date();
    const rawList = await rows<{ id: string; slug: string; title: string; title_ru: string | null; title_en: string | null; kind: string; category: string | null; price: number; units: number; unit_name: string; discount_pct: number;
      photo: string | null; promoted: boolean; status: string; created_at: Date; sold: number; v_id: string; v_slug: string; v_name: string; rating: number | null; reviews: number;
      distance_km: number | null; branch_id: string | null; address: string | null; blat: number | null; blng: number | null; only_branches: string[] | null }>(sql`
      with base as (
        select f.id, f.slug, f.title, f.title_ru, f.title_en, f.kind, f.category, f.price, f.units, f.unit_name, f.photos[1] as photo, f.promoted, f.status, f.created_at,
          f.rules->'branches' as only_branches,
          greatest(0, round((1 - f.price::numeric / nullif(f.regular_unit_price * f.units, 0)) * 100))::int as discount_pct,
          (select count(*) from app.packs p where p.offer_id = f.id and p.status not in ('pending_payment', 'refunded') and p.source <> 'carry')::int as sold,
          v.id as v_id, v.slug as v_slug, v.name as v_name, v.rating, v.reviews_count as reviews,
          nb.id as branch_id, nb.address, nb.lat as blat, nb.lng as blng, nb.d as distance_km
        from app.offers f join app.venues v on v.id = f.venue_id
        left join lateral (select b.id, b.address, b.lat, b.lng, ${dist} as d from app.branches b
          where b.venue_id = v.id and b.active and ${BRANCH_ALLOWED} and b.lat is not null order by d asc nulls last limit 1) nb on true
        where ${SELLABLE} and v.status = 'active'
          ${city ? sql`and v.city = ${city}` : sql``}
          ${k ? sql`and f.kind = ${k}` : sql``}
          ${q ? sql`and (lower(f.title) like ${like} or lower(coalesce(f.title_ru, '')) like ${like} or lower(coalesce(f.title_en, '')) like ${like} or lower(coalesce(f.category, '')) like ${like} or lower(v.name) like ${like} or lower(coalesce(f.details->>'packName', '')) like ${like} or lower(coalesce(f.details->>'packNameRu', '')) like ${like} or lower(coalesce(f.details->>'packNameEn', '')) like ${like} or lower(coalesce((f.details->'keywords')::text, '')) like ${like})` : sql``}
      )
      select * from base order by ${order}, slug`);
    let filtered = rawList;
    if (openNow && rawList.length) {
      const vIds = [...new Set(rawList.map((x) => x.v_id))];
      const brRows = await rows<{ id: string; venue_id: string; hours: unknown; is_247: boolean; closed_until: Date | null; closed_reason: string | null; holidays: unknown }>(sql`
        select id, venue_id, hours, is_247, closed_until, closed_reason, holidays from app.branches where active and venue_id in (${sql.join(vIds.map((id) => sql`${id}`), sql`, `)})`);
      const openSet = new Set(brRows.filter((b) => branchDisplayStatus({ hours: b.hours, is247: b.is_247, closedUntil: b.closed_until ? new Date(b.closed_until) : null, closedReason: b.closed_reason, holidays: b.holidays }, now).open).map((b) => b.id));
      const byVenue = new Map<string, string[]>();
      for (const b of brRows) { const arr = byVenue.get(b.venue_id) ?? []; arr.push(b.id); byVenue.set(b.venue_id, arr); }
      filtered = rawList.filter((x) => {
        const allIds = byVenue.get(x.v_id) ?? [];
        const matched = Array.isArray(x.only_branches) && x.only_branches.length ? x.only_branches.filter((id) => allIds.includes(id)) : [];
        const allow = matched.length ? matched : allIds;
        return allow.some((id) => openSet.has(id));
      });
    }
    const total = filtered.length;
    const list = filtered.slice(offset, offset + limit);
    return c.json({
      ok: true, sort, total, next: offset + list.length < total ? offset + list.length : null,
      items: list.map((x) => ({ slug: x.slug, title: x.title, titleRu: x.title_ru, titleEn: x.title_en ?? null, kind: x.kind, category: x.category, price: x.price, units: x.units, unitName: x.unit_name,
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
    const openNow = c.req.query("openNow") === "1" || c.req.query("open") === "1";
    const pins = await rows<{ branch_id: string; lat: number; lng: number; address: string; slug: string; name: string; kind: string; logo_url: string | null; offers: number; from_price: number | null; max_discount: number | null;
      hours: unknown; is_247: boolean; closed_until: Date | null; closed_reason: string | null; holidays: unknown }>(sql`
      select b.id as branch_id, b.lat, b.lng, b.address, b.hours, b.is_247, b.closed_until, b.closed_reason, b.holidays, v.slug, v.name, v.kind, v.logo_url,
        count(f.id)::int as offers, min(f.price)::int as from_price,
        max(greatest(0, round((1 - f.price::numeric / nullif(f.regular_unit_price * f.units, 0)) * 100)))::int as max_discount
      from app.branches b join app.venues v on v.id = b.venue_id join app.offers f on f.venue_id = v.id and ${SELLABLE} and ${BRANCH_ALLOWED}
      where b.active and v.status = 'active' and b.lat between ${minLat} and ${maxLat} and b.lng between ${minLng} and ${maxLng} ${city ? sql`and v.city = ${city}` : sql``} ${k ? sql`and f.kind = ${k}` : sql``}
      group by b.id, v.id limit 500`);
    const now = new Date();
    const mapped = pins.map((p) => {
      const st = branchDisplayStatus({ hours: p.hours, is247: p.is_247, closedUntil: p.closed_until ? new Date(p.closed_until) : null, closedReason: p.closed_reason, holidays: p.holidays }, now);
      return {
        open: st.open,
        branchId: p.branch_id, lat: p.lat, lng: p.lng, address: p.address,
        venue: { slug: p.slug, name: p.name, kind: p.kind, logoUrl: p.logo_url }, offers: p.offers, fromPrice: p.from_price, maxDiscount: p.max_discount,
      };
    });
    return c.json({ ok: true, pins: openNow ? mapped.filter((p) => p.open === true) : mapped }, 200, { "Cache-Control": "public, max-age=60" });
  });
  return r;
}
