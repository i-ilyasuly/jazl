// B3 · Пакетті қолдану: кассадағы QR (scan), қазір тапсырыс (order), жоспар/жазылу (plan); бас тарту; кассир растауы.
// Басты ереже: бірлік тек транзакция ішінде, пакет жолын бұғаттап (SELECT … FOR UPDATE) шегеріледі — екі сұрау қатар келсе де
// бір бірлік екі рет жұмсалмайды. Әр қолдануға чек (receipts.kind = use | order) жазылады: алу тәсілі, слот, код — ішкі бөлікте.
import { ipFrom } from "../core/rateLimit.js";
import { hmac, safeEqual, sigOk, signKey, verifyKeys } from "../core/secret.js";
import { onPackChanged } from "../bot/packCard.js";
import { createHash } from "node:crypto";
import { Hono, type Context } from "hono";
import { and, desc, eq, gt, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../app.js";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import type { Notifier } from "../notify/index.js";
import { branches, notifyLog, offers, orders, packEvents, packs, qrSessions, receipts, redemptions, users, venueStaff, venues } from "../db/schema.js";
import { stickerUrl } from "./sticker.js";
import { makeDynamicQr, makeSessionQr, parseQr } from "../services/qr.js";
import { branchOpenFor, branchStatus, todayHours } from "../core/hours.js";
import { inOffPeak, type OffPeakT } from "../services/offpeak.js";
import { takeValue, unitPrice as unitPriceOf } from "../services/value.js";
import { iikoCancel, iikoEnqueue, IIKO_COOKING_STATUSES, kickIiko } from "../iiko/index.js";
import { pruneUnusedPackRating } from "../services/venueScore.js";
import { bookingsOf, busySlots, capacityOf, closedEverKey, closedKey, fits, isClosedPlan, isEverClosed, isOrderClosedNow, LIVE, lockVenue, newCode, orderDurMs, returnUnit, serviceMs, settlePlans, type OrderRow as DbOrder } from "../services/orders.js";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type User = typeof users.$inferSelect;
const almaty = (d: Date) => d.toLocaleString("ru-RU", { timeZone: "Asia/Almaty", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const FREE_CANCEL_MS = 2 * 3600_000;
const pgCode = (e: unknown): string | undefined => ((e as { code?: string; cause?: { code?: string } } | null)?.code ?? (e as { cause?: { code?: string } } | null)?.cause?.code);

/** Сынақ QR-ы (qr.ts «static»/«amount»): қосымшаның сканері ғана оқиды */
export const branchQr = (branchId: string, amount?: number) => `MDB1:${branchId}${amount ? `?amount=${amount}` : ""}`;

class UseError extends Error { constructor(public code: string, public status: 400 | 404 | 409 = 409, public extra: Record<string, unknown> = {}) { super(code); } }

/** Пакеттен n бірлік алады (жолды бұғаттап). Қате болса UseError. check — бұғаттан кейінгі қосымша тексеру (мекеме, сома).
 *  amount — осы бірліктердің құны (value.ts: көшірілген құн ескеріледі, қалдық тиын соңғы бірлікке), feePct — сол сәттегі Medeo комиссиясы. */
async function takeUnit(tx: Tx, packId: string, userId: string, n: number, defFee: number, check?: (p: { venueId: string; offerId: string; unitPrice: number; units_left: number; planOnly: boolean; preorder: boolean; offPeak: OffPeakT | null; details: unknown }) => void) {
  const res = await tx.execute(sql`select p.*, o.venue_id as "venueId", o.title,
      coalesce(p.offer_snapshot->>'unitName', o.unit_name) as "unitName", o.slug,
      coalesce((p.offer_snapshot->>'planOnly')::boolean, (o.rules->>'planOnly')::boolean, false) as "planOnly",
      coalesce((p.offer_snapshot->>'preorder')::boolean, (o.rules->>'preorder')::boolean, true) as "preorder",
      case when p.offer_snapshot is not null then jsonb_strip_nulls(jsonb_build_object('choices', p.offer_snapshot->'choices', 'portion', p.offer_snapshot->'portion', 'prepMin', p.offer_snapshot->'prepMin')) else o.details end as details,
      case when p.offer_snapshot is not null then p.offer_snapshot->'branches' else o.rules->'branches' end as "onlyBranches",
      coalesce(v.fee_pct, v.auto_fee_pct, ${defFee})::int as "feePct"
    from app.packs p join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id where p.id = ${packId} and p.user_id = ${userId} for update of p`);
  const p = res.rows[0] as { id: string; offer_id: string; units_left: number; units_total: number; price_paid: number; value_total: number; off_peak: OffPeakT | null; valid_until: Date; status: string; venueId: string; title: string; unitName: string; slug: string; planOnly: boolean; preorder: boolean; details: unknown; feePct: number; onlyBranches: string[] | null; offer_snapshot: unknown } | undefined;
  if (!p) throw new UseError("pack_not_found", 404);
  if (p.status !== "active") throw new UseError("pack_" + p.status);
  if (new Date(p.valid_until).getTime() < Date.now()) throw new UseError("pack_expired");
  const unitPrice = unitPriceOf(p.value_total, p.units_total);
  // Бос сағатпен алынған пакет әрқашан «тек жоспар бойынша» (мекеме кейін ережені өзгертсе де)
  check?.({ venueId: p.venueId, offerId: p.offer_id, unitPrice, units_left: p.units_left, planOnly: p.planOnly || Boolean(p.off_peak), preorder: p.preorder, offPeak: p.off_peak, details: p.details });
  if (p.units_left < n) throw new UseError("no_units", 409, { left: p.units_left });
  const left = p.units_left - n;
  const amount = takeValue(p.value_total, p.units_total, p.units_left, n);
  await tx.update(packs).set({ unitsLeft: left, status: left === 0 ? "used" : "active" }).where(eq(packs.id, packId));
  return { ...p, left, unitPrice, amount };
}

/** Көп филиал (2026-11-18, Тұран шешімі): ұсыныс тек таңдалған филиалдарда жүрсе (rules.branches), басқа филиалда қолданылмайды.
 *  Егер шектелген барлық филиал өшірілген болса — клиент қамалмауы үшін қалған белсенді филиалдарға рұқсат беріледі (#32.3). */
async function assertBranch(tx: Tx, only: string[] | null, branchId: string) {
  if (!Array.isArray(only) || !only.length || only.includes(branchId)) return;
  const rows = await tx.select({ address: branches.address }).from(branches).where(and(inArray(branches.id, only), eq(branches.active, true))).orderBy(branches.createdAt);
  if (!rows.length) return;
  throw new UseError("other_branch", 409, { branches: rows.map((r) => r.address) });
}

/** Тапсырыстан не жоспардан бас тарту: бірлік пакетке бір-ақ рет қайтады (тапсырыс жолы бұғатталады).
 *  Тегін: жоспарда — уақытқа 2 сағаттан көп қалса не мекеме жабық болса (ready күйінде де, iiko пісіруді бастамаған болса);
 *  тапсырыста — мекеме әлі қабылдамаса не мекеме жабық болса (accepted/ready күйінде де). (#10, #11, #12, #15a)
 *  packId берілсе — сол пакеттің жоспары болуы керек (ауыстыру). */
async function cancelOrderTx(tx: Tx, id: string, userId: string, packId?: string) {
  const o = (await tx.execute(sql`select * from app.orders where id = ${id} and user_id = ${userId} for update`)).rows[0] as unknown as DbOrder | undefined;
  if (!o || (packId !== undefined && (o.pack_id !== packId || o.type !== "plan"))) throw new UseError("not_found", 404);
  const venueClosed = (await isOrderClosedNow(tx, o)) || (await isClosedPlan(tx, id)) || (await isEverClosed(tx, id));
  const allowedStatuses = o.type === "plan" || venueClosed ? ["sent", "accepted", "ready"] : ["sent", "accepted"];
  if (!allowedStatuses.includes(o.status)) throw new UseError("order_" + o.status);
  if (!venueClosed) {
    const [ik] = (await tx.execute(sql`select iiko_status from app.iiko_orders where kind = 'order' and ref_id = ${id} and status in ('created','sent') limit 1`)).rows as { iiko_status: string | null }[];
    if (ik?.iiko_status && (IIKO_COOKING_STATUSES as readonly string[]).includes(ik.iiko_status)) throw new UseError("too_late");
  }
  const free = venueClosed
    ? true
    : o.type !== "plan"
    ? o.status === "sent"
    : o.scheduled_at !== null && new Date(o.scheduled_at).getTime() - Date.now() >= FREE_CANCEL_MS;
  if (!free) throw new UseError("too_late");
  await returnUnit(tx, o, "cancelled", {}, venueClosed);
  return o;
}

function meta(c: Context<Env>, user: User) {
  const ip = ipFrom(c.req.header("x-forwarded-for")) ?? "";
  return {
    customer: { firstName: user.firstName, lastName: user.lastName, fullName: [user.firstName, user.lastName].filter(Boolean).join(" "), username: user.username ? "@" + user.username : null, phone: user.phone ?? null },
    client: { platform: c.req.header("x-tg-platform") ?? null, tgVersion: c.req.header("x-tg-version") ?? null, appVersion: c.req.header("x-app-version") ?? null, userAgent: c.req.header("user-agent") ?? null,
      ipHash: ip ? createHash("sha256").update(ip).digest("hex").slice(0, 16) : null, authDate: c.get("auth").authDate },
  };
}

export function usageRoutes(cfg: Config, db: Db, notify?: Notifier) {
  const r = new Hono<Env>();
  const fail = (c: Context<Env>, e: unknown) => {
    if (e instanceof UseError) return c.json({ ok: false, error: e.code, ...e.extra }, e.status);
    throw e;
  };

  // ── Кассадағы QR ──────────────────────────────────────────────
  // QR-ды алдын ала тану: қай мекеме, неше дана, мерзімі өтпеді ме (клиент төлем парағында көрсетеді)
  // Кассир сеансы: пакет (ұсыныс), дана, мерзім, қолданылған ба
  const sessionOf = async (id: string) => (await db.select({ s: qrSessions, o: offers }).from(qrSessions).leftJoin(offers, eq(qrSessions.offerId, offers.id)).where(eq(qrSessions.id, id)).limit(1))[0];

  /** Жапсырма коды → филиал, белсенділік, мекеме күйі және жапсырма режимі */
  const stickerBranch = async (code: string) => {
    const [x] = await db.select({ id: branches.id, active: branches.active, venueStatus: venues.status, en: venues.stickerEnabled })
      .from(branches).innerJoin(venues, eq(branches.venueId, venues.id)).where(eq(branches.stickerCode, code)).limit(1);
    return x ? { branchId: x.id, active: x.active, venueStatus: x.venueStatus, enabled: x.en } : undefined;
  };

  r.post("/qr/resolve", async (c) => {
    const raw = String((await c.req.json().catch(() => ({})))?.qr ?? "");
    const q = parseQr(raw, verifyKeys(cfg));
    if (!q) return c.json({ ok: false, error: "not_medeo_qr" }, 400);
    if (q.kind === "static" && cfg.PAYMENTS_MODE !== "test") return c.json({ ok: false, error: "static_qr_disabled" }, 400);
    const stk = q.kind === "sticker" ? await stickerBranch(q.code) : undefined;
    if (q.kind === "sticker" && (!stk || !stk.active || stk.venueStatus === "closed")) return c.json({ ok: false, error: "branch_not_found" }, 404);
    if (stk && !stk.enabled && cfg.PAYMENTS_MODE !== "test") return c.json({ ok: false, error: "static_qr_disabled" }, 400);
    let branchId: string; let units: number | null = null; let offer: { slug: string; title: string } | null = null; let valid = true; let expired = false;
    if (q.kind === "session") {
      const ss = q.valid ? await sessionOf(q.sessionId) : undefined;
      if (!ss) return c.json({ ok: false, error: "bad_qr" }, 400);
      if (ss.s.redemptionId) return c.json({ ok: false, error: "qr_used" }, 409);
      if (ss.s.cancelledAt) return c.json({ ok: false, error: "qr_cancelled" }, 409);
      branchId = ss.s.branchId; units = ss.s.units; offer = ss.o ? { slug: ss.o.slug, title: ss.o.title } : null;
      expired = q.expired || ss.s.expiresAt.getTime() < Date.now();
    } else if (q.kind === "sticker") { branchId = stk!.branchId; }
    else {
      branchId = q.branchId;
      if (q.kind === "dynamic") {
        if (!q.valid) return c.json({ ok: false, error: "bad_qr" }, 400);
        units = q.units; valid = q.valid; expired = q.expired;
      }
    }
    const [br] = await db.select({ b: branches, v: venues }).from(branches).innerJoin(venues, eq(branches.venueId, venues.id)).where(eq(branches.id, branchId)).limit(1);
    if (!br || !br.b.active || br.v.status === "closed") return c.json({ ok: false, error: "branch_not_found" }, 404);
    const bs = branchStatus(br.b);
    if (!bs.open) return c.json({ ok: false, error: "branch_closed", venue: br.v.name, until: bs.until, kind: bs.kind, reason: bs.reason ?? null }, 409);
    return c.json({ ok: true, kind: q.kind === "session" ? "dynamic" : q.kind === "sticker" ? "static" : q.kind, sticker: q.kind === "sticker", venue: { slug: br.v.slug, name: br.v.name }, branch: { id: br.b.id, address: br.b.address },
      units, offer, amount: q.kind === "amount" ? q.amount : null, valid, expired });
  });

  // Сканер істемесе: кассир QR-ының астындағы 4 таңбалы код (30 с жарамды, +15 с ауысу буфері #14) → сол сеанстың QR-ы
  r.post("/qr/code", async (c) => {
    const code = String((await c.req.json().catch(() => ({})))?.code ?? "").replace(/\D/g, "");
    if (code.length !== 4) return c.json({ ok: false, error: "bad_request" }, 400);
    const cutoff = new Date(Date.now() - 15_000);
    const [ss] = await db.select({ s: qrSessions, b: branches, v: venues }).from(qrSessions)
      .innerJoin(branches, eq(qrSessions.branchId, branches.id))
      .innerJoin(venues, eq(branches.venueId, venues.id))
      .where(and(
        or(
          and(eq(qrSessions.code, code), gt(qrSessions.codeExp, cutoff)),
          and(eq(qrSessions.prevCode, code), gt(qrSessions.prevCodeExp, cutoff)),
        ),
        gt(qrSessions.expiresAt, new Date()),
        isNull(qrSessions.redemptionId),
        isNull(qrSessions.cancelledAt),
      ))
      .orderBy(sql`(${qrSessions.code} = ${code}) desc`, desc(qrSessions.createdAt))
      .limit(1);
    if (!ss) return c.json({ ok: false, error: "code_not_found" }, 404);
    if (!ss.b.active || ss.v.status === "closed") return c.json({ ok: false, error: "branch_not_found" }, 404);
    const bs = branchStatus(ss.b);
    if (!bs.open) return c.json({ ok: false, error: "branch_closed", venue: ss.v.name, until: bs.until, kind: bs.kind, reason: bs.reason ?? null }, 409);
    return c.json({ ok: true, qr: makeSessionQr(signKey(cfg), ss.s.id).payload });
  });

  const redeemPrevReply = async (dbQ: Tx | Db, packId: string, idempotencyKey: string, isSticker: boolean) => {
    const [prev] = await dbQ.select().from(redemptions).where(and(eq(redemptions.packId, packId), eq(redemptions.idempotencyKey, idempotencyKey))).limit(1);
    if (!prev) return null;
    const [rc] = await dbQ.select({ id: receipts.id, no: receipts.no }).from(receipts).where(and(eq(receipts.packId, packId), eq(receipts.kind, "use"), sql`${receipts.internal}->>'redemptionId' = ${prev.id}`)).limit(1);
    const [pk] = await dbQ.select({ left: packs.unitsLeft }).from(packs).where(eq(packs.id, packId)).limit(1);
    const [pbr] = await dbQ.select({ address: branches.address, venue: venues.name }).from(branches).innerJoin(venues, eq(branches.venueId, venues.id)).where(eq(branches.id, prev.branchId)).limit(1);
    const at = prev.createdAt;
    return {
      left: pk?.left ?? 0, units: prev.units,
      at: at.toISOString(), address: pbr?.address ?? null,
      receipt: rc ? { id: rc.id, no: "MD-" + rc.no } : null,
      ...(isSticker ? { confirm: { at: at.toISOString(), until: new Date(at.getTime() + 5 * 60_000).toISOString(), venue: pbr?.venue ?? "", address: pbr?.address ?? "" } } : {}),
    };
  };

  const Redeem = z.object({ packId: z.string().uuid(), qr: z.string().min(5).max(300), units: z.number().int().min(1).max(20).default(1), idempotencyKey: z.string().min(8).max(64) }).strict();
  r.post("/redeem", async (c) => {
    const b = Redeem.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const user = c.get("user");
    const q = parseQr(b.data.qr, verifyKeys(cfg));
    if (!q) return c.json({ ok: false, error: "not_medeo_qr" }, 400);
    if ((q.kind === "dynamic" || q.kind === "session") && !q.valid) return c.json({ ok: false, error: "bad_qr" }, 400);
    if ((q.kind === "dynamic" || q.kind === "session") && q.expired) return c.json({ ok: false, error: "qr_expired" }, 409);
    const ss = q.kind === "session" ? await sessionOf(q.sessionId) : undefined;
    if (q.kind === "session" && !ss) return c.json({ ok: false, error: "bad_qr" }, 400);
    if (q.kind === "static" && cfg.PAYMENTS_MODE !== "test") return c.json({ ok: false, error: "static_qr_disabled" }, 400);
    const stk = q.kind === "sticker" ? await stickerBranch(q.code) : undefined;
    if (q.kind === "sticker" && (!stk || !stk.active || stk.venueStatus === "closed")) return c.json({ ok: false, error: "branch_not_found" }, 404);
    if (stk && !stk.enabled && cfg.PAYMENTS_MODE !== "test") return c.json({ ok: false, error: "static_qr_disabled" }, 400);
    const units = b.data.units;
    if (q.kind === "dynamic" && units !== q.units) return c.json({ ok: false, error: "units_mismatch", expectedUnits: q.units }, 409);
    if (ss && units !== ss.s.units) return c.json({ ok: false, error: "units_mismatch", expectedUnits: ss.s.units }, 409);
    const branchId = ss ? ss.s.branchId : stk ? stk.branchId : (q as { branchId: string }).branchId;
    const prev0 = await redeemPrevReply(db, b.data.packId, b.data.idempotencyKey, q.kind === "sticker");
    if (prev0) return c.json({ ok: true, repeated: true, ...prev0 });
    const [br] = await db.select({ b: branches, v: venues }).from(branches).innerJoin(venues, eq(branches.venueId, venues.id)).where(eq(branches.id, branchId)).limit(1);
    if (!br || !br.b.active || br.v.status === "closed") return c.json({ ok: false, error: "branch_not_found" }, 404);
    const bs = branchStatus(br.b);
    if (!bs.open) return c.json({ ok: false, error: "branch_closed", venue: br.v.name, until: bs.until, kind: bs.kind, reason: bs.reason ?? null }, 409); // Figma: жұмыс уақытынан тыс QR төлем қабылданбайды
    try {
      const out = await db.transaction(async (tx) => {
        // Қатар келген бірдей idempotencyKey сұраныстары кезекке тұрады (#8)
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${user.id}), hashtext(${b.data.idempotencyKey}))`);
        const prevTx = await redeemPrevReply(tx, b.data.packId, b.data.idempotencyKey, q.kind === "sticker");
        if (prevTx) return { repeated: true as const, res: prevTx };
        const [brTx] = await tx.select({ b: branches, v: venues }).from(branches).innerJoin(venues, eq(branches.venueId, venues.id)).where(eq(branches.id, branchId)).limit(1);
        if (!brTx || !brTx.b.active || brTx.v.status === "closed") throw new UseError("branch_not_found", 404);
        const bsTx = branchStatus(brTx.b);
        if (!bsTx.open) throw new UseError("branch_closed", 409, { venue: brTx.v.name, until: bsTx.until, kind: bsTx.kind, reason: bsTx.reason ?? null });
        // Сеанс бір рет қана төленеді: жолды бұғаттаймыз (екі клиент бір QR-ды қатар сканерлесе — біреуі ғана өтеді)
        if (ss) {
          const lk = (await tx.execute(sql`select redemption_id, cancelled_at, expires_at from app.qr_sessions where id = ${ss.s.id} for update`)).rows[0] as { redemption_id: string | null; cancelled_at: Date | null; expires_at: Date };
          if (lk.redemption_id) throw new UseError("qr_used");
          if (lk.cancelled_at) throw new UseError("qr_cancelled");
          if (new Date(lk.expires_at).getTime() < Date.now()) throw new UseError("qr_expired");
        }
        const settled = await settlePlans(tx, b.data.packId, br.v.id, units); // жоспармен келіп, QR сканерледі — екі бірлік кетпейді (#9)
        const p = await takeUnit(tx, b.data.packId, user.id, units, cfg.MEDEO_FEE_PCT, (x) => {
          if (x.venueId !== br.v.id) throw new UseError("other_venue", 409, { venue: br.v.name });
          // «Тек жоспар бойынша» ұсыныс: кассада QR-мен қолданылмайды — алдын ала жазылу/жоспар арқылы ғана
          if (x.planOnly) throw new UseError("plan_only", 409);
          if (ss?.o && x.offerId !== ss.o.id) throw new UseError("other_offer", 409, { offer: ss.o.title });
          if (q.kind === "amount") {
            // Банк терминалы: сома = дана × 1 бірлік бағасы болуы керек
            if (q.amount % x.unitPrice !== 0) throw new UseError("amount_mismatch", 409, { amount: q.amount, unitPrice: x.unitPrice });
            const k = q.amount / x.unitPrice;
            if (k !== units) throw new UseError("units_mismatch", 409, { expectedUnits: k, amount: q.amount, unitPrice: x.unitPrice });
          }
        });
        await assertBranch(tx, p.onlyBranches, branchId);
        const [rd] = await tx.insert(redemptions).values({ packId: p.id, branchId, units, idempotencyKey: b.data.idempotencyKey, cashierId: ss?.s.createdBy ?? null, amount: p.amount, feePct: p.feePct }).returning();
        if (ss) await tx.update(qrSessions).set({ redemptionId: rd.id }).where(eq(qrSessions.id, ss.s.id));
        await tx.insert(packEvents).values({ packId: p.id, type: "use", unitsDelta: -units, meta: { via: "scan", qr: q.kind, branchId, redemptionId: rd.id } });
        const at = rd.createdAt;
        const [rc] = await tx.insert(receipts).values({ kind: "use", userId: user.id, packId: p.id, venueId: br.v.id, branchId, total: p.amount,
          public: { title: units > 1 ? `${units} бірлік пайдаланылды` : "Бірлік пайдаланылды", status: "Расталды", dateLocal: almaty(at), seller: { name: br.v.name, address: br.b.address, bin: null },
            item: { title: p.title, units, unitName: p.unitName, pricePerUnit: p.unitPrice }, left: p.left, via: q.kind === "amount" ? "Банк терминалының QR-ы" : q.kind === "sticker" ? "Мекеме жапсырмасы" : "Кассадағы Medeo QR", extra: ss && ss.s.extra ? { amount: ss.s.extra, note: "кассада бөлек төленеді" } : null },
          internal: { version: 1, redemptionId: rd.id, ...meta(c, user), item: { title: p.title, units, unitName: p.unitName, packSlug: p.slug },
            fulfillment: { type: "scan", slot: null, code: null, branchId, qr: q.kind, qrAmount: q.kind === "amount" ? q.amount : null, sessionId: ss?.s.id ?? null, cashierId: ss?.s.createdBy ?? null, extra: ss?.s.extra ?? 0 }, status: { current: "done", history: [{ status: "done", at }] }, unitsLeftAfter: p.left, rating: null } }).returning();
        // Жапсырмамен қолданғанда клиент кассирге «тірі растау» экранын көрсетеді: уақыты мен мерзімі (5 мин) серверден
        return { repeated: false as const, rid: rd.id, settled, res: { left: p.left, units, at: at.toISOString(), address: br.b.address, receipt: { id: rc.id, no: "MD-" + rc.no }, ...(q.kind === "sticker" ? { confirm: { at: at.toISOString(), until: new Date(at.getTime() + 5 * 60_000).toISOString(), venue: br.v.name, address: br.b.address } } : {}) } };
      });
      if (out.repeated) return c.json({ ok: true, repeated: true, ...out.res });
      await notify?.used(out.rid, out.res.receipt.no);
      for (const id of out.settled.ids) await iikoCancel(db, cfg, "order", id);
      await iikoEnqueue(db, cfg, "redemption", out.rid); kickIiko(db, cfg, notify); // мекемеде iiko қосулы болса — кассаға тапсырыс
      for (const pid of new Set([b.data.packId, ...out.settled.packIds])) void onPackChanged(pid); // пакет картасындағы санақ жаңарады (#9)
      return c.json({ ok: true, repeated: false, ...out.res });
    } catch (e) {
      if (pgCode(e) === "23505") {
        const again = await redeemPrevReply(db, b.data.packId, b.data.idempotencyKey, q.kind === "sticker");
        if (again) return c.json({ ok: true, repeated: true, ...again });
      }
      return fail(c, e);
    }
  });

  const orderPrevReply = async (dbQ: Tx | Db, userId: string, idempotencyKey: string) => {
    const [prev] = await dbQ.select().from(orders).where(and(eq(orders.userId, userId), eq(orders.idempotencyKey, idempotencyKey))).limit(1);
    if (!prev) return null;
    const [pk] = await dbQ.select({ left: packs.unitsLeft }).from(packs).where(eq(packs.id, prev.packId)).limit(1);
    const [rc] = await dbQ.select({ id: receipts.id, no: receipts.no }).from(receipts).where(and(eq(receipts.packId, prev.packId), eq(receipts.kind, "order"), sql`${receipts.internal}->>'orderId' = ${prev.id}`)).limit(1);
    return { order: orderDto(prev), left: pk?.left ?? 0, receipt: rc ? { id: rc.id, no: "MD-" + rc.no } : null };
  };

  // ── Тапсырыс (қазір) және жоспар (күн/уақыт) ─────────────────────
  const Order = z.object({ packId: z.string().uuid(), type: z.enum(["now", "plan"]), branchId: z.string().uuid().optional(), scheduledAt: z.string().datetime().optional(), moveFrom: z.string().uuid().optional(), courier: z.boolean().optional(), idempotencyKey: z.string().min(8).max(64),
    choice: z.record(z.string().min(1).max(24), z.string().min(1).max(60)).refine((x) => Object.keys(x).length <= 5).optional() }).strict();
  r.post("/orders", async (c) => {
    const b = Order.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const d = b.data; const user = c.get("user");
    if (d.moveFrom && d.type !== "plan") return c.json({ ok: false, error: "bad_request" }, 400);
    const prev0 = await orderPrevReply(db, user.id, d.idempotencyKey);
    if (prev0) return c.json({ ok: true, repeated: true, ...prev0 });
    const at = d.type === "plan" ? new Date(d.scheduledAt ?? "") : null;
    if (d.type === "plan" && (!at || isNaN(at.getTime()) || at.getTime() < Date.now() + 15 * 60_000)) return c.json({ ok: false, error: "bad_slot" }, 400);
    try {
      const out = await db.transaction(async (tx) => {
        // Қатар келген бірдей idempotencyKey сұраныстары кезекке тұрады (#8)
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${user.id}), hashtext(${d.idempotencyKey}))`);
        const prevTx = await orderPrevReply(tx, user.id, d.idempotencyKey);
        if (prevTx) return { repeated: true as const, res: prevTx };
        // Ауыстыру: ескі жоспардың бірлігі қайтып, жаңасына сол бірлік жұмсалады — бір транзакцияда. Сондықтан соңғы бірлікпен де болады,
        // ал жаңа уақыт өтпесе (жабық, пакет мерзімінен кейін) ескі жоспар орнында қалады.
        const from = d.moveFrom ? await cancelOrderTx(tx, d.moveFrom, user.id, d.packId) : null;
        const p = await takeUnit(tx, d.packId, user.id, 1, cfg.MEDEO_FEE_PCT, (x) => {
          if (x.planOnly && d.type === "now") throw new UseError("plan_only", 409);
          // Мекеме ұсыныста «Алдын ала тапсырысты» өшірсе — тек кассадағы QR. Бұрын жасалған жоспарды ауыстыруға бола береді
          if (!x.preorder && !x.planOnly && !from) throw new UseError("no_preorder");
          // Бос сағат пакеті: келу уақыты мен қызмет ұзақтығы мекеменің бос терезесіне сыюы керек (#13)
          if (x.offPeak && at && !inOffPeak(x.offPeak, at, serviceMs(x.details))) throw new UseError("off_peak_slot", 400, { window: x.offPeak });
        });
        if (at && at.getTime() > new Date(p.valid_until).getTime()) throw new UseError("slot_after_expiry", 400);
        // Таңдау тек ұсыныстағы нұсқалардан (екі тілдегі атауы да қабылданады); артық кілт — қате
        let choice: Record<string, string> | null = null;
        if (d.choice && Object.keys(d.choice).length) {
          const snapChoices = (p.details as { choices?: { key: string; items: string[]; itemsRu?: string[] }[] } | null)?.choices;
          const opts = Array.isArray(snapChoices) ? snapChoices : (((await tx.select({ details: offers.details }).from(offers).where(eq(offers.id, p.offer_id)))[0]?.details as { choices?: { key: string; items: string[]; itemsRu?: string[] }[] } | null)?.choices ?? []);
          choice = {};
          for (const [k, v] of Object.entries(d.choice)) {
            const o = opts.find((x) => x.key === k);
            const i = o ? o.items.indexOf(v) : -1; const ir = o?.itemsRu ? o.itemsRu.indexOf(v) : -1;
            if (!o || (i < 0 && ir < 0)) throw new UseError("bad_choice", 400, { key: k });
            choice[k] = o.items[i >= 0 ? i : ir]; // мекемеге әрқашан негізгі (қазақша) атауы
          }
        }
        const [v] = await tx.select().from(venues).where(eq(venues.id, p.venueId));
        if (!v || v.status === "closed") throw new UseError("branch_not_found", 404);
        if (d.type === "now" && !v.acceptsPreorder) throw new UseError("no_preorder");
        const only = Array.isArray(p.onlyBranches) && p.onlyBranches.length ? p.onlyBranches : null;
        const refAt = at ?? new Date();
        const durMs = orderDurMs(d.type, p.details);
        // Патша (2026-11-23): клиент филиалды өзі таңдайды (әдепкі — ең жақын ашығы). Таңдамаса (ескі нұсқа) — ашық тұрған біріншісі
        const restricted = only ? await tx.select().from(branches).where(and(eq(branches.venueId, v.id), eq(branches.active, true), inArray(branches.id, only))).orderBy(branches.createdAt) : [];
        const cand = d.branchId ? await tx.select().from(branches).where(and(eq(branches.id, d.branchId), eq(branches.venueId, v.id), eq(branches.active, true)))
          : (restricted.length ? restricted : await tx.select().from(branches).where(and(eq(branches.venueId, v.id), eq(branches.active, true))).orderBy(branches.createdAt));
        const br = d.branchId ? cand[0] : cand.find((x) => branchOpenFor(x, refAt, durMs)) ?? cand[0];
        if (!br) throw new UseError("branch_not_found", 404);
        await assertBranch(tx, only, br.id);
        // Филиал сол уақытта жабық болса не қызмет/дайындау уақыты жабылғанға дейін сыймаса — тапсырыс жіберілмейді (#13)
        if (!branchOpenFor(br, refAt, durMs)) {
          const bs = branchStatus(br, refAt);
          if (bs.open) throw new UseError("branch_closed", 409, { address: br.address, until: null, kind: bs.kind, reason: "closing_soon" });
          throw new UseError("branch_closed", 409, { address: br.address, until: bs.until, kind: bs.kind, reason: bs.reason ?? null });
        }
        await lockVenue(tx, v.id);
        if (at) {
          // Сол уақытта орын бар ма (филиал қойған сан; шаштараздың әдепкісі — 1)
          const cap = capacityOf(br, v.kind);
          if (cap !== null && !fits(await bookingsOf(tx, br.id), cap, at.getTime(), serviceMs(p.details))) throw new UseError("slot_full", 409);
        }
        const code = await newCode(tx, v.id);
        const [o] = await tx.insert(orders).values({ type: d.type, packId: p.id, userId: user.id, branchId: br.id, scheduledAt: at, code, courier: d.courier ?? false, idempotencyKey: d.idempotencyKey, amount: p.amount, feePct: p.feePct, choice }).returning();
        await tx.insert(packEvents).values({ packId: p.id, type: d.type === "plan" ? "plan" : "order", unitsDelta: -1, meta: { orderId: o.id, orderNo: o.no, scheduledAt: at } });
        const now = new Date();
        const slot = at ? almaty(at) : "қазір (~15 мин)";
        const [rc] = await tx.insert(receipts).values({ kind: "order", userId: user.id, packId: p.id, venueId: v.id, branchId: br.id, total: p.amount,
          public: { title: d.type === "plan" ? (v.kind === "hair" ? "Жазылу расталды" : "Жоспарланды") : "Тапсырыс жіберілді", status: "Жіберілді", dateLocal: almaty(now),
            seller: { name: v.name, address: br.address, bin: null }, item: { title: p.title, units: 1, unitName: p.unitName, pricePerUnit: p.unitPrice },
            order: { no: o.no, slot, code, courier: o.courier, ...(choice ? { choice } : {}) }, left: p.left },
          internal: { version: 1, orderId: o.id, ...meta(c, user), item: { title: p.title, units: 1, unitName: p.unitName, packSlug: p.slug },
            fulfillment: { type: d.type === "plan" ? "plan" : "order", slot: at ?? "now", code, courier: o.courier, branchId: br.id },
            status: { current: "sent", history: [{ status: "sent", at: now }] }, unitsLeftAfter: p.left, rating: null } }).returning();
        return { repeated: false as const, from: from?.scheduled_at ?? null, res: { order: orderDto(o), left: p.left, receipt: { id: rc.id, no: "MD-" + rc.no } } };
      });
      if (out.repeated) return c.json({ ok: true, repeated: true, ...out.res });
      await notify?.order(out.res.order.id, out.from ? new Date(out.from) : undefined);
      if (d.moveFrom) await iikoCancel(db, cfg, "order", d.moveFrom);
      await iikoEnqueue(db, cfg, "order", out.res.order.id); kickIiko(db, cfg, notify);
      void onPackChanged(d.packId);
      return c.json({ ok: true, repeated: false, ...out.res });
    } catch (e) {
      if (pgCode(e) === "23505") {
        const again = await orderPrevReply(db, user.id, d.idempotencyKey);
        if (again) return c.json({ ok: true, repeated: true, ...again });
      }
      return fail(c, e);
    }
  });

  // Тапсырыс/жоспар бетіне: пакет жарамды филиалдар (ұсыныс ережесі «тек кейбір филиалдар» ескеріледі), бүгінгі күйі мен жұмыс уақыты.
  // Қашықтықты клиент өзі есептейді (орналасу телефоннан шықпайды).
  // busy — орын қалмаған уақыттар (ISO), closedUntil — уақытша жабық болса. ?move=<тапсырыс> — ауыстырылып жатқан жоспар өз орнын «бос емес» қылмайды.
  r.get("/packs/:id/branches", async (c) => {
    const [row] = (await db.execute(sql`select o.venue_id, v.status as venue_status,
      case when p.offer_snapshot is not null then jsonb_strip_nulls(jsonb_build_object('choices', p.offer_snapshot->'choices', 'portion', p.offer_snapshot->'portion', 'prepMin', p.offer_snapshot->'prepMin')) else o.details end as details,
      v.kind,
      case when p.offer_snapshot is not null then p.offer_snapshot->'branches' else o.rules->'branches' end as only
      from app.packs p join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id where p.id = ${c.req.param("id")} and p.user_id = ${c.get("user").id}`)).rows as { venue_id: string; venue_status: string; details: unknown; kind: string; only: string[] | null }[];
    if (!row) return c.json({ ok: false, error: "pack_not_found" }, 404);
    const only = Array.isArray(row.only) && row.only.length ? row.only : null;
    const restricted = only ? await db.select().from(branches).where(and(eq(branches.venueId, row.venue_id), eq(branches.active, true), inArray(branches.id, only))).orderBy(branches.createdAt) : [];
    const bs = restricted.length ? restricted : await db.select().from(branches).where(and(eq(branches.venueId, row.venue_id), eq(branches.active, true))).orderBy(branches.createdAt);
    const mv = c.req.query("move"); const move = mv && /^[0-9a-f-]{36}$/i.test(mv) ? mv : undefined;
    const durMs = serviceMs(row.details);
    const nowDurMs = orderDurMs("now", row.details);
    const durationMin = Math.round(durMs / 60_000);
    const now = new Date();
    const venueClosed = row.venue_status === "closed";
    const busy = venueClosed ? bs.map(() => [] as string[]) : await Promise.all(bs.map(async (b) => { const cap = capacityOf(b, row.kind); return cap === null ? [] : busySlots(await bookingsOf(db, b.id, move), cap, durMs); }));
    return c.json({ ok: true, venueClosed, branches: bs.map((b, i) => {
      if (venueClosed) return { id: b.id, address: b.address, lat: b.lat, lng: b.lng, phone: b.phone, courier: b.allowsCourier, open: false, orderOpen: false, venueClosed: true, durationMin, kind: "closed", until: null, reason: null, today: null, hours: null, holidays: [], closedUntil: null, busy: [] };
      const st = branchStatus(b, now);
      return { id: b.id, address: b.address, lat: b.lat, lng: b.lng, phone: b.phone, courier: b.allowsCourier, open: st.open, orderOpen: st.open && branchOpenFor(b, now, nowDurMs), venueClosed: false, durationMin, kind: st.kind, until: st.until, reason: st.reason ?? null, today: todayHours(b, now), hours: b.is247 ? "247" : b.hours, holidays: b.holidays ?? [], closedUntil: b.closedUntil && b.closedUntil.getTime() > Date.now() ? b.closedUntil : null, busy: busy[i] };
    }) });
  });

  // ?from=&to= (ISO) — жоспарланған уақыт аралығы (Figma 16 P1-A күнтізбесінің түсті нүктелері: kind бойынша түс)
  r.get("/orders", async (c) => {
    const d = (k: string) => { const v = c.req.query(k); return v && !Number.isNaN(Date.parse(v)) ? new Date(v) : null; };
    const from = d("from"), to = d("to");
    const where = and(eq(orders.userId, c.get("user").id), ...(from ? [gte(orders.scheduledAt, from)] : []), ...(to ? [lt(orders.scheduledAt, to)] : []));
    const rows = await db.select({ o: orders, p: packs, off: offers, v: venues, b: branches }).from(orders).innerJoin(packs, eq(orders.packId, packs.id)).innerJoin(offers, eq(packs.offerId, offers.id))
      .innerJoin(venues, eq(offers.venueId, venues.id)).innerJoin(branches, eq(orders.branchId, branches.id)).where(where).orderBy(desc(orders.createdAt)).limit(from || to ? 200 : 50);
    const liveIds = rows.filter((x) => (LIVE as readonly string[]).includes(x.o.status)).map((x) => x.o.id);
    const closedKeys = liveIds.length ? liveIds.flatMap((id) => [closedKey(id), closedEverKey(id)]) : [];
    const logged = closedKeys.length ? await db.select({ key: notifyLog.key }).from(notifyLog).where(inArray(notifyLog.key, closedKeys)) : [];
    const closedEverIds = new Set(logged.map((l) => l.key.replace(/^pclosed(?:_ever)?:/, "")));
    return c.json({ ok: true, orders: rows.map((x) => {
      const live = (LIVE as readonly string[]).includes(x.o.status);
      const snap = x.p.offerSnapshot as { portion?: unknown } | null;
      const details = snap?.portion !== undefined ? snap : x.off.details;
      const closedNow = live && (!x.b.active || x.v.status === "closed" || (x.o.type === "plan" && x.o.scheduledAt ? !branchOpenFor(x.b, x.o.scheduledAt, serviceMs(details)) : !branchStatus(x.b).open));
      const closed = live && (closedNow || closedEverIds.has(x.o.id));
      return { ...orderDto(x.o), closed, title: x.off.title, titleRu: x.off.titleRu, offerSlug: x.off.slug, venue: x.v.name, venueSlug: x.v.slug, kind: x.v.kind, address: x.b.address };
    }) });
  });

  // Бас тарту (ережесі — cancelOrderTx): бірлік қайтады, мекемеге хабар барады
  r.post("/orders/:id/cancel", async (c) => {
    const user = c.get("user"); const id = c.req.param("id");
    try {
      const packId = await db.transaction(async (tx) => {
        const o = await cancelOrderTx(tx, id, user.id);
        return o.pack_id;
      });
      await notify?.orderCancelled(id);
      await iikoCancel(db, cfg, "order", id); kickIiko(db, cfg, notify);
      void onPackChanged(packId);
      return c.json({ ok: true, returned: 1 });
    } catch (e) { return fail(c, e); }
  });

  // ── Мекеме персоналы (кассир, менеджер, иесі) ─────────────────────
  const staffVenues = async (userId: string) => (await db.select({ venueId: venueStaff.venueId }).from(venueStaff).where(and(eq(venueStaff.userId, userId), eq(venueStaff.status, "active")))).map((x) => x.venueId);
  /** Патша (2026-11-23): филиалға бекітілген кассир/менеджер тек өз филиалының тапсырысын көреді және береді; иесі — барлығын.
   *  Қайтарады: SQL шарты (orders → branches қосылған сұрауға) не null (қызметкер емес). */
  const staffScope = async (userId: string) => {
    const rows = await db.select({ venueId: venueStaff.venueId, branchId: venueStaff.branchId, role: venueStaff.role }).from(venueStaff).where(and(eq(venueStaff.userId, userId), eq(venueStaff.status, "active")));
    if (!rows.length) return null;
    const whole = rows.filter((x) => x.role === "owner" || !x.branchId).map((x) => x.venueId);
    const only = rows.filter((x) => x.role !== "owner" && x.branchId).map((x) => x.branchId!);
    const parts = [whole.length ? inArray(branches.venueId, whole) : undefined, only.length ? inArray(branches.id, only) : undefined].filter(Boolean);
    return { cond: parts.length === 1 ? parts[0]! : or(...parts)!, allows: (b: { id: string; venueId: string }) => whole.includes(b.venueId) || only.includes(b.id) };
  };

  r.get("/venue/orders", async (c) => {
    const sc = await staffScope(c.get("user").id);
    if (!sc) return c.json({ ok: false, error: "not_staff" }, 403);
    const only = c.req.query("branch"); // иесінің сүзгісі
    const venueQ = c.req.query("venue");
    const venueId = venueQ && /^[0-9a-f-]{36}$/i.test(venueQ) ? venueQ : undefined;
    // Жоспардың уақыты жоспарланған сәтпен саналады: 12 күн бұрын жазылған, ертең келетін клиент те көрінеді. 7 күннен ескірген ашық тапсырыс — жоқ.
    const when = sql`coalesce(${orders.scheduledAt}, ${orders.createdAt})`;
    const rows = await db.select({ o: orders, off: offers, u: users, b: branches }).from(orders).innerJoin(packs, eq(orders.packId, packs.id)).innerJoin(offers, eq(packs.offerId, offers.id))
      .innerJoin(users, eq(orders.userId, users.id)).innerJoin(branches, eq(orders.branchId, branches.id))
      .where(and(sc.cond, venueId ? eq(branches.venueId, venueId) : undefined, only ? eq(branches.id, only) : undefined, inArray(orders.status, [...LIVE]), gt(when, new Date(Date.now() - 7 * 86400_000)))).orderBy(when, orders.createdAt);
    // Figma «Тапсырыстар» (14010:8161): мекеме тапсырыс кодын көреді — клиент айтқан кодпен салыстырады
    return c.json({ ok: true, orders: rows.map((x) => ({ id: x.o.id, no: x.o.no, type: x.o.type, status: x.o.status, scheduledAt: x.o.scheduledAt, courier: x.o.courier, title: x.off.title, customer: x.u.firstName, username: x.u.username, branch: x.b.address, branchId: x.b.id, createdAt: x.o.createdAt, code: x.o.code, slug: x.off.slug, doneAt: x.o.doneAt, choice: x.o.choice ?? null })) });
  });

  const Status = z.object({ status: z.enum(["accepted", "ready", "missed"]) }).strict();
  const FROM = { accepted: ["sent"], ready: ["sent", "accepted"], missed: ["sent", "accepted", "ready"] } as const;
  r.post("/venue/orders/:id/status", async (c) => {
    const b = Status.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const sc = await staffScope(c.get("user").id);
    const [row] = await db.select({ o: orders, b: branches }).from(orders).innerJoin(branches, eq(orders.branchId, branches.id)).where(eq(orders.id, c.req.param("id"))).limit(1);
    if (!row || !sc?.allows(row.b)) return c.json({ ok: false, error: "not_found" }, 404);
    // «Келмеді» клиенттің бірлігін жұмсайды: жоспар уақыты келмей не «қазір» тапсырысы дайын болар уақыттан (15 мин) бұрын,
    // сондай-ақ филиал жабық болған болса (Option A, #12) басылмайды
    if (b.data.status === "missed" && (LIVE as readonly string[]).includes(row.o.status)) {
      if (Date.now() < (row.o.scheduledAt?.getTime() ?? row.o.createdAt.getTime() + 15 * 60_000)) return c.json({ ok: false, error: "too_early" }, 409);
      const closed = (await isClosedPlan(db, row.o.id)) || (await isEverClosed(db, row.o.id)) || (await isOrderClosedNow(db, { id: row.o.id, type: row.o.type, scheduled_at: row.o.scheduledAt, pack_id: row.o.packId }));
      if (closed) return c.json({ ok: false, error: "branch_closed" }, 409);
    }
    // Күй тек алға жүреді. Шарт UPDATE ішінде: клиент дәл қазір бас тартса, кассирдің ескі беті тапсырысты қайта ашпайды (бірлік екі рет қайтпайды)
    const [up] = await db.update(orders).set({ status: b.data.status }).where(and(eq(orders.id, row.o.id), inArray(orders.status, FROM[b.data.status]))).returning({ id: orders.id });
    if (!up) {
      const [cur] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, row.o.id));
      if (cur?.status === b.data.status) return c.json({ ok: true }); // екі рет басылды
      return c.json({ ok: false, error: "order_" + cur?.status, status: cur?.status }, 409);
    }
    if (b.data.status === "missed") {
      await db.execute(sql`update app.receipts set public = jsonb_set(public, '{status}', '"Келмеді"'::jsonb), internal = jsonb_set(jsonb_set(internal, '{status,current}', '"missed"'), '{status,history}', coalesce(internal->'status'->'history', '[]'::jsonb) || jsonb_build_object('status','missed','at', now())) where internal->>'orderId' = ${row.o.id}`);
      await notify?.orderMissed(row.o.id);
    }
    if (b.data.status === "ready") await notify?.orderReady(row.o.id);
    return c.json({ ok: true });
  });

  // Кассир клиент айтқан 4 таңбалы кодты енгізеді → тапсырыс беріледі (done)
  const Verify = z.object({ code: z.string().regex(/^\d{4}$/), venueId: z.string().uuid().optional() }).strict();
  r.post("/venue/orders/verify", async (c) => {
    const b = Verify.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const staff = c.get("user");
    const sc = await staffScope(staff.id);
    if (!sc) return c.json({ ok: false, error: "not_staff" }, 403);
    const [row] = await db.select({ o: orders, off: offers, u: users }).from(orders).innerJoin(branches, eq(orders.branchId, branches.id)).innerJoin(packs, eq(orders.packId, packs.id))
      .innerJoin(offers, eq(packs.offerId, offers.id)).innerJoin(users, eq(orders.userId, users.id))
      .where(and(sc.cond, b.data.venueId ? eq(branches.venueId, b.data.venueId) : undefined, eq(orders.code, b.data.code), inArray(orders.status, [...LIVE]))).orderBy(sql`abs(extract(epoch from coalesce(${orders.scheduledAt}, ${orders.createdAt}) - now()))`).limit(1); // код мекеме ішінде қайталанбайды; бірнеше мекеменің кассиріне — уақыты жақыны
    if (!row) return c.json({ ok: false, error: "code_not_found" }, 404);
    // Клиент дәл осы сәтте бас тартса (бірлігі қайтып кетсе) — берілмейді
    const [up] = await db.update(orders).set({ status: "done", doneAt: new Date(), doneBy: staff.id }).where(and(eq(orders.id, row.o.id), inArray(orders.status, [...LIVE]))).returning({ id: orders.id });
    if (!up) return c.json({ ok: false, error: "code_not_found" }, 404);
    await db.execute(sql`update app.receipts set public = jsonb_set(public, '{status}', '"Берілді"'::jsonb), internal = jsonb_set(jsonb_set(internal, '{status,current}', '"done"'), '{status,history}', (internal->'status'->'history') || jsonb_build_object('status','done','at', now(), 'by', ${staff.id}::text)) where internal->>'orderId' = ${row.o.id}`);
    return c.json({ ok: true, order: { no: row.o.no, title: row.off.title, customer: row.u.firstName, type: row.o.type } });
  });

  // Кассирге соңғы қолданулар (30 мин) және 10 минут ішінде бас тарту — клиент қате мекеме/дана растаса
  const CANCEL_MS = 10 * 60_000;
  r.get("/venue/redemptions", async (c) => {
    const sc = await staffScope(c.get("user").id);
    if (!sc) return c.json({ ok: false, error: "not_staff" }, 403);
    const rows = await db.select({ rd: redemptions, off: offers, u: users, b: branches }).from(redemptions).innerJoin(branches, eq(redemptions.branchId, branches.id))
      .innerJoin(packs, eq(redemptions.packId, packs.id)).innerJoin(offers, eq(packs.offerId, offers.id)).innerJoin(users, eq(packs.userId, users.id))
      .where(and(sc.cond, gt(redemptions.createdAt, new Date(Date.now() - 30 * 60_000)))).orderBy(desc(redemptions.createdAt));
    return c.json({ ok: true, redemptions: rows.map((x) => ({ id: x.rd.id, units: x.rd.units, title: x.off.title, customer: x.u.firstName, username: x.u.username, branchId: x.b.id, at: x.rd.createdAt, cancelled: Boolean(x.rd.cancelledAt),
      canCancel: !x.rd.cancelledAt && Date.now() - x.rd.createdAt.getTime() < CANCEL_MS })) });
  });
  r.post("/venue/redemptions/:id/cancel", async (c) => {
    const staff = c.get("user");
    const sc = await staffScope(staff.id);
    try {
      const out = await db.transaction(async (tx) => {
        const res = await tx.execute(sql`select r.*, b.venue_id as "venueId", b.id as "bId" from app.redemptions r join app.branches b on b.id = r.branch_id where r.id = ${c.req.param("id")} for update of r`);
        const rd = res.rows[0] as { id: string; pack_id: string; units: number; created_at: Date; cancelled_at: Date | null; venueId: string; bId: string } | undefined;
        if (!rd || !sc?.allows({ id: rd.bId, venueId: rd.venueId })) throw new UseError("not_found", 404);
        if (rd.cancelled_at) throw new UseError("already_cancelled");
        if (Date.now() - new Date(rd.created_at).getTime() > CANCEL_MS) throw new UseError("too_late");
        await tx.update(redemptions).set({ cancelledAt: new Date(), cancelledBy: staff.id }).where(eq(redemptions.id, rd.id));
        await tx.execute(sql`update app.packs set units_left = units_left + ${rd.units}, status = case when status = 'used' then 'active' else status end where id = ${rd.pack_id}`);
        await tx.insert(packEvents).values({ packId: rd.pack_id, type: "use_cancelled", unitsDelta: rd.units, meta: { redemptionId: rd.id, by: staff.id } });
        await tx.execute(sql`update app.receipts set public = jsonb_set(public, '{status}', '"Бас тартылды"'::jsonb), internal = jsonb_set(jsonb_set(internal, '{status,current}', '"cancelled"'), '{status,history}', (internal->'status'->'history') || jsonb_build_object('status','cancelled','at', now(), 'by', ${staff.id}::text)) where internal->>'redemptionId' = ${rd.id}`);
        await pruneUnusedPackRating(tx, rd.pack_id);
        return { returned: rd.units, packId: rd.pack_id, redemptionId: rd.id };
      });
      await iikoCancel(db, cfg, "redemption", out.redemptionId); kickIiko(db, cfg, notify);
      await notify?.redemptionCancelled(out.packId, out.returned);
      void onPackChanged(out.packId);
      return c.json({ ok: true, returned: out.returned });
    } catch (e) { return fail(c, e); }
  });

  // Филиалдың касса QR-ы (басып шығаруға): тек осы мекеменің персоналына
  r.get("/venue/branches/:id/qr", async (c) => {
    const sc = await staffScope(c.get("user").id);
    const [br] = await db.select().from(branches).where(eq(branches.id, c.req.param("id"))).limit(1);
    if (!br || !sc?.allows(br)) return c.json({ ok: false, error: "not_found" }, 404);
    // Жапсырма (Патша, 2026-11-22): тұрақты қысқа сілтеме — мекеме режимі қосулы болса ғана басып шығаруға береміз
    const [v] = await db.select({ en: venues.stickerEnabled }).from(venues).where(eq(venues.id, br.venueId)).limit(1);
    return c.json({ ok: true, qr: branchQr(br.id), address: br.address, sticker: v?.en && br.stickerCode ? stickerUrl(cfg, br.stickerCode) : null });
  });

  return r;
}

type OrderRow = typeof orders.$inferSelect;
const orderDto = (o: OrderRow) => ({ id: o.id, no: o.no, type: o.type, packId: o.packId, branchId: o.branchId, scheduledAt: o.scheduledAt, code: o.code, courier: o.courier, status: o.status, choice: o.choice ?? null, createdAt: o.createdAt });

/** Сынақ режиміндегі ашық маршрут: кассирсіз сынау үшін динамикалық не банк QR-ын жасайды (нақты режимде өшірулі). */
export function devQrRoutes(cfg: Config, db: Db) {
  const r = new Hono();
  r.post("/qr", async (c) => {
    if (cfg.PAYMENTS_MODE !== "test") return c.json({ ok: false, error: "disabled" }, 404);
    const b = z.object({ branchId: z.string().uuid(), units: z.number().int().min(1).max(20).default(1), amount: z.number().int().min(100).max(1_000_000).optional() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [br] = await db.select({ id: branches.id }).from(branches).where(eq(branches.id, b.data.branchId)).limit(1);
    if (!br) return c.json({ ok: false, error: "not_found" }, 404);
    if (b.data.amount) return c.json({ ok: true, payload: branchQr(br.id, b.data.amount), exp: null, ttl: null });
    return c.json({ ok: true, ...makeDynamicQr(signKey(cfg), br.id, b.data.units) });
  });
  return r;
}
