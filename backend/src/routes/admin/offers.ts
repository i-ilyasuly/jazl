import { limitsOf, venueCapOf, venueOutstanding } from "../../services/limits.js";
import { hmac, safeEqual, sigOk, signKey, verifyKeys } from "../../core/secret.js";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../../app.js";
import type { Config } from "../../core/config.js";
import type { Db } from "../../db/client.js";
import { adminLog, admins, authSessions, branches, financeEntries, users, venueApplications, venueNotes, venuePayees, venuePayouts, venues, venueStaff } from "../../db/schema.js";
import { onPackChanged } from "../../bot/packCard.js";
import { accrued, almatyDayStart, balance, balances, earliestAccruedDay, lastPayoutOfGroup, payeesOf, payoutsOf } from "../../services/venueMoney.js";
import { metricsReport, snapshot } from "../../services/metrics.js";
import { ANALYTICS_LINES, offerNeedsCheck, pilotReport } from "../../services/pilot.js";
import { adminPrefDefaults, type Notifier } from "../../notify/index.js";
import { FEATURE_OFF, featureOn, getSettings, refreshFees, setFeature, setSetting, SETTING_DEFAULTS, type Feature, type Settings } from "../../core/settings.js";
import { leftValueSql } from "../../services/value.js";
import { pushRefund, rollbackRefund } from "../../services/refund.js";
import { admission, approve, bankOf, posName, validBin, validIban, type AppData } from "../apply.js";
import { decideComplaint } from "../complaints.js";
import { pruneUnusedPackRating } from "../../services/venueScore.js";
import { stickerUrl } from "../sticker.js";
import { photoMessage } from "../../services/photoMessages.js";
import type { PhotoCode } from "../../services/photoCheck.js";
import { offPeakPrice } from "../../services/offpeak.js";
import { isUuid } from "../../core/validate.js";

import { type AdminCtx, type Row, PAYABLE, TOKEN_TTL, LOCK_MIN, short, head, kindName, almatyMidnight, periodOf, growth, hashPin, pinLen, pinOk, adminSig, adminSigOk, checkPinDb, weakPin, Pin } from "./helpers.js";

export function registerAdminOfferRoutes(r: Hono<Env>, ctx: AdminCtx) {
  const { cfg, db, notify, isAdmin, token, tokenOk, rows, log, checkPin, pinFail, danger, feeExpr, salesIn } = ctx;
  // ── 04 · Ұсыныстар модерациясы ──────────────────────────────────
  const offerRow = (x: Row) => {
    const units = Number(x.units); const regular = Number(x.regular_unit_price) * units; const price = Number(x.price);
    return { id: x.id, title: head(String(x.title)), units, unitName: x.unit_name, price, regular, discount: regular ? Math.round((1 - price / regular) * 100) : 0, unitPrice: Math.round(price / units),
      status: x.status, venue: x.venue, venueId: x.venue_id, kind: x.kind, sold: Number(x.sold ?? 0), isNew: Number(x.sold ?? 0) === 0, reviewNote: x.review_note, photos: (x.photos as string[] | null)?.length ?? 0, validDays: x.valid_days, createdAt: x.created_at };
  };
  r.get("/admin/offers", async (c) => {
    const tab = c.req.query("tab") ?? "queue"; const q = (c.req.query("q") ?? "").trim(); const like = `%${q}%`; const venueId = c.req.query("venue") ?? "";
    const st = tab === "queue" ? ["review"] : tab === "active" ? ["active"] : ["paused", "ended"];
    const list = await rows<Row>(sql`select o.*, v.name as venue, (select count(*) from app.packs p where p.offer_id = o.id and p.status <> 'pending_payment')::int as sold
      from app.offers o join app.venues v on v.id = o.venue_id where o.status in (${sql.join(st.map((x) => sql`${x}`), sql`, `)}) and (${q} = '' or o.title ilike ${like} or v.name ilike ${like}) and (${venueId} = '' or o.venue_id::text = ${venueId})
      order by ${tab === "queue" ? sql`o.created_at` : sql`sold desc`} limit 200`);
    const [n] = await rows<{ queue: number; active: number; stopped: number }>(sql`select count(*) filter (where status = 'review')::int as queue, count(*) filter (where status = 'active')::int as active, count(*) filter (where status in ('paused','ended'))::int as stopped from app.offers`);
    return c.json({ ok: true, counts: n, offers: list.map(offerRow) });
  });
  r.get("/admin/offers/:id", async (c) => {
    const [x] = await rows<Row>(sql`select o.*, v.name as venue, (select count(*) from app.packs p where p.offer_id = o.id and p.status <> 'pending_payment')::int as sold from app.offers o join app.venues v on v.id = o.venue_id where o.id = ${c.req.param("id")}`);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    const o = offerRow(x);
    const s = await getSettings(db);
    const regUnit = Number(x.regular_unit_price);
    const allSizes = (Array.isArray(x.sizes) && x.sizes.length ? x.sizes : [{ units: Number(x.units), price: Number(x.price) }]) as { units: number; price: number }[];
    const sizeDiscs = allSizes.map((sz) => {
      const reg = regUnit * sz.units;
      return { units: sz.units, price: sz.price, regular: reg, discount: reg > 0 ? Math.round((1 - sz.price / reg) * 100) : 0 };
    });
    const minDisc = Math.min(...sizeDiscs.map((z) => z.discount));
    const maxDisc = Math.max(...sizeDiscs.map((z) => z.discount));
    const rulesObj = (x.rules ?? {}) as { offPeak?: { days?: number[]; from?: string; to?: string; pct?: number } | null; planOnly?: boolean; branches?: string[] | null; saleUntil?: string | null };
    const offPeak = rulesObj.offPeak;
    const offPeakOver = offPeak?.pct
      ? allSizes.some((sz) => offPeakPrice(sz.price, offPeak.pct!) < Math.ceil((sz.units * regUnit * (100 - s.offPeakMaxDiscount)) / 100))
      : false;
    const about = String((x.details as { about?: string } | null)?.about ?? "");
    // Тексеру парағы (Figma «Ұсынысты тексеру» + AUD-031 барлық өлшем мен шектер): ok | check | fail
    const checks = [
      { t: "Жеңілдік 10%-дан кем емес", sub: sizeDiscs.length > 1 ? `${minDisc}%–${maxDisc}% (${sizeDiscs.length} өлшем)` : `${o.discount}%`, s: minDisc >= 10 ? "ok" : "fail" },
      { t: `Жеңілдік шектен аспайды (≤ ${s.maxDiscount}%)`, sub: `Ең үлкені ${maxDisc}%`, s: maxDisc <= s.maxDiscount ? "ok" : "fail" },
      ...(offPeak?.pct ? [{ t: `Бос сағат жеңілдігі (≤ ${s.offPeakMaxDiscount}%)`, sub: `Қосымша −${offPeak.pct}% (${offPeak.from ?? ""}–${offPeak.to ?? ""})`, s: offPeakOver ? "fail" : "ok" }] : []),
      { t: "Бөлек баға шынайы", sub: `Бөлек баға ${regUnit.toLocaleString("ru-RU")} ₸: мәзірмен қолмен тексеріңіз`, s: "check" },
      { t: "Фото бар және сапалы", sub: o.photos ? `${o.photos} фото` : "Фото жоқ", s: o.photos ? "ok" : "fail" },
      { t: "Сипаттама толық", sub: about.length >= 40 ? "Құрамы мен шектеулері жазылған" : "Тым қысқа", s: about.length >= 40 ? "ok" : "check" },
      { t: "Мерзімі ережеге сай", sub: `${o.validDays} күн`, s: Number(o.validDays) >= 7 && Number(o.validDays) <= 365 ? "ok" : "fail" },
    ];
    const venueBranches = await rows<{ id: string; address: string; active: boolean }>(sql`select id, address, active from app.branches where venue_id = ${x.venue_id} order by created_at`);
    // «Клиент көретін көрініс» (Патша, 2026-11-25): клиент каталогындағы пішінмен — қосымша сол карточка мен бетті салады
    const lim = limitsOf(x.rules);
    const client = { slug: x.slug, title: x.title, titleRu: x.title_ru ?? null, titleEn: x.title_en ?? null, kind: x.kind, unitName: x.unit_name, units: Number(x.units), price: Number(x.price), regularUnitPrice: regUnit,
      validDays: Number(x.valid_days), photos: x.photos ?? [], status: "active", details: x.details ?? null, category: x.category ?? null, rules: x.rules ?? null, sizes: x.sizes ?? null,
      limit: lim.monthlyLimit || lim.perUserLimit ? { monthly: lim.monthlyLimit, left: lim.monthlyLimit, perUser: lim.perUserLimit } : null, saleUntil: rulesObj.saleUntil ?? null };
    return c.json({ ok: true, offer: { ...o, about, photosList: x.photos, regularUnitPrice: x.regular_unit_price, kindName: kindName[x.kind as string], sizes: x.sizes, venueBranches, checks, client } });
  });
  r.post("/admin/offers/:id/approve", async (c) => {
    const id = c.req.param("id");
    const [x] = await rows<{ title: string; venue: string; status: string }>(sql`select o.title, v.name as venue, o.status from app.offers o join app.venues v on v.id = o.venue_id where o.id = ${id}`);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    if (x.status !== "review") return c.json({ ok: false, error: "not_in_review" }, 409);
    const up = await rows<{ id: string }>(sql`update app.offers set status = 'active', review_note = null where id = ${id} and status = 'review' returning id`);
    if (!up.length) return c.json({ ok: false, error: "not_in_review" }, 409);
    await log(c, "Ұсыныс бекітілді", `${head(x.title)} · ${x.venue}`, { offerId: id });
    await notify?.offerReviewed(id, "approved");
    return c.json({ ok: true });
  });
  // Түзету сұрау (жобаға қайтады, мекеме баннерде көреді) не мүлде қайтару (ended)
  r.post("/admin/offers/:id/fix", async (c) => {
    const b = z.object({ field: z.enum(["price", "photo", "about", "discount", "other"]), text: z.string().trim().min(3).max(300), reject: z.boolean().optional() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [x] = await rows<{ title: string; venue: string }>(sql`select o.title, v.name as venue from app.offers o join app.venues v on v.id = o.venue_id where o.id = ${c.req.param("id")}`);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    const note = { text: b.data.text, field: b.data.field, at: new Date() };
    await db.execute(sql`update app.offers set status = ${b.data.reject ? "ended" : "draft"}, ended_at = ${b.data.reject ? sql`coalesce(ended_at, now())` : sql`null`}, review_note = ${JSON.stringify(note)}::jsonb where id = ${c.req.param("id")}`);
    await log(c, b.data.reject ? "Ұсыныс қайтарылды" : "Ұсынысқа түзету сұралды", `${head(x.title)} · ${x.venue} · ${b.data.text.slice(0, 60)}`, { offerId: c.req.param("id") });
    await notify?.offerReviewed(c.req.param("id"), b.data.reject ? "stopped" : "fix", b.data.text);
    return c.json({ ok: true });
  });
  r.post("/admin/offers/:id/stop", async (c) => {
    const b = z.object({ reason: z.string().trim().min(3).max(200), pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const [x] = await rows<{ title: string; venue: string }>(sql`select o.title, v.name as venue from app.offers o join app.venues v on v.id = o.venue_id where o.id = ${c.req.param("id")}`);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    await db.execute(sql`update app.offers set status = 'paused', rules = coalesce(rules, '{}'::jsonb) - 'pausedByVenue' || '{"pausedByAdmin": true}'::jsonb, review_note = ${JSON.stringify({ text: b.data.reason, field: "stopped", at: new Date() })}::jsonb where id = ${c.req.param("id")}`);
    await log(c, "Ұсыныс тоқтатылды", `${head(x.title)} · ${x.venue}`, { offerId: c.req.param("id"), reason: b.data.reason });
    await notify?.offerReviewed(c.req.param("id"), "stopped", b.data.reason);
    return c.json({ ok: true });
  });
  r.post("/admin/offers/:id/resume", async (c) => {
    const b = z.object({ pin: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const bad = await danger(c, b.data.pin); if (bad) return bad;
    const id = c.req.param("id");
    const [x] = await rows<{ title: string; venue: string; status: string }>(sql`select o.title, v.name as venue, o.status from app.offers o join app.venues v on v.id = o.venue_id where o.id = ${id}`);
    if (!x) return c.json({ ok: false, error: "not_found" }, 404);
    if (x.status !== "paused") return c.json({ ok: false, error: "not_paused" }, 409);
    const up = await rows<{ id: string }>(sql`update app.offers set status = 'active', rules = coalesce(rules, '{}'::jsonb) - 'pausedByAdmin' - 'pausedByVenue', review_note = null where id = ${id} and status = 'paused' returning id`);
    if (!up.length) return c.json({ ok: false, error: "not_paused" }, 409);
    await log(c, "Ұсыныс қайта қосылды", `${head(x.title)} · ${x.venue}`, { offerId: id });
    await notify?.offerReviewed(id, "approved");
    return c.json({ ok: true });
  });

}
