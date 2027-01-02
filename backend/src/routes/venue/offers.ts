import { AiError, aiEnabled, suggestCategory } from "../../services/ai.js";
import { hmac, safeEqual, sigOk, signKey, verifyKeys } from "../../core/secret.js";
import { randomInt } from "node:crypto";
import { Hono, type Context } from "hono";
import { and, asc, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../../app.js";
import { devToolsFor, type Config } from "../../core/config.js";
import type { Db } from "../../db/client.js";
import type { Notifier } from "../../notify/index.js";
import { venuePrefDefaults } from "../../notify/index.js";
import { feeFor, getSettings } from "../../core/settings.js";
import { OffPeak, offPeakPrice } from "../../services/offpeak.js";
import { limitsOf, soldThisMonth } from "../../services/limits.js";
import { branches, offers, packs, photoReviews, qrSessions, redemptions, staffInvites, users, venueStaff, venues } from "../../db/schema.js";
import { makeSessionQr } from "../../services/qr.js";
import { accrued, almatyDayStart, balance, balances, dayPaid, payoutsOf } from "../../services/venueMoney.js";
import { leftValueSql } from "../../services/value.js";
import { branchStatus } from "../../core/hours.js";
import { markClosedPlans, syncReopenedOrders } from "../../services/orders.js";
import { MAX_BYTES, MediaError, mediaStore, type MediaKind } from "../../services/media.js";
import { photoMessage } from "../../services/photoMessages.js";
import { inviteUrl } from "../../core/links.js";
import { isUuid, mediaUrlSchema } from "../../core/validate.js";

import { type VenueCtx, type Role, type UseRow, INVITE_MS, SESSION_MS, CODE_MS, CANCEL_MS, DAY, short, MIN_PACK_UNITS } from "./helpers.js";

export function registerVenueOfferRoutes(r: Hono<Env>, ctx: VenueCtx) {
  const { cfg, db, notify, share, payout, roleIn, guard, deny, uses, useDto, feeInfo } = ctx;
  // ── 06 · Ұсыныстар ───────────────────────────────────────────
  const isAdminStopped = (o: { rules?: unknown; reviewNote?: unknown; review_note?: unknown }) => {
    const r = (o.rules ?? {}) as { pausedByAdmin?: boolean };
    const n = (o.reviewNote ?? o.review_note ?? null) as { field?: string } | null;
    return Boolean(r.pausedByAdmin) || n?.field === "stopped";
  };
  // Санатты ұсыну (Gemini Decision 1, ai.ts): мекеме ұсыныс жазып жатқанда — «Санатты ұсыну» батырмасы. Тек иесі/менеджері.
  const Suggest = z.object({ title: z.string().trim().min(2).max(60), packName: z.string().trim().max(40).optional(), composition: z.string().trim().max(300).optional(), about: z.string().max(500).optional() }).strict();
  r.post("/venue/:venueId/offers/suggest-category", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    if (!aiEnabled(cfg)) return c.json({ ok: false, error: "ai_off" }, 404);
    const b = Suggest.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [v] = await db.select({ kind: venues.kind }).from(venues).where(eq(venues.id, venueId)).limit(1);
    if (!v) return c.json({ ok: false, error: "not_found" }, 404);
    try {
      const out = await suggestCategory(cfg, v.kind, b.data);
      return c.json({ ok: true, category: out.best.kk, confidence: out.confidence, top: out.top.map((x) => ({ category: x.category.kk, p: x.p })) });
    } catch (e) { return c.json({ ok: false, error: e instanceof AiError ? e.code : "ai_error" }, 502); }
  });

  r.get("/venue/:venueId/offers", async (c) => {
    const venueId = c.req.param("venueId");
    const me = await guard(c, venueId); if (!me) return deny(c); // кассир де көреді: «Клиенттің пакетін таңда»
    const rows = await db.execute(sql`select o.id, o.slug, o.title, o.title_ru, o.kind, o.unit_name, o.units, o.price, o.sizes, o.status, o.valid_days, o.photos, o.rules, o.review_note,
        (select count(*) from app.packs p where p.offer_id = o.id and p.status not in ('pending_payment','refunded'))::int as sold,
        (select count(*) from app.packs p where p.offer_id = o.id and p.status = 'active' and p.units_left > 0 and p.valid_until > now())::int as active_packs
      from app.offers o where o.venue_id = ${venueId} order by o.created_at`);
    const list = rows.rows as { id: string; slug: string; title: string; title_ru: string | null; kind: string; unit_name: string; units: number; price: number; sizes: { units: number; price: number }[] | null; status: string; valid_days: number; photos: string[]; rules: unknown; review_note: unknown; sold: number; active_packs: number }[];
    const visible = me.branchId ? list.filter((o) => {
      const brs = (o.rules as { branches?: string[] | null } | null)?.branches;
      return !Array.isArray(brs) || !brs.length || brs.includes(me.branchId!);
    }) : list;
    const month = await soldThisMonth(db, visible.filter((o) => limitsOf(o.rules).monthlyLimit).map((o) => o.id));
    const isCashier = me.role === "cashier";
    return c.json({ ok: true, offers: visible
      .map((o) => { const sizes = [{ units: o.units, price: o.price }, ...(o.sizes ?? [])].sort((a, b) => a.units - b.units);
        const rObj = (o.rules ?? {}) as { branches?: string[] | null; pausedByVenue?: boolean };
        const brs = rObj.branches;
        return { id: o.id, slug: o.slug, title: o.title.split(" · ")[0], titleRu: o.title_ru, kind: o.kind, unitName: o.unit_name, status: o.status, sold: o.sold, activePacks: o.active_packs, validDays: o.valid_days, photo: o.photos?.[0] ?? null,
          sizes: sizes.map((s) => s.units), ...(isCashier ? {} : { fromPrice: Math.min(...sizes.map((s) => s.price)), unitPrice: Math.round(o.price / o.units) }),
          limit: limitsOf(o.rules).monthlyLimit, soldMonth: month.get(o.id) ?? 0,
          stoppedByAdmin: isAdminStopped(o),
          pausedByVenue: Boolean(rObj.pausedByVenue),
          branches: Array.isArray(brs) && brs.length ? brs : null }; }) });
  });
  r.post("/venue/:venueId/offers/:offerId/status", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const b = z.object({ status: z.enum(["active", "paused"]) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [cur] = await db.select({ id: offers.id, status: offers.status, rules: offers.rules, reviewNote: offers.reviewNote }).from(offers)
      .where(and(eq(offers.id, c.req.param("offerId")), eq(offers.venueId, venueId))).limit(1);
    if (!cur || !["active", "paused"].includes(cur.status)) return c.json({ ok: false, error: "not_found" }, 404);
    if (b.data.status === "active" && isAdminStopped(cur)) return c.json({ ok: false, error: "admin_stopped" }, 403);
    await db.execute(sql`update app.offers set status = ${b.data.status}, rules = coalesce(rules, '{}'::jsonb) - 'pausedByVenue' where id = ${cur.id}`);
    return c.json({ ok: true });
  });

  // ── 06 · Ұсыныс құру, ұсыныс беті, бағаны өзгерту (Figma 14007/14008/14018) ──
  // Ең кіші пакет — 3 бірлік, «Starter» (Патша, 2026-11-27; founder-skill панелі: 10 бірлікті пакетті 5% алды, 3 бірліктіні 30%)
  const Size = z.object({ units: z.number().int().min(MIN_PACK_UNITS).max(100), price: z.number().int().min(100).max(10_000_000) });
  const Portion = z.object({ value: z.number().positive().max(100_000), unit: z.enum(["g", "kg", "ml", "l", "cm", "pcs", "min"]) }).strict();
  /** Клиент тапсырыста таңдайтын нәрсе (H10, Патша 2026-12-03): соус, сусын, сүт… — әр топтан біреу. RU нұсқалары болса — саны тең */
  const Choice = z.object({ key: z.string().regex(/^[a-z0-9_-]{1,24}$/), title: z.string().trim().min(1).max(30), titleRu: z.string().trim().min(1).max(30).nullish(),
    /** Ағылшыншасы (42-құжат): міндетті емес; бос болса — орысшасы көрінеді */
    titleEn: z.string().trim().min(1).max(30).nullish(),
    items: z.array(z.string().trim().min(1).max(40)).min(2).max(8), itemsRu: z.array(z.string().trim().min(1).max(40)).max(8).nullish(),
    itemsEn: z.array(z.string().trim().min(1).max(40)).max(8).nullish() }).strict()
    .refine((x) => !x.itemsRu?.length || x.itemsRu.length === x.items.length, { message: "itemsRu_length" })
    .refine((x) => !x.itemsEn?.length || x.itemsEn.length === x.items.length, { message: "itemsEn_length" })
    .refine((x) => new Set(x.items).size === x.items.length, { message: "items_unique" });
  /** Ұсыныстың details ішіне жазылатын құрам/порция (бос жол — жоқ) */
  /** Мәтін өрістері: қазақшасы, орысшасы және ағылшыншасы (42-құжат). Жоқ (undefined) — өзгеріссіз, бос жол — өшіру */
  const TEXT_KEYS = ["bonus", "bonusRu", "bonusEn", "perk", "perkRu", "perkEn", "packName", "packNameRu", "packNameEn", "composition", "compositionRu", "compositionEn", "excludes", "excludesRu", "excludesEn", "aboutEn"] as const;
  type TextKey = (typeof TEXT_KEYS)[number];
  const extraDetails = (d: { choices?: z.infer<typeof Choice>[] | null; keywords?: string[]; portion?: { value: number; unit: string } | null } & Partial<Record<TextKey, string>>) => ({
    ...Object.fromEntries(TEXT_KEYS.filter((k) => d[k] !== undefined).map((k) => [k, d[k] || null])),
    ...(d.portion !== undefined ? { portion: d.portion } : {}),
    ...(d.choices !== undefined ? { choices: d.choices?.length ? d.choices : null } : {}),
    // Іздеу сөздері (Патша, 2026-11-25): «ролл, сет, жапон» — клиент «ролл» деп іздесе де табады. Бос тізім — жоқ
    ...(d.keywords !== undefined ? { keywords: [...new Set(d.keywords.map((k) => k.trim().toLowerCase()).filter((k) => k.length >= 2))].slice(0, 8) } : {}) });
  // Атау ұзындығы (Патша, 2026-12-02): карточкада 2 жолға сыяды (17 pt, ~170 px). Ескі ұзын атаулар өзгертілмесе — сақталады
  const TITLE_MAX = 32;
  const longTitle = (d: { title: string; titleRu?: string }, cur?: { title: string; titleRu: string | null }) =>
    (d.title.length > TITLE_MAX && d.title !== cur?.title.split(" · ")[0]) || ((d.titleRu?.length ?? 0) > TITLE_MAX && d.titleRu !== cur?.titleRu);
  const OfferBody = z.object({
    title: z.string().trim().min(2).max(60), titleRu: z.string().trim().min(2).max(60).optional(),
    /** «Ағылшынша атауы (міндетті емес)» (42-құжат): бос жол — өшіру, жоқ — өзгеріссіз */
    titleEn: z.string().trim().max(60).optional(), category: z.string().trim().max(30).optional(), about: z.string().max(500).default(""), aboutRu: z.string().max(500).optional(),
    sizes: z.array(Size).min(1).max(5), regularUnitPrice: z.number().int().min(50).max(1_000_000), validDays: z.number().int().min(7).max(365),
    /** carry — көшіру барлық мекемеге міндетті, extend — қосымша мүмкіндік: панельде екеуі де жоқ. Ескі панельден келсе — қабылданады, келмесе сақталған мәні қалады */
    rules: z.object({ carry: z.boolean().optional(), extend: z.boolean().optional(), preorder: z.boolean(), branches: z.array(z.string().uuid()).nullable(),
      /** «Тек жоспар бойынша» (Патша, 2026-11-18): клиент тек алдын ала жазылу/жоспар арқылы қолданады; QR мен «қазір» тапсырыс жабық */
      planOnly: z.boolean().optional(),
      /** Бос сағат жеңілдігі (Патша, 2026-11-18): тек «Тек жоспар бойынша» ұсыныста — әйтпесе алынып тасталады */
      offPeak: OffPeak.nullable().optional(),
      /** Сату лимиті (Патша, 2026-11-18): айына неше пакет сатылады (әр айдың 1-інде жаңарады); бір адам айына неше пакет ала алады. null — шексіз */
      monthlyLimit: z.number().int().min(1).max(100_000).nullable().optional(),
      perUserLimit: z.number().int().min(1).max(100).nullable().optional(),
      /** Сатылым соңы (Патша, 2026-11-19): «2026-11-30» — сол күн қоса сатылады, кейін ұсыныс «аяқталды». null — мерзімсіз */
      saleUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      /** Бөліп төлеу (Патша, 2026-11-24, 11.4-құжат): мекеме қосады, қанша айға — өзі таңдайды (3/6/12/24). null не бос — өшірулі */
      installment: z.array(z.union([z.literal(3), z.literal(6), z.literal(12), z.literal(24)])).max(4).nullable().optional() }).transform((r) => {
      const { installment, ...rest } = r;
      const r1 = installment === undefined ? rest : { ...rest, installment: installment?.length ? [...new Set(installment)].sort((a, b) => a - b) : null };
      const x = r1.planOnly ? { ...r1, preorder: true } : r1;
      return x.planOnly && x.offPeak ? x : { ...x, offPeak: undefined };
    }),
    publish: z.boolean().default(false),
    /** Құрамы (екі тілде) және порциясы (Патша, 2026-11-18): «Лаваш, тауық еті, көкөніс…», «350 г» */
    composition: z.string().trim().max(300).optional(), compositionRu: z.string().trim().max(300).optional(),
    /** Пакетке кірмейтіні (Патша, 2026-12-28): ұсыныс бетінде ✕ белгісімен, әр жолы бөлек («Сироп кірмейді»). Құрамының да әр жолы ✓ болып шығады */
    excludes: z.string().trim().max(200).optional(), excludesRu: z.string().trim().max(200).optional(), excludesEn: z.string().trim().max(200).optional(),
    /** Ағылшынша мәтіндер (42-құжат, Патша 2026-12-24): бәрі міндетті емес; бос болса клиент орысшасын, ол да жоқ болса қазақшасын көреді */
    compositionEn: z.string().trim().max(300).optional(), aboutEn: z.string().max(500).optional(), packNameEn: z.string().trim().max(40).optional(),
    bonusEn: z.string().trim().max(80).optional(), perkEn: z.string().trim().max(80).optional(),
    /** Пакеттің маркетингтік атауы (Патша, 2026-11-18): «Түскі ас абонементі» — карточкада басты орында, тауар атауы астында. Міндетті емес, екі тілде */
    packName: z.string().trim().max(40).optional(), packNameRu: z.string().trim().max(40).optional(),
    /** Іздеу сөздері: 8-ге дейін, әрқайсысы 2–24 таңба (екі тілде араласа береді) */
    keywords: z.array(z.string().trim().min(2).max(24)).max(8).optional(),
    /** Мекеменің өз еркімен (Патша, 2026-11-19): пакетке қоса берілетін сыйлық («Әр донерге тегін шай») және пакет иесінің артықшылығы («Сусынға 20%») */
    bonus: z.string().trim().max(80).optional(), bonusRu: z.string().trim().max(80).optional(),
    perk: z.string().trim().max(80).optional(), perkRu: z.string().trim().max(80).optional(),
    portion: Portion.nullable().optional(),
    choices: z.array(Choice).max(3).nullable().optional()
      .refine((l) => !l || new Set(l.map((x) => x.key)).size === l.length, { message: "choice_keys_unique" }),
    photos: z.array(mediaUrlSchema(cfg)).max(6).default([]), // 1–6 сурет (Патша, 2026-12-06); карточкада біріншісі ғана (AUD-015)
  }).strict();
  /** Жеңілдік кемінде 10% (Figma «Ұсыныс: жеңілдік 10%-дан аз»): әр көлем бағасы бөлек алғандағы сомадан ≤ 90% */
  const lowDiscount = (sizes: { units: number; price: number }[], regular: number) => sizes.find((x) => x.price > Math.floor(x.units * regular * 0.9));
  // Жеңілдіктің жоғарғы шегі (Басқару → maxDiscount, әдепкі 30%): тым арзан пакетте мекеме клиенттің келмегенін қалайды (Патша, 2026-11-17)
  const bigDiscount = async (sizes: { units: number; price: number }[], regular: number) => {
    const max = (await getSettings(db)).maxDiscount;
    return sizes.some((x) => x.price < Math.ceil((x.units * regular * (100 - max)) / 100)) ? max : 0;
  };
  const bigErr = (c: Context<Env>, max: number) => c.json({ ok: false, error: "big_discount", max }, 409);
  /** Бос сағат бағасымен бірге жалпы жеңілдік offPeakMaxDiscount-тан (әдепкі 40%) аспауы керек */
  const bigOffPeak = async (sizes: { units: number; price: number }[], regular: number, w?: { pct: number } | null) => {
    if (!w) return 0;
    const max = (await getSettings(db)).offPeakMaxDiscount;
    return sizes.some((x) => offPeakPrice(x.price, w.pct) < Math.ceil((x.units * regular * (100 - max)) / 100)) ? max : 0;
  };
  /** Көп филиал: null — барлық филиал; массив берілсе кемі 1 белсенді өз филиалы болуы керек (бос массив null-ге айналмайды, AUD-034) */
  const ownBranches = async (venueId: string, ids: string[] | null): Promise<string[] | null | "empty"> => {
    if (ids === null) return null;
    if (!ids.length) return "empty";
    const ok = (await db.select({ id: branches.id }).from(branches).where(and(eq(branches.venueId, venueId), eq(branches.active, true), inArray(branches.id, ids)))).map((x) => x.id);
    return ok.length ? ok : "empty";
  };
  const slugOf = (t: string) => {
    const map: Record<string, string> = { а: "a", ә: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "i", к: "k", қ: "q", л: "l", м: "m", н: "n", ң: "n", о: "o", ө: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ұ: "u", ү: "u", ф: "f", х: "h", һ: "h", ц: "c", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "y", і: "i", ь: "", э: "e", ю: "yu", я: "ya" };
    const base = [...t.toLowerCase()].map((ch) => map[ch] ?? ch).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "offer";
    return `${base}-${randomInt(1000, 10000)}`;
  };
  // Medeo Басқару «Бизнес-ережелер → Модерация» қосулы болса — жаңа ұсыныс тексеруге түседі (Figma «Модерация кезегі»), әйтпесе бірден жарияланады
  const statusAfterPublish = async () => ((await getSettings(db)).moderation ? "review" as const : "active" as const);

  r.post("/venue/:venueId/offers", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const b = OfferBody.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const d = b.data; const sizes = [...d.sizes].sort((a, z) => a.units - z.units);
    if (longTitle(d)) return c.json({ ok: false, error: "title_long", max: TITLE_MAX }, 400);
    if (d.publish && lowDiscount(sizes, d.regularUnitPrice)) return c.json({ ok: false, error: "low_discount" }, 409);
    { const max = d.publish ? await bigDiscount(sizes, d.regularUnitPrice) : 0; if (max) return bigErr(c, max); }
    { const max = d.publish ? await bigOffPeak(sizes, d.regularUnitPrice, d.rules.offPeak) : 0; if (max) return c.json({ ok: false, error: "big_off_peak", max }, 409); }
    if (d.publish && !d.titleRu) return c.json({ ok: false, error: "title_ru_required" }, 400); // клиент орысша да көреді
    if (d.publish && d.about && !d.aboutRu) return c.json({ ok: false, error: "about_ru_required" }, 400);
    if (d.publish && d.composition && !d.compositionRu) return c.json({ ok: false, error: "composition_ru_required" }, 400);
    if (d.publish && d.excludes && !d.excludesRu) return c.json({ ok: false, error: "excludes_ru_required" }, 400);
    // Пакет атауы — бренд, аударылмайды (Патша, 2026-11-25): орысшасы міндетті емес, жоқ болса клиент орысша да осы атауды көреді
    if (d.publish && ((d.bonus && !d.bonusRu) || (d.perk && !d.perkRu))) return c.json({ ok: false, error: "extras_ru_required" }, 400);
    if (d.rules.saleUntil && d.rules.saleUntil < new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" })) return c.json({ ok: false, error: "sale_until_past" }, 400);
    const brs = await ownBranches(venueId, d.rules.branches);
    if (brs === "empty") return c.json({ ok: false, error: "branch_required" }, 400);
    const [v] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
    const [o] = await db.insert(offers).values({ venueId, slug: slugOf(d.title), title: `${d.title} · ${sizes[0].units} дана`, titleRu: d.titleRu ?? null, titleEn: d.titleEn || null, kind: v.kind, unitName: "дана", units: sizes[0].units, price: sizes[0].price,
      regularUnitPrice: d.regularUnitPrice, validDays: d.validDays, sizes: sizes.length > 1 ? sizes : null, details: { about: d.about, aboutRu: d.aboutRu ?? null, ...extraDetails(d) }, photos: d.photos, category: d.category || null, rules: { carry: true, extend: true, ...d.rules, branches: brs },
      status: d.publish ? await statusAfterPublish() : "draft" }).returning();
    if (o.status === "review") await notify?.adminModeration(o.id);
    return c.json({ ok: true, offer: { id: o.id, status: o.status } });
  });

  /** Панель жібермейтін ережелердің сақталған мәні (carry, extend, installment, pausedByVenue, pausedByAdmin) (#32.2, #32.5, #36) */
  const keptRules = (r: unknown) => {
    const x = (r ?? {}) as { carry?: boolean; extend?: boolean; installment?: number[] | null; pausedByVenue?: boolean; pausedByAdmin?: boolean };
    return { carry: x.carry ?? true, extend: x.extend ?? true, ...(x.installment !== undefined ? { installment: x.installment } : {}), ...(x.pausedByVenue ? { pausedByVenue: true } : {}), ...(x.pausedByAdmin ? { pausedByAdmin: true } : {}) };
  };
  r.put("/venue/:venueId/offers/:offerId", async (c) => {
    const venueId = c.req.param("venueId");
    const me = await guard(c, venueId, ["owner", "manager"]); if (!me) return deny(c);
    const b = OfferBody.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [cur] = await db.select().from(offers).where(and(eq(offers.id, c.req.param("offerId")), eq(offers.venueId, venueId))).limit(1);
    if (!cur) return c.json({ ok: false, error: "not_found" }, 404);
    const d = b.data; const sizes = [...d.sizes].sort((a, z) => a.units - z.units);
    if (longTitle(d, cur)) return c.json({ ok: false, error: "title_long", max: TITLE_MAX }, 400);
    const draft = cur.status === "draft";
    // Жарияланған ұсыныстың бағасын тек иесі «Бағаны өзгерту» арқылы өзгертеді (Figma «Рөлдер»)
    const keepSizes = !draft;
    if (d.publish && draft && lowDiscount(sizes, d.regularUnitPrice)) return c.json({ ok: false, error: "low_discount" }, 409);
    { const max = d.publish && draft ? await bigDiscount(sizes, d.regularUnitPrice) : 0; if (max) return bigErr(c, max); }
    // Бос сағат шегі әрқашан (жарияланған ұсыныста да): бағасы сақталған көлемдермен тексеріледі
    { const real = keepSizes ? ((cur.sizes as { units: number; price: number }[] | null) ?? [{ units: cur.units, price: cur.price }]) : sizes;
      const max = d.publish || !draft ? await bigOffPeak(real, keepSizes ? cur.regularUnitPrice : d.regularUnitPrice, d.rules.offPeak) : 0; if (max) return c.json({ ok: false, error: "big_off_peak", max }, 409); }
    const cd = (cur.details ?? {}) as { aboutRu?: string; composition?: string; compositionRu?: string; excludes?: string; excludesRu?: string; bonus?: string; bonusRu?: string; perk?: string; perkRu?: string };
    const compVal = d.composition !== undefined ? d.composition : cd.composition;
    const compRuVal = d.compositionRu !== undefined ? d.compositionRu : cd.compositionRu;
    const exclVal = d.excludes !== undefined ? d.excludes : cd.excludes;
    const exclRuVal = d.excludesRu !== undefined ? d.excludesRu : cd.excludesRu;
    const bonusVal = d.bonus !== undefined ? d.bonus : cd.bonus;
    const bonusRuVal = d.bonusRu !== undefined ? d.bonusRu : cd.bonusRu;
    const perkVal = d.perk !== undefined ? d.perk : cd.perk;
    const perkRuVal = d.perkRu !== undefined ? d.perkRu : cd.perkRu;
    if (d.publish && draft && !(d.titleRu ?? cur.titleRu)) return c.json({ ok: false, error: "title_ru_required" }, 400);
    if (d.publish && draft && d.about && !(d.aboutRu ?? cd.aboutRu)) return c.json({ ok: false, error: "about_ru_required" }, 400);
    if ((d.publish || !draft) && compVal && !compRuVal) return c.json({ ok: false, error: "composition_ru_required" }, 400);
    if ((d.publish || !draft) && exclVal && !exclRuVal) return c.json({ ok: false, error: "excludes_ru_required" }, 400);
    if ((d.publish || !draft) && ((bonusVal && !bonusRuVal) || (perkVal && !perkRuVal))) return c.json({ ok: false, error: "extras_ru_required" }, 400);
    if (d.rules.saleUntil && d.rules.saleUntil !== (cur.rules as { saleUntil?: string } | null)?.saleUntil && d.rules.saleUntil < new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" })) return c.json({ ok: false, error: "sale_until_past" }, 400);
    const brs = await ownBranches(venueId, d.rules.branches);
    if (brs === "empty") return c.json({ ok: false, error: "branch_required" }, 400);
    const next = d.publish && draft ? await statusAfterPublish() : cur.status;
    const unitName = cur.unitName || "дана";
    await db.update(offers).set({ title: `${d.title} · ${(keepSizes ? cur.units : sizes[0].units)} ${unitName}`, titleRu: d.titleRu ?? cur.titleRu, titleEn: d.titleEn === undefined ? cur.titleEn : d.titleEn || null, validDays: d.validDays, details: { ...(cur.details as object ?? {}), about: d.about, ...(d.aboutRu !== undefined ? { aboutRu: d.aboutRu } : {}), ...extraDetails(d) },
      category: d.category === undefined ? cur.category : d.category || null, rules: { ...keptRules(cur.rules), ...d.rules, branches: brs }, photos: d.photos, regularUnitPrice: keepSizes ? cur.regularUnitPrice : d.regularUnitPrice,
      ...(keepSizes ? {} : { units: sizes[0].units, price: sizes[0].price, sizes: sizes.length > 1 ? sizes : null }),
      ...(d.publish && draft ? { status: next, reviewNote: null } : {}) }).where(eq(offers.id, cur.id)); // түзетіп қайта жіберсе — ескерту өшеді
    if (d.publish && draft && next === "review") await notify?.adminModeration(cur.id);
    return c.json({ ok: true, status: next });
  });

  r.get("/venue/:venueId/offers/:offerId", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const [o] = await db.select().from(offers).where(and(eq(offers.id, c.req.param("offerId")), eq(offers.venueId, venueId))).limit(1);
    if (!o) return c.json({ ok: false, error: "not_found" }, 404);
    const st = (await db.execute(sql`select count(*)::int as sold, count(*) filter (where status = 'active' and valid_until > now())::int as active,
        coalesce(sum(units_total - units_left), 0)::int as used, coalesce(sum(price_paid), 0)::int as gross
      from app.packs where offer_id = ${o.id} and status not in ('pending_payment','refunded')`)).rows[0] as { sold: number; active: number; used: number; gross: number };
    const daily = (await db.execute(sql`select to_char(created_at at time zone 'Asia/Almaty', 'YYYY-MM-DD') as d, count(*)::int as n from app.packs
      where offer_id = ${o.id} and status not in ('pending_payment','refunded') and created_at >= ${DAY} - interval '13 days' group by 1`)).rows as { d: string; n: number }[];
    const key = (k: number) => new Date(Date.now() - k * 86400_000).toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
    const series = Array.from({ length: 7 }, (_, i) => ({ date: key(6 - i), n: daily.find((x) => x.d === key(6 - i))?.n ?? 0 }));
    const prev = Array.from({ length: 7 }, (_, i) => daily.find((x) => x.d === key(13 - i))?.n ?? 0).reduce((a, x) => a + x, 0);
    const now7 = series.reduce((a, x) => a + x.n, 0);
    const bySize = (await db.execute(sql`select units_total::int as units, count(*)::int as n from app.packs where offer_id = ${o.id} and status not in ('pending_payment','refunded') group by 1`)).rows as { units: number; n: number }[];
    const sizes = (o.sizes as { units: number; price: number }[] | null) ?? [{ units: o.units, price: o.price }];
    const all = sizes.some((x) => x.units === o.units) ? sizes : [{ units: o.units, price: o.price }, ...sizes];
    return c.json({ ok: true, offer: { id: o.id, slug: o.slug, title: o.title.split(" · ")[0], titleRu: o.titleRu, titleEn: o.titleEn ?? null, kind: o.kind, status: o.status, stoppedByAdmin: isAdminStopped(o), reviewNote: o.reviewNote, category: o.category, about: (o.details as { about?: string } | null)?.about ?? "", aboutRu: (o.details as { aboutRu?: string } | null)?.aboutRu ?? null,
      aboutEn: (o.details as { aboutEn?: string } | null)?.aboutEn ?? null,
      packName: (o.details as { packName?: string } | null)?.packName ?? "", packNameRu: (o.details as { packNameRu?: string } | null)?.packNameRu ?? "",
      ...Object.fromEntries((["bonus", "bonusRu", "bonusEn", "perk", "perkRu", "perkEn", "packNameEn", "compositionEn", "excludes", "excludesRu", "excludesEn"] as const).map((k) => [k, (o.details as Record<string, string | undefined> | null)?.[k] ?? ""])),
      keywords: (o.details as { keywords?: string[] } | null)?.keywords ?? [],
      choices: (o.details as { choices?: unknown[] } | null)?.choices ?? [],
      composition: (o.details as { composition?: string } | null)?.composition ?? "", compositionRu: (o.details as { compositionRu?: string } | null)?.compositionRu ?? "", portion: (o.details as { portion?: unknown } | null)?.portion ?? null,
      soldMonth: (await soldThisMonth(db, [o.id])).get(o.id) ?? 0,
      regularUnitPrice: o.regularUnitPrice, validDays: o.validDays, photos: o.photos, rules: o.rules ?? { carry: true, extend: true, preorder: true, branches: null },
      sizes: all.sort((a, z) => a.units - z.units).map((x) => ({ ...x, sold: bySize.find((y) => y.units === x.units)?.n ?? 0 })),
      stats: { ...st, revenue: share(st.gross, venueId), series, growth: prev ? Math.round(((now7 - prev) / prev) * 100) : null } } });
  });

  // Бағаны өзгерту (тек иесі): жаңа баға тек жаңа пакеттерге; 50%-дан көп түсірілсе — растау керек (Figma «Баға қатты түсірілді»)
  r.post("/venue/:venueId/offers/:offerId/price", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner"]))) return deny(c);
    const b = z.object({ units: z.number().int().min(1), price: z.number().int().min(100).max(10_000_000), confirmDrop: z.boolean().optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [o] = await db.select().from(offers).where(and(eq(offers.id, c.req.param("offerId")), eq(offers.venueId, venueId))).limit(1);
    if (!o) return c.json({ ok: false, error: "not_found" }, 404);
    const sizes = ((o.sizes as { units: number; price: number }[] | null) ?? [{ units: o.units, price: o.price }]).map((x) => ({ ...x }));
    const cur = sizes.find((x) => x.units === b.data.units) ?? (b.data.units === o.units ? { units: o.units, price: o.price } : null);
    if (!cur) return c.json({ ok: false, error: "not_found" }, 404);
    if (b.data.price < cur.price * 0.5 && !b.data.confirmDrop) return c.json({ ok: false, error: "big_drop", old: cur.price }, 409);
    if (lowDiscount([{ units: b.data.units, price: b.data.price }], o.regularUnitPrice)) return c.json({ ok: false, error: "low_discount" }, 409);
    { const max = await bigDiscount([{ units: b.data.units, price: b.data.price }], o.regularUnitPrice); if (max) return bigErr(c, max); }
    const offPeak = (o.rules as { offPeak?: { pct: number } | null } | null)?.offPeak ?? null;
    { const max = await bigOffPeak([{ units: b.data.units, price: b.data.price }], o.regularUnitPrice, offPeak); if (max) return c.json({ ok: false, error: "big_off_peak", max }, 409); }
    const next = sizes.map((x) => (x.units === b.data.units ? { ...x, price: b.data.price } : x));
    await db.update(offers).set({ sizes: o.sizes ? next : null, ...(b.data.units === o.units ? { price: b.data.price } : {}) }).where(eq(offers.id, o.id));
    if (b.data.price < cur.price * 0.7) await notify?.adminPriceDrop(o.id, cur.price, b.data.price); // Figma 18: 30%-дан артық түссе
    return c.json({ ok: true });
  });

  // Жобаны өшіру (тек жоба) не мұрағатқа жіберу
  r.post("/venue/:venueId/offers/:offerId/remove", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const [o] = await db.select().from(offers).where(and(eq(offers.id, c.req.param("offerId")), eq(offers.venueId, venueId))).limit(1);
    if (!o) return c.json({ ok: false, error: "not_found" }, 404);
    const sold = (await db.execute(sql`select count(*)::int as n from app.packs where offer_id = ${o.id}`)).rows[0] as { n: number };
    if (o.status === "draft" && !sold.n) await db.delete(offers).where(eq(offers.id, o.id));
    else if (o.status !== "ended") await db.update(offers).set({ status: "ended", endedAt: new Date() }).where(eq(offers.id, o.id)); // пакет иелеріне хабар — notify.tick
    return c.json({ ok: true });
  });

  // Сурет жүктеу (иесі мен басқарушы): денесі — суреттің өзі (image/jpeg|png|webp), ?kind=offer|logo|cover|gallery → ашық URL
  const media = mediaStore(cfg);
  r.post("/venue/:venueId/media", async (c) => {
    const venueId = c.req.param("venueId");
    if (!(await guard(c, venueId, ["owner", "manager"]))) return deny(c);
    const kind = (["offer", "logo", "cover", "gallery"].includes(c.req.query("kind") ?? "") ? c.req.query("kind") : "offer") as MediaKind;
    const len = Number(c.req.header("content-length") ?? 0);
    if (len > MAX_BYTES) return c.json({ ok: false, error: "too_large", codes: ["too_large"], message: photoMessage("too_large") }, 413);
    const type = (c.req.header("content-type") ?? "").split(";")[0];
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const fail = (e: MediaError) => c.json({ ok: false, error: e.code, codes: e.codes, ...(e.codes[0] ? { message: photoMessage(e.codes[0]) } : {}) }, e.status);
    try {
      // Логотип пен мұқаба: бұрынғыдай. Жазылым суреті (offer): ережелер бойынша тексеріледі (docs/photo-requirements.md)
      if (kind !== "offer") return c.json({ ok: true, url: await media.put(bytes, type, kind, `venues/${venueId}`) });
      const [v] = await db.select({ kind: venues.kind }).from(venues).where(eq(venues.id, venueId)).limit(1);
      if (!v) return deny(c);
      const q = (k: string) => c.req.query(k) === "1";
      if (!q("own") || !q("real") || (v.kind === "hair" && !q("consent"))) return fail(new MediaError("declare_needed", 422, ["declare_needed"]));
      const existing = (await db.select({ photos: offers.photos }).from(offers).where(eq(offers.venueId, venueId))).flatMap((r) => r.photos ?? []);
      const { url, result } = await media.putOffer(bytes, type, `venues/${venueId}`, {
        kind: v.kind, cover: q("cover"), existing, title: c.req.query("title")?.slice(0, 120) || undefined, category: c.req.query("category")?.slice(0, 60) || undefined,
      }, undefined, async (u, codes) => { await db.insert(photoReviews).values({ venueId, url: u, codes }); });
      return c.json({ ok: true, url, status: result.status, warnings: result.codes.map((code) => ({ code, ...photoMessage(code) })) });
    } catch (e) { if (e instanceof MediaError) return fail(e); throw e; }
  });

}
