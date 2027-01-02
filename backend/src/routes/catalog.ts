// B1 · Каталог: мекемелер, филиалдар, ұсыныстар. Ашық (кірусіз) — сілтемемен бөліскенде де көрінуі үшін.
// Қосымша ашылғанда бір рет алады; жауап 60 секунд кэштеледі.
import { Hono } from "hono";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { branches, offers, venues } from "../db/schema.js";
import { getSettings } from "../core/settings.js";
import { limitsOf, soldThisMonth } from "../services/limits.js";
import { SITE_MIN_CONFIDENCE } from "../services/reviewAi.js";

/** Клиентке көрінетін ережелер: «Тек жоспар бойынша» және бос сағат терезесі; «Алдын ала тапсырыс» өшірулі болса — preorder: false (қалғаны — ішкі) */
const rulesOut = (r: unknown, installmentOn: boolean, activeBranchIds?: Set<string>) => {
  const x = (r ?? {}) as { planOnly?: boolean; preorder?: boolean; extend?: boolean; offPeak?: unknown; installment?: number[] | null; branches?: unknown };
  // Бөліп төлеу: каталогта көрсету үшін settings.features.installment ЖӘНЕ HALYK_INSTALLMENT=on екеуі де қосулы болуы керек (№34.4).
  const inst = installmentOn && x.installment?.length ? { installment: x.installment } : {};
  const rawBr = Array.isArray(x.branches) ? x.branches.filter((id): id is string => typeof id === "string" && (!activeBranchIds || activeBranchIds.has(id))) : [];
  const br = rawBr.length > 0 && (!activeBranchIds || rawBr.length < activeBranchIds.size) ? { branches: rawBr } : {};
  const ext = x.extend === false ? { extend: false } : {};
  const out = { ...(x.planOnly ? { planOnly: true, ...(x.offPeak ? { offPeak: x.offPeak } : {}) } : x.preorder === false ? { preorder: false } : {}), ...ext, ...inst, ...br };
  return Object.keys(out).length ? out : null;
};

export function catalogRoutes(db: Db, opts: { reviewAi?: boolean; installment?: boolean } = {}) {
  const r = new Hono();
  // Ұсыныс немесе мекеме бетіндегі пікірлер (Патша, 2026-11-26; 47-құжат №34.12): тірі — клиенттер қойған жұлдыз, белгілер, мәтін, мекеме жауабы.
  // Аты — «Аты Ж.» ғана (тегі толық көрсетілмейді). Мәтінсіз баға да тізімде («5 жұлдыз қойды» — қосымша жазады).
  r.get("/reviews", async (c) => {
    const venueSlug = c.req.query("venue") ?? "";
    const slug = c.req.query("offer") ?? "";
    const byVenue = Boolean(venueSlug);
    if (byVenue ? !/^[a-z0-9-]{1,80}$/.test(venueSlug) : !/^[a-z0-9-]{1,80}$/.test(slug)) return c.json({ ok: false, error: "bad_request" }, 400);
    const rows = (byVenue
      ? await db.execute(sql`select r.stars::int as stars, r.tags, r.text, r.reply, r.created_at, u.first_name, u.last_name
          from app.ratings r join app.venues v on v.id = r.venue_id join app.users u on u.id = r.user_id
          where v.slug = ${venueSlug} and v.status = 'active' order by r.created_at desc limit 50`)
      : await db.execute(sql`select r.stars::int as stars, r.tags, r.text, r.reply, r.created_at, u.first_name, u.last_name
          from app.ratings r join app.packs p on p.id = r.pack_id join app.offers o on o.id = p.offer_id join app.users u on u.id = r.user_id
          where o.slug = ${slug} order by r.created_at desc limit 50`)).rows as { stars: number; tags: string[] | null; text: string | null; reply: string | null; created_at: Date; first_name: string | null; last_name: string | null }[];
    const [agg] = (byVenue
      ? await db.execute(sql`select count(*)::int as n, round(avg(r.stars)::numeric, 1)::float as a from app.ratings r join app.venues v on v.id = r.venue_id where v.slug = ${venueSlug} and v.status = 'active'`)
      : await db.execute(sql`select count(*)::int as n, round(avg(r.stars)::numeric, 1)::float as a from app.ratings r join app.packs p on p.id = r.pack_id join app.offers o on o.id = p.offer_id where o.slug = ${slug}`)).rows as { n: number; a: number | null }[];
    c.header("Cache-Control", "public, max-age=20");
    return c.json({ ok: true, count: agg?.n ?? 0, avg: agg?.a ?? null, reviews: rows.map((x) => ({ name: [x.first_name?.trim() || "Клиент", x.last_name?.trim() ? x.last_name.trim()[0] + "." : ""].filter(Boolean).join(" "),
      stars: x.stars, tags: x.tags ?? [], text: x.text, reply: x.reply, at: x.created_at })) });
  });
  // Сайттағы «Пікірді тек сатып алғандар қалдырады» блогы (28-құжат, 2026-11-27): қосымшадағы нақты пікірлер.
  // Сайтқа тек 4–5 жұлдыз және мәтіні барлары шығады (жаман пікір қосымшаның ұсыныс бетінде көрінеді, сайтта — жоқ).
  // Жалпы баға мен сан — БАРЛЫҚ бағаның шынайы орташасы. Gemini қосулы болса (GEMINI_API_KEY) — тек «оң әрі таза» деп тексерілгені
  // (ai_status = ok, сенімділік ≥ 0,8; src/reviewAi.ts). Тексерілмегені (pending/error) — шықпайды.
  r.get("/site-reviews", async (c) => {
    const rows = (await db.execute(sql`select r.stars::int as stars, r.text, r.created_at, u.first_name, u.last_name, v.name as venue, v.kind::text as kind
      from app.ratings r join app.users u on u.id = r.user_id join app.venues v on v.id = r.venue_id
      where r.stars >= 4 and char_length(btrim(coalesce(r.text, ''))) >= 10
        and (${!opts.reviewAi} or (r.ai_status = 'ok' and r.ai_confidence >= ${SITE_MIN_CONFIDENCE}))
      order by r.created_at desc limit 12`)).rows as { stars: number; text: string; created_at: Date; first_name: string | null; last_name: string | null; venue: string; kind: string }[];
    const [agg] = (await db.execute(sql`select count(*)::int as n, round(avg(stars)::numeric, 1)::float as a from app.ratings`)).rows as { n: number; a: number | null }[];
    c.header("Cache-Control", "public, max-age=60");
    return c.json({ ok: true, count: agg?.n ?? 0, avg: agg?.a ?? null, reviews: rows.map((x) => ({
      name: [x.first_name?.trim() || "Клиент", x.last_name?.trim() ? x.last_name.trim()[0] + "." : ""].filter(Boolean).join(" "),
      stars: x.stars, text: x.text.trim().slice(0, 280), venue: x.venue, kind: x.kind, at: x.created_at })) });
  });
  r.get("/", async (c) => {
    const vs = await db.select().from(venues).where(eq(venues.status, "active")).orderBy(asc(venues.name));
    const vIds = vs.map((v) => v.id);
    const [bs, os] = vIds.length ? await Promise.all([
      db.select().from(branches).where(and(inArray(branches.venueId, vIds), eq(branches.active, true))),
      db.select().from(offers).where(and(inArray(offers.venueId, vIds), inArray(offers.status, ["active", "ended"]))).orderBy(desc(offers.promoted), asc(offers.createdAt)),
    ]) : [[], []];
    const slugOf = new Map(vs.map((v) => [v.id, v.slug]));
    const activeByVenue = new Map<string, Set<string>>();
    for (const b of bs) {
      let set = activeByVenue.get(b.venueId);
      if (!set) { set = new Set(); activeByVenue.set(b.venueId, set); }
      set.add(b.id);
    }
    const todayAlmaty = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
    // Әлеуметтік дәлел (Патша, 2026-11-24): осы уақытқа дейін сатылған пакет саны және қазір белсенді пакеттер (бірлігі бар, мерзімі өтпеген)
    const counts = new Map<string, { sold: number; active: number }>();
    if (os.length) for (const x of (await db.execute(sql`select offer_id, count(*) filter (where status not in ('pending_payment','refunded') and source <> 'carry')::int as sold,
        count(*) filter (where status = 'active' and units_left > 0 and valid_until > now())::int as active
      from app.packs where offer_id in (${sql.join(os.map((o) => sql`${o.id}`), sql`, `)}) group by offer_id`)).rows as { offer_id: string; sold: number; active: number }[]) counts.set(x.offer_id, { sold: x.sold, active: x.active });
    const st = await getSettings(db);
    // Сату лимиті: «Қалды: 12 / 50» (айлық, 1-інде жаңарады); бір адамға шек — сатып алу парағында ескертіледі
    const month = await soldThisMonth(db, os.filter((o) => limitsOf(o.rules).monthlyLimit).map((o) => o.id));
    // Үлгі жазылымның (seed/demo.json) бастапқы сандары: тек карточкада көрсетуге, нақты сатылым үстіне қосылады. Есепке, шекке, ақшаға кірмейді;
    // нақты төлем қосылса үлгі мекеме каталогқа мүлде шықпайды (db/demo.ts)
    const demoVenue = new Set(vs.filter((v) => v.demo).map((v) => v.id));
    const demoOf = (o: (typeof os)[number]) => (demoVenue.has(o.venueId) ? (o.details as { demo?: { active?: number; sold?: number; month?: number } } | null)?.demo : null) ?? {};
    const detailsOut = (o: (typeof os)[number]) => { const { demo: _d, ...d } = (o.details ?? {}) as Record<string, unknown>; return o.details ? d : o.details; };
    const statsOut = (o: (typeof os)[number]) => { const n = counts.get(o.id) ?? { sold: 0, active: 0 }, d = demoOf(o); return { sold: n.sold + (d.sold ?? 0), active: n.active + (d.active ?? 0) }; };
    const limitOut = (o: (typeof os)[number]) => { const l = limitsOf(o.rules);
      return l.monthlyLimit || l.perUserLimit ? { monthly: l.monthlyLimit, left: l.monthlyLimit ? Math.max(0, l.monthlyLimit - (month.get(o.id) ?? 0) - (demoOf(o).month ?? 0)) : null, perUser: l.perUserLimit } : null; };
    // Сенімділік белгісі (venueScore.ts): тек жеткілікті дерек (≥ reliabilityMinN) және жоғары үлес (≥ reliabilityBadgeAt) болса
    const trust = (v: { reliability: number | null; reliabilityN: number }) => v.reliability != null && v.reliabilityN >= st.reliabilityMinN && v.reliability >= st.reliabilityBadgeAt ? v.reliability : null;
    c.header("Cache-Control", "public, max-age=30"); // «Қалды» санағы үшін қысқарақ
    return c.json({
      ok: true,
      // logoUrl/coverUrl/phone — нативті қосымшаның мекеме беті мен «Байланыс» батырмасы үшін (2026-11-30)
      venues: vs.map((v) => ({ slug: v.slug, name: v.name, kind: v.kind, city: v.city, rating: v.rating, reviewsCount: v.reviewsCount, acceptsPreorder: v.acceptsPreorder, about: v.about, aboutEn: v.aboutEn ?? null, trust: trust(v), logoUrl: v.logoUrl ?? null, coverUrl: v.coverUrl ?? null,
        branches: bs.filter((b) => b.venueId === v.id).map((b) => ({ id: b.id, address: b.address, lat: b.lat, lng: b.lng, hours: b.hours, is247: b.is247, closedUntil: b.closedUntil, closedReason: b.closedReason ?? null, holidays: b.holidays ?? [], allowsCourier: b.allowsCourier, phone: b.phone ?? null })) })),
      offers: os.map((o) => {
        const saleUntil = (o.rules as { saleUntil?: string | null } | null)?.saleUntil ?? null;
        const status = o.status === "active" && saleUntil && saleUntil < todayAlmaty ? "ended" : o.status;
        return { slug: o.slug, venueSlug: slugOf.get(o.venueId), title: o.title, titleRu: o.titleRu, titleEn: o.titleEn ?? null, category: o.category, kind: o.kind, unitName: o.unitName, units: o.units, price: o.price,
          regularUnitPrice: o.regularUnitPrice, validDays: o.validDays, sizes: o.sizes, details: detailsOut(o), photos: o.photos, promoted: o.promoted, status, rules: rulesOut(o.rules, st.features.installment && opts.installment !== false, activeByVenue.get(o.venueId)), stats: statsOut(o), limit: limitOut(o), saleUntil, createdAt: o.createdAt };
      }),
    });
  });
  return r;
}
