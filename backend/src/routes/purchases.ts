// B2 · Сатып алу, пакеттер, чектер.
// Ереже: баға тек серверде есептеледі (клиент жіберген бағаға сенбейміз); бір сатып алу кілті — бір төлем (идемпотенттік);
// бәрі бір транзакцияда: төлем → пакет → тарих → чек. Қазір төлем сынақ режимінде (ақша жүрмейді).
import { payReturnUrl } from "../core/applinks.js";
import { appUrl, DEFAULT_BASE, giftUrl } from "../core/links.js";
import { fiscalForReceipt, kickFiscal } from "../fiscal/index.js";
import { ipFrom } from "../core/rateLimit.js";
import { hmac, safeEqual, sigOk, signKey, verifyKeys } from "../core/secret.js";
import { bonusOf, holdBonus, releaseBonus } from "../services/bonus.js";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { receiptPdf, type PublicReceipt } from "../receipt/pdf.js";
import { Hono } from "hono";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../app.js";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import { normalizePhone } from "../auth/native.js";
import { branches, feedback, gifts, offerWaits, offers, packEvents, packs, paymentCards, payments, receipts, users, venues } from "../db/schema.js";
import { hostedProviders, kaspiProvider, paymentProvider, providerByName, type CardInfo, type PaymentProvider } from "../payments/index.js";
import { PaymentError } from "../payments/types.js";
import { leftValue } from "../services/value.js";
import { onPackChanged } from "../bot/packCard.js";
import { FEATURE_OFF, featureOn, getSettings } from "../core/settings.js";
import { CARRY_DAYS, rebuyClosed } from "../services/rebuy.js";
import { snapshotOffer, type OfferSnapshot } from "../services/packSnapshot.js";
import { offPeakPrice, type OffPeakT } from "../services/offpeak.js";
import { checkLimits, checkVenueCap } from "../services/limits.js";
import { applyEvent } from "./payments.js";

const pgCode = (e: unknown): string | undefined => ((e as { code?: string; cause?: { code?: string } } | null)?.code ?? (e as { cause?: { code?: string } } | null)?.cause?.code);

/** Карта: сақталған (id), жаңа картаның криптограммасы (сынақ провайдері) не банктің қорғалған беті (hosted — Halyk т.б.). save — картаны сақтау */
export const CardBody = z.object({ id: z.string().uuid().optional(), cryptogram: z.string().min(8).max(4000).optional(), save: z.boolean().optional(),
  hosted: z.boolean().optional(), provider: z.enum(["halyk"]).optional(),
  /** «Halyk арқылы төлеу»: QR → Homebank (hosted + provider halyk бірге) */
  qr: z.boolean().optional(),
  /** «Бөліп төлеу» тәсілі (Halyk беті рассрочка қойындысымен ашылады) */
  installment: z.boolean().optional() }).strict();
type CardIn = z.infer<typeof CardBody>;
export type ResolvedCard = { provider: PaymentProvider; card: { token?: string; cryptogram?: string; save?: boolean; hosted?: boolean; qr?: boolean; installment?: boolean; id?: string; label?: string } };
/** Төлем қай провайдер арқылы өтеді: сақталған карта — өз провайдері (сол банкте сақталған); банк беті — таңдалған hosted провайдер; әйтпесе — PAYMENTS_PROVIDER */
export async function resolveCard(db: Db, cfg: Config, userId: string, b: CardIn): Promise<ResolvedCard | { error: string; status: 400 | 404 | 409 }> {
  const r = await resolveCardRaw(db, cfg, userId, b);
  // Нақты режимде сынақ провайдері ақша алмай «төленді» дейді — жабық (қауіпсіздік тексерісі, 2026-11-19)
  if (!("error" in r) && cfg.PAYMENTS_MODE === "live" && r.provider.name === "test") return { error: "payment_method_unavailable", status: 400 };
  return r;
}
async function resolveCardRaw(db: Db, cfg: Config, userId: string, b: CardIn): Promise<ResolvedCard | { error: string; status: 400 | 404 | 409 }> {
  // Бөліп төлеу өшірулі болса (settings.features.installment) — бұл тәсіл сатып алуда да, ақылы ұзартуда да қабылданбайды
  if (b.installment && !(await featureOn(db, "installment"))) return { error: FEATURE_OFF.error, status: 409 };
  if (b.id) {
    const [pc] = await db.select().from(paymentCards).where(and(eq(paymentCards.id, b.id), eq(paymentCards.userId, userId), isNull(paymentCards.removedAt))).limit(1);
    if (!pc) return { error: "card_not_found", status: 404 };
    const provider = providerByName(cfg, pc.provider);
    if (!provider) return { error: "card_not_found", status: 404 };
    return { provider, card: { token: pc.token, id: pc.id, label: `${pc.brand} •• ${pc.last4}` } };
  }
  if (b.hosted) {
    const provider = hostedProviders(cfg).find((p) => !b.provider || p.name === b.provider);
    if (!provider) return { error: "provider_unavailable", status: 400 };
    if (b.qr) return provider.qr ? { provider, card: { hosted: true, qr: true, label: "Halyk · Homebank" } } : { error: "provider_unavailable", status: 400 };
    if (b.installment) return { provider, card: { hosted: true, installment: true, label: `Бөліп төлеу · ${provider.name === "halyk" ? "Halyk" : provider.name}` } };
    return { provider, card: { hosted: true, save: b.save ?? false, label: "Банк картасы" } };
  }
  if (b.cryptogram) return { provider: paymentProvider(cfg), card: { cryptogram: b.cryptogram, save: b.save ?? false } };
  return { error: "bad_request", status: 400 };
}

const Buy = z.object({
  offerSlug: z.string().min(1).max(64),
  units: z.number().int().positive().max(100).optional(),
  method: z.enum(["kaspi", "card", "test"]).default("test"),
  /** Төлем тәсілінің адамға көрінетін атауы: «Kaspi Pay», «Visa •• 4417» */
  methodLabel: z.string().max(40).optional(),
  idempotencyKey: z.string().min(8).max(64),
  /** B4 · қайта алу: осы пакеттің қалған бірлігі жаңасына көшеді (әлі белсенді не мерзімі өткеніне 3 күннен аспаса).
   *  Мерзімі өткеніне 3 күн болмаған пакеттерді сервер өзі де табады (finalizePurchase) — берілмесе де көшеді. */
  fromPackId: z.string().uuid().optional(),
  /** B4 · сыйлыққа алу: пакет алушы қабылдағанша «gifted» күйінде тұрады */
  gift: z.object({ message: z.string().max(120).optional(), anonymous: z.boolean().default(false), toUsername: z.string().regex(/^@?[A-Za-z0-9_]{4,32}$/).optional(),
    /** Нөмір бойынша сыйлау (Figma 20 G1-C): +7 7xx… — тек осы нөмірлі клиент қабылдайды */
    toPhone: z.string().max(24).optional(),
    /** Корпоративтік сыйлық (Патша, 2026-11-18): бір төлеммен 2–50 адамға — әрқайсысына жеке сыйлық сілтемесі */
    count: z.number().int().min(1).max(50).optional() }).optional(),
  /** Бос сағат жеңілдігі: пакет арзанырақ, бірақ келу уақыты тек мекеменің бос терезесінде (offpeak.ts) */
  offPeak: z.boolean().optional(),
  /** Карта: сақталған (id) не жаңа картаның провайдер криптограммасы (карта нөмірі ЕШҚАШАН жіберілмейді); save — картаны сақтау */
  card: CardBody.optional(),
  /** Medeo бонусын жұмсау (күйген бірліктен қайтқан ақша): бағадан шегеріледі, қалғаны картадан/Kaspi-ден */
  useBonus: z.boolean().optional(),
  /** Kaspi Pay: клиенттің Kaspi.kz нөмірі — шот тікелей Kaspi қосымшасына жіберіледі. Берілмесе — төлем сілтемесі (xPayment қосулы болса) */
  kaspiPhone: z.string().max(24).optional(),
  /** Клиент экранда көрген баға (жалпы, бонусқа дейін): баға өсіп кетсе 409 price_changed (#20) */
  expectedPrice: z.number().int().nonnegative().optional(),
}).strict();

export { CARRY_DAYS };
export const GIFT_DAYS = 7;
/** Корпоративтік сыйлық сілтемелері 30 күн жарамды (көп адамға тарату уақыт алады) */
export const BULK_GIFT_DAYS = 30;
const giftCode = () => randomUUID().replace(/-/g, "").slice(0, 10);

type Sizes = { units: number; price: number; oldPrice?: number }[] | null;
class PurchaseError extends Error { constructor(public code: string) { super(code); } }
const almaty = (d: Date) => d.toLocaleString("ru-RU", { timeZone: "Asia/Almaty", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** Medeo. атауынан кейін «MD-», бұрынғы «JZ-» чектері де оқылады (нөмір бірдей) */
const receiptNo = (n: number) => "MD-" + n;

export function packStatusNow(p: { status: string; unitsLeft: number; validUntil: Date }) {
  if (p.status !== "active") return p.status;
  if (p.unitsLeft < 1) return "used";
  return p.validUntil.getTime() < Date.now() ? "expired" : "active";
}

export function purchaseRoutes(cfg: Config, db: Db) {
  const r = new Hono<Env>();

  // Сатып алу екі кезеңмен: (1) төлем мен пакет «күтуде» жасалады, провайдерден төлем сұралады;
  // (2) төлем расталғанда (бірден, 3-D Secure-ден кейін не вебхукпен) finalizePurchase пакетті белсендіріп, чек жазады.
  r.post("/purchases", async (c) => {
    const parsed = Buy.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const user = c.get("user");
    const ip = ipFrom(c.req.header("x-forwarded-for")) ?? "";
    const client = { platform: c.req.header("x-tg-platform") ?? null, tgVersion: c.req.header("x-tg-version") ?? null, appVersion: c.req.header("x-app-version") ?? null, userAgent: c.req.header("user-agent") ?? null,
      ipHash: ip ? createHash("sha256").update(ip).digest("hex").slice(0, 16) : null, authDate: c.get("auth").authDate };
    const r = await startPurchase(db, cfg, user, parsed.data, client, { base: new URL(c.req.url).origin });
    if (r.type === "repeated") return c.json(...(await paymentReply(db, user.id, r.pay, true)));
    if (r.type === "error") return c.json({ ok: false, error: r.code, ...(r.extra ?? {}) }, r.status);
    if (r.type === "failed") return c.json({ ok: false, error: "payment_failed", reason: r.reason, paymentId: r.paymentId }, 402);
    if (r.type === "action") return c.json({ ok: true, status: "action_required", paymentId: r.paymentId, confirmUrl: r.confirmUrl, ...(r.qr ? { qr: r.qr } : {}) }, 202);
    return c.json({ ok: true, repeated: false, status: "paid", paymentId: r.paymentId, carried: r.out.carried, gift: r.out.gift, gifts: r.out.gifts, ...(await packAndReceipt(db, user.id, r.out.packId)) });
  });

  // «Қайта шыққанда хабарла»: ұсыныс аяқталса не айлық лимиті таусылса (notify.tick қайта ашылғанда хабарлайды)
  r.get("/waits", async (c) => {
    const rows = await db.select({ slug: offers.slug }).from(offerWaits).innerJoin(offers, eq(offerWaits.offerId, offers.id)).where(eq(offerWaits.userId, c.get("user").id));
    return c.json({ ok: true, slugs: rows.map((x) => x.slug) });
  });
  r.post("/offers/:slug/wait", async (c) => {
    const b = z.object({ on: z.boolean() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const [o] = await db.select({ id: offers.id }).from(offers).where(eq(offers.slug, c.req.param("slug"))).limit(1);
    if (!o) return c.json({ ok: false, error: "not_found" }, 404);
    const userId = c.get("user").id;
    if (b.data.on) await db.insert(offerWaits).values({ userId, offerId: o.id }).onConflictDoNothing();
    else await db.delete(offerWaits).where(and(eq(offerWaits.userId, userId), eq(offerWaits.offerId, o.id)));
    return c.json({ ok: true, on: b.data.on });
  });

  // Қысқа кері байланыс (Хормози: кету себебін сұра): мыс. автожаңартуды өшіргенде «Неге?»
  r.post("/feedback", async (c) => {
    const b = z.object({ kind: z.enum(["renew_off"]), reason: z.enum(["price", "inconvenient", "quality", "other"]), packId: z.string().uuid().optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const userId = c.get("user").id;
    const own = b.data.packId ? (await db.select({ id: packs.id }).from(packs).where(and(eq(packs.id, b.data.packId), eq(packs.userId, userId))).limit(1))[0] : undefined;
    await db.insert(feedback).values({ userId, kind: b.data.kind, reason: b.data.reason, packId: own?.id ?? null });
    return c.json({ ok: true });
  });

  r.get("/bonus", async (c) => !(await featureOn(db, "bonus")) ? c.json(FEATURE_OFF, 409) : c.json({ ok: true, ...(await bonusOf(db, c.get("user").id, c.req.query("offer") || undefined)) })); // ?offer=<slug> — осы ұсыныста жұмсалатын бөлігі (usable)

  r.get("/packs", async (c) => {
    const user = c.get("user");
    const rows = await db.select({ p: packs, o: offers, v: venues }).from(packs).innerJoin(offers, eq(packs.offerId, offers.id)).innerJoin(venues, eq(offers.venueId, venues.id))
      .where(and(eq(packs.userId, user.id), inArray(packs.status, ["active", "used", "expired", "refunding"]))).orderBy(desc(packs.createdAt));
    const ids = rows.map((x) => x.p.id);
    const rcs = ids.length ? await db.select({ id: receipts.id, no: receipts.no, packId: receipts.packId }).from(receipts).where(and(inArray(receipts.packId, ids), eq(receipts.kind, "purchase"))) : [];
    const ext = ids.length ? (await db.execute(sql`select pack_id, coalesce(sum((meta->>'days')::int), 0)::int as d from app.pack_events where type = 'extend' and meta->>'via' is null and pack_id in ${ids} group by pack_id`)).rows as { pack_id: string; d: number }[] : [];
    const carriedRows = ids.length ? (await db.execute(sql`select pack_id, coalesce(sum(units_delta), 0)::int as n from app.pack_events where type = 'carry_in' and pack_id in ${ids} group by pack_id`)).rows as { pack_id: string; n: number }[] : [];
    const cardIds = [...new Set(rows.map((x) => x.p.autoRenewCard).filter((x): x is string => Boolean(x)))];
    const cardRows = cardIds.length ? await db.select({ id: paymentCards.id, brand: paymentCards.brand, last4: paymentCards.last4 }).from(paymentCards).where(and(inArray(paymentCards.id, cardIds), eq(paymentCards.userId, user.id), isNull(paymentCards.removedAt))) : [];
    const s = await getSettings(db); const maxDays = s.extendMaxDays;
    const burns = ids.length ? (await db.execute(sql`select pack_id, -sum(units_delta)::int as n from app.pack_events where type = 'burn' and pack_id in ${ids} group by pack_id`)).rows as { pack_id: string; n: number }[] : [];
    const closed = await rebuyClosed(db, s, rows.filter((x) => x.p.status === "active" && x.p.unitsLeft > 0).map((x) => ({ id: x.p.id, offerId: x.p.offerId, userId: user.id })));
    const rate = ids.length ? (await db.execute(sql`select p.id as pack_id, (select stars::int from app.ratings r where r.pack_id = p.id and r.user_id = ${user.id} limit 1) as stars,
        (select max(at) from (select created_at as at from app.redemptions where pack_id = p.id and cancelled_at is null union all select created_at from app.orders where pack_id = p.id and status = 'done') u) as used_at
      from app.packs p where p.id in ${ids}`)).rows as { pack_id: string; stars: number | null; used_at: Date | string | null }[] : [];
    return c.json({ ok: true, packs: rows.map(({ p, o, v }) => {
      const rt = rate.find((x) => x.pack_id === p.id);
      const carriedIn = Number(carriedRows.find((x) => x.pack_id === p.id)?.n ?? 0);
      const boughtUnits = Math.max(1, Number(p.unitsTotal) - carriedIn);
      const size = boughtUnits === o.units ? { units: boughtUnits, price: o.price } : ((o.sizes as Sizes) ?? []).find((x) => x.units === boughtUnits);
      const rules = (o.rules ?? {}) as { offPeak?: OffPeakT; planOnly?: boolean };
      const offPeak = p.offPeak ? rules.offPeak : undefined;
      const autoRenewPrice = size ? (p.offPeak && (!offPeak || !rules.planOnly) ? null : offPeak && rules.planOnly ? offPeakPrice(size.price, offPeak.pct) : size.price) : null;
      const autoRenewCard = p.autoRenewCard ? cardRows.find((cd) => cd.id === p.autoRenewCard) ?? null : null;
      return { ...packDto(p, o, v, rcs.find((x) => x.packId === p.id)), carriedIn, autoRenewCard, autoRenewPrice,
        extendLeft: Math.max(0, maxDays - Number(ext.find((x) => x.pack_id === p.id)?.d ?? 0)), rated: rt?.stars ?? null, usedAt: rt?.used_at ?? null,
        burned: Number(burns.find((x) => x.pack_id === p.id)?.n ?? 0), rebuyClosed: closed.has(p.id) };
    }) });
  });

  // Пакет беті (нативті қосымша, Figma 11 «Пайдалану тарихы»): пакеттің оқиғалары — сатып алу, қолдану, тапсырыс, жоспар, бас тарту, ұзарту.
  // Тек өз пакеті; ішкі мәліметтер (кассир, IP, сессия) берілмейді.
  r.get("/packs/:id/events", async (c) => {
    const id = c.req.param("id");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return c.json({ ok: false, error: "not_found" }, 404);
    const [p] = await db.select({ id: packs.id }).from(packs).where(and(eq(packs.id, id), eq(packs.userId, c.get("user").id))).limit(1);
    if (!p) return c.json({ ok: false, error: "not_found" }, 404);
    const ev = await db.select().from(packEvents).where(eq(packEvents.packId, id)).orderBy(desc(packEvents.createdAt)).limit(60);
    const refs = new Map<string, string>();
    const refOf = (x: Record<string, unknown>) => {
      const k = typeof x.redemptionId === "string" ? `r:${x.redemptionId}` : typeof x.orderId === "string" ? `o:${x.orderId}` : null;
      if (!k) return null;
      let v = refs.get(k);
      if (!v) { v = `${k[0]}${refs.size + 1}`; refs.set(k, v); }
      return v;
    };
    const pick = (m: unknown) => { const x = (m ?? {}) as Record<string, unknown>; return { price: typeof x.price === "number" ? x.price : null, days: typeof x.days === "number" ? x.days : null, orderNo: typeof x.orderNo === "number" ? x.orderNo : null, scheduledAt: typeof x.scheduledAt === "string" ? x.scheduledAt : null, via: typeof x.via === "string" ? x.via : null, ref: refOf(x) }; };
    return c.json({ ok: true, events: ev.map((e) => ({ id: e.id, type: e.type, units: e.unitsDelta, at: e.createdAt, ...pick(e.meta) })) });
  });

  r.get("/receipts/no/:no", async (c) => {
    const no = Number(c.req.param("no").replace(/^(JZ|MD)-/i, ""));
    if (!Number.isInteger(no)) return c.json({ ok: false, error: "not_found" }, 404);
    const [rc] = await db.select().from(receipts).where(and(eq(receipts.no, no), eq(receipts.userId, c.get("user").id))).limit(1);
    if (!rc) return c.json({ ok: false, error: "not_found" }, 404);
    return c.json({ ok: true, receipt: { ...publicReceipt(rc, cfg), fiscal: await fiscalForReceipt(db, rc), packInfo: await receiptPack(db, rc) } });
  });

  // Жүктеу сілтемесі: 1 сағат жарамды, қолтаңбалы (Telegram downloadFile тақырып жібере алмайды, сондықтан кіру — сілтемедегі қолтаңбамен)
  r.post("/receipts/:id/link", async (c) => {
    const id = c.req.param("id");
    const [rc] = await db.select({ id: receipts.id, no: receipts.no, userId: receipts.userId, venueId: receipts.venueId, branchId: receipts.branchId }).from(receipts).where(eq(receipts.id, id)).limit(1);
    const staff = rc && rc.userId !== c.get("user").id && rc.venueId
      ? (await db.execute(sql`select 1 from app.venue_staff where venue_id = ${rc.venueId} and user_id = ${c.get("user").id} and status = 'active' and (role = 'owner' or branch_id is null or ${rc.branchId}::uuid is null or branch_id = ${rc.branchId})`)).rows.length > 0 : false;
    if (!rc || (rc.userId !== c.get("user").id && !staff)) return c.json({ ok: false, error: "not_found" }, 404);
    const e = Math.floor(Date.now() / 1000) + 3600;
    const base = cfg.PUBLIC_URL ?? `https://${c.req.header("host")}`;
    return c.json({ ok: true, url: `${base}/files/receipts/${rc.id}.pdf?e=${e}&s=${signLink(cfg, rc.id, e)}`, fileName: `Medeo-chek-${receiptNo(rc.no)}.pdf` });
  });

  r.get("/receipts/:id", async (c) => {
    const id = c.req.param("id");
    if (!/^[0-9a-f-]{36}$/.test(id)) return c.json({ ok: false, error: "not_found" }, 404);
    const [rc] = await db.select().from(receipts).where(eq(receipts.id, id)).limit(1);
    // Клиенттің өзі немесе сол мекеменің (және сол филиалдың) белсенді қызметкері (#32.7)
    const staff = rc && rc.userId !== c.get("user").id && rc.venueId
      ? (await db.execute(sql`select 1 from app.venue_staff where venue_id = ${rc.venueId} and user_id = ${c.get("user").id} and status = 'active' and (role = 'owner' or branch_id is null or ${rc.branchId}::uuid is null or branch_id = ${rc.branchId})`)).rows.length > 0 : false;
    if (!rc || (rc.userId !== c.get("user").id && !staff)) return c.json({ ok: false, error: "not_found" }, 404);
    return c.json({ ok: true, receipt: { ...publicReceipt(rc, cfg), fiscal: await fiscalForReceipt(db, rc), packInfo: await receiptPack(db, rc) } });
  });

  return r;
}

type ReceiptRow = typeof receipts.$inferSelect;
export function publicReceipt(rc: ReceiptRow, cfg: Config) {
  const internalStatus = (rc.internal as { status?: { current?: string } } | null)?.status?.current ?? null;
  return { id: rc.id, no: receiptNo(rc.no), kind: rc.kind, total: rc.total, currency: rc.currency, createdAt: rc.createdAt, ...(rc.public as object),
    ...(internalStatus ? { internalStatus } : {}), verifyUrl: appUrl(cfg, `rc_${rc.no}`) };
}
/** Duet 2 · 17 чек: ұсыныс суреті және пакеттің жалпы бірлігі (қалдық жолағы «3 / 4 донер» үшін). Чектің өзінде жоқ — пакеттен оқылады. */
export async function receiptPack(db: Db, rc: ReceiptRow): Promise<{ photo: string | null; unitsTotal: number } | null> {
  if (!rc.packId) return null;
  const [x] = await db.select({ photo: sql<string | null>`${offers.photos}[1]`, unitsTotal: packs.unitsTotal }).from(packs).innerJoin(offers, eq(offers.id, packs.offerId)).where(eq(packs.id, rc.packId)).limit(1);
  return x ?? null;
}
export const signLink = (cfg: Config, id: string, e: number) => hmac(signKey(cfg), `receipt:${id}:${e}`);

/** Ашық маршрут: /files/receipts/:id.pdf?e=&s= — қолтаңба мен мерзім тексеріледі, PDF беріледі. */
export function receiptFileRoutes(cfg: Config, db: Db) {
  const r = new Hono();
  r.get("/receipts/:file", async (c) => {
    const id = c.req.param("file").replace(/\.pdf$/, "");
    const e = Number(c.req.query("e")); const s = c.req.query("s") ?? "";
    if (!/^[0-9a-f-]{36}$/.test(id) || !e || e < Date.now() / 1000) return c.text("Сілтеменің мерзімі өтті", 410);
    if (!sigOk(cfg, `receipt:${id}:${e}`, s)) return c.text("Сілтеме жарамсыз", 403);
    const [rc] = await db.select().from(receipts).where(eq(receipts.id, id)).limit(1);
    if (!rc) return c.text("Чек табылмады", 404);
    const pub = { ...publicReceipt(rc, cfg), fiscal: await fiscalForReceipt(db, rc) } as unknown as PublicReceipt;
    const pdf = await receiptPdf(pub);
    return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="Medeo-chek-${pub.no}.pdf"`, "Cache-Control": "private, max-age=600" } });
  });
  return r;
}

type BuyBody = z.infer<typeof Buy>;
type BuyUser = { id: string; telegramId: number | null; username: string | null; phone?: string | null };
export type StartResult =
  | { type: "repeated"; pay: typeof payments.$inferSelect }
  | { type: "error"; code: string; status: 400 | 404 | 409; extra?: Record<string, unknown> }
  | { type: "failed"; paymentId: string; reason?: string }
  | { type: "action"; paymentId: string; confirmUrl?: string | null; qr?: string }
  | { type: "paid"; paymentId: string; out: Exclude<Awaited<ReturnType<typeof finalizePurchase>>, { error: string }> };

/** Сатып алу екі кезеңмен: (1) төлем мен пакет(тер) «күтуде» жасалады, провайдерден төлем сұралады;
 *  (2) төлем расталғанда (бірден, 3-D Secure-ден кейін не вебхукпен) finalizePurchase пакетті белсендіріп, чек жазады.
 *  Қосымша мен автожаңарту (autoRenew.ts) осы бір жолды пайдаланады. background — автожаңарту: банк растауы (3-D Secure)
 *  сұралса, клиент жоқ — төлем тоқтатылады (ақша алынбайды), клиентке хабар барады. */
export async function startPurchase(db: Db, cfg: Config, user: BuyUser, body: BuyBody, client: Record<string, unknown>, opts: { background?: boolean; base?: string } = {}): Promise<StartResult> {
  // Қайталанған сұрау: бұрын сол кілтпен жасалған төлемнің күйі (екінші рет ақша алынбайды)
  const [prev] = await db.select().from(payments).where(and(eq(payments.userId, user.id), eq(payments.idempotencyKey, body.idempotencyKey))).limit(1);
  if (prev) return { type: "repeated", pay: prev };
  const err = (code: string, status: 400 | 404 | 409 = 409, extra?: Record<string, unknown>): StartResult => ({ type: "error", code, status, extra });
  const { features } = await getSettings(db);
  if ((body.gift && !features.gifts) || (body.useBonus && !features.bonus)) return err("feature_off");

  const [row] = await db.select({ o: offers, v: venues }).from(offers).innerJoin(venues, eq(offers.venueId, venues.id)).where(eq(offers.slug, body.offerSlug)).limit(1);
  if (!row || row.o.status !== "active" || row.v.status !== "active") return err("offer_unavailable");
  const { o } = row;
  // Сатылым соңы (мекеме қойған күн, Алматы бойынша сол күн қоса) — tick «аяқталды» деп белгілегенше де сатылмайды
  const saleUntil = (o.rules as { saleUntil?: string | null } | null)?.saleUntil;
  if (saleUntil && saleUntil < new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" })) return err("offer_unavailable");
  const units = body.units ?? o.units;
  const size = units === o.units ? { units, price: o.price } : ((o.sizes as Sizes) ?? []).find((x) => x.units === units);
  if (!size) return err("bad_size", 400);
  // Бос сағат: тек мекеме қосқан «Тек жоспар бойынша» ұсыныста. Терезе пакетке сатып алған сәттегідей жазылады.
  const rules = (o.rules ?? {}) as { offPeak?: OffPeakT; planOnly?: boolean; installment?: number[] | null };
  let price = size.price; let offPeak: OffPeakT | null = null;
  if (body.offPeak) {
    if (!rules.offPeak || !rules.planOnly) return err("no_off_peak");
    offPeak = rules.offPeak; price = offPeakPrice(size.price, offPeak.pct);
  }
  // Ақша алынбай тұрып тексерілетін қателер (төленген соң пакет берілмей қалмауы үшін)
  const count = body.gift?.count ?? 1;
  if (body.gift && body.fromPackId) return err("bad_request", 400);
  if (count > 1 && (body.gift?.toUsername || body.gift?.toPhone)) return err("bad_request", 400);
  if (body.gift?.toUsername && body.gift?.toPhone) return err("bad_request", 400);
  const toPhone = body.gift?.toPhone ? normalizePhone(body.gift.toPhone) : null;
  if (body.gift?.toPhone && !toPhone) return err("bad_phone");
  if (toPhone) {
    const selfPhone = user.phone === toPhone || (await db.execute(sql`select 1 from app.user_identities where user_id = ${user.id} and provider = 'phone' and subject = ${toPhone} limit 1`)).rows.length > 0;
    if (selfPhone) return err("gift_to_self");
  }
  const toUsername = body.gift?.toUsername?.replace(/^@/, "").toLowerCase() ?? null;
  if (toUsername && user.username && toUsername === user.username.toLowerCase()) return err("gift_to_self");
  if (body.fromPackId) {
    const [old] = await db.select().from(packs).where(and(eq(packs.id, body.fromPackId), eq(packs.userId, user.id))).limit(1);
    if (!old || old.offerId !== o.id) return err("bad_from_pack");
    // Белсенді тапсырысы бар пакетті көшірмейміз — әйтпесе жоспардан бас тартқанда ескі пакет тіріледі (#22b)
    const [liveOrd] = (await db.execute(sql`select 1 from app.orders where pack_id = ${old.id} and status in ('sent','accepted','ready') limit 1`)).rows;
    if (liveOrd) return err("active_orders");
    // Бос сағат сәйкестігі (#22c): off-peak → off-peak (ұсыныс әлі қолдаса авто-қосылады), кәдімгі ↔ off-peak араластырмаймыз
    if (old.offPeak) {
      if (rules.offPeak && rules.planOnly && !offPeak) { offPeak = rules.offPeak; price = offPeakPrice(size.price, offPeak.pct); }
      else if (!offPeak) return err("off_peak_mismatch");
    } else if (body.offPeak) {
      return err("off_peak_mismatch");
    }
  }
  // Карта: сақталған карта (id) не жаңа картаның криптограммасы. Карта нөмірі серверге келмейді.
  let provider = paymentProvider(cfg);
  let card: ResolvedCard["card"] | null = null;
  if (body.method === "card" && body.card && (body.card.id || body.card.cryptogram || body.card.hosted)) {
    const rc = await resolveCard(db, cfg, user.id, body.card);
    if ("error" in rc) return err(rc.error, rc.status);
    if (rc.card.installment && (cfg.HALYK_INSTALLMENT !== "on" || !rules.installment?.length)) return err("installment_unavailable", 409);
    provider = rc.provider; card = rc.card;
  }
  // Kaspi Pay нақты Kaspi арқылы (xPayment кілті бапталған болса): шот не сілтеме. Кілті жоқ болса — бұрынғы сынақ жолы
  let payerPhone: string | undefined;
  const kaspi = body.method === "kaspi" && !card ? kaspiProvider(cfg) : null;
  if (kaspi) {
    if (body.kaspiPhone) { payerPhone = normalizePhone(body.kaspiPhone) ?? undefined; if (!payerPhone) return err("bad_phone", 400); }
    provider = kaspi; card = { label: "Kaspi Pay" };
  }
  if (opts.background && !card?.token) return err("card_required");
  // Нақты режим: ақша тек банк арқылы (Kaspi/сынақ «төленді» жолы жабық). Толық бонуспен төлеу — рұқсат (тексеріс транзакцияда)
  if (cfg.PAYMENTS_MODE === "live" && !card && !body.useBonus) return err("payment_method_unavailable", 400);
  const methodLabel = card?.label ?? body.methodLabel ?? { kaspi: "Kaspi Pay", card: "Банк картасы", test: "Сынақ төлемі" }[body.method];
  const total = price * count;
  // Клиент көрген бағадан қымбаттап кетсе — үнсіз шешпейміз (#20). Арзандаса / offPeak жеңілдігі түссе бұғаттамаймыз.
  if (body.expectedPrice !== undefined && total > body.expectedPrice) return err("price_changed", 409, { price: total, unitPrice: price });
  const meta = { body, units, price, count, offPeak, methodLabel, card: card?.id ? { id: card.id, label: card.label } : null, client, ...(opts.background ? { kind: "purchase", auto: true } : {}) };

  // Қолмен сатып алғанда бұрынғы аяқталмаған сатып алу төлемдерін тексеріп жабамыз — Halyk+Kaspi қос төлеміне жол бермейміз (#18, 47-құжат №1)
  if (!opts.background) {
    const priors = await db.select().from(payments).where(and(eq(payments.userId, user.id), inArray(payments.status, ["created", "pending"]), sql`coalesce(${payments.meta}->>'kind', 'purchase') = 'purchase'`)).limit(10);
    for (const oldPay of priors) {
      if (oldPay.idempotencyKey === body.idempotencyKey) continue;
      const oldP = providerByName(cfg, oldPay.provider);
      if (oldPay.externalId && oldP?.check) {
        try {
          const ev = await oldP.check(oldPay.externalId);
          if (ev && ev.status === "paid") {
            await applyEvent(db, cfg, oldP, oldPay, ev);
            const oldSlug = (oldPay.meta as { body?: { offerSlug?: string } } | null)?.body?.offerSlug;
            if (oldSlug === o.slug) {
              const [fresh] = await db.select().from(payments).where(eq(payments.id, oldPay.id)).limit(1);
              if (fresh?.status === "paid") return { type: "repeated", pay: fresh };
              return err("payment_in_progress", 409);
            }
            continue;
          }
        } catch { return err("payment_in_progress", 409); }
      }
      const [sup] = await db.update(payments).set({ status: "failed", failure: "superseded" })
        .where(and(eq(payments.id, oldPay.id), inArray(payments.status, ["created", "pending"]))).returning({ id: payments.id });
      if (sup) await releaseBonus(db, oldPay.id);
    }
  }

  // Транзакция ішіндегі бас тарту (нақты режимде банксіз төлем) — бәрі кері қайтады (бонус ұсталмайды)
  const created = await db.transaction(async (tx) => {
    // Қатар келген бірдей idempotencyKey сұраныстары кезекке тұрады (#21)
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${user.id}), hashtext(${body.idempotencyKey}))`);
    const [prevTx] = await tx.select().from(payments).where(and(eq(payments.userId, user.id), eq(payments.idempotencyKey, body.idempotencyKey))).limit(1);
    if (prevTx) return { repeated: prevTx } as const;
    // Сату лимиті (айлық және бір адамға): ұсыныс жолы құлыпталады — соңғы орынды екі адам бір мезетте ала алмайды
    await tx.execute(sql`select id from app.offers where id = ${o.id} for update`);
    const lim = await checkLimits(tx, o, user.id, count);
    if (lim) return { limit: lim } as const;
    // Бір мекемедегі міндеттеме шегі (мекеме жолы құлыпталады — екі сатылым бірге шектен асып кетпеуі үшін)
    await tx.execute(sql`select id from app.venues where id = ${row.v.id} for update`);
    const cap = await checkVenueCap(tx, row.v, price * count, await getSettings(db));
    if (cap) return { limit: cap } as const;
    // Бонус бірден ұсталады (екі рет жұмсалмауы үшін); төлем өтпесе releaseBonus қайтарады
    const bonus = body.useBonus ? await holdBonus(tx, user.id, total, o.venueId) : { used: 0, from: [] };
    const cash = total - bonus.used;
    const viaProvider = Boolean(card) && cash > 0;
    if (cfg.PAYMENTS_MODE === "live" && !viaProvider && cash > 0) throw new PurchaseError("payment_method_unavailable");
    const [pay] = await tx.insert(payments).values({ userId: user.id, provider: viaProvider ? provider.name : cash === 0 && bonus.used ? "bonus" : cfg.PAYMENTS_MODE, method: cash === 0 && bonus.used ? "bonus" : body.method, amount: cash, status: "created",
      idempotencyKey: body.idempotencyKey, externalId: viaProvider ? null : (cash === 0 ? "bonus_" : "test_") + randomUUID(), meta: { ...meta, ...(bonus.used ? { bonus } : {}), ...(cash === 0 && bonus.used ? { methodLabel: "Medeo бонусы" } : {}) }, cardId: viaProvider ? card?.id ?? null : null }).returning();
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const [pack] = await tx.insert(packs).values({ userId: user.id, offerId: o.id, unitsTotal: units, unitsLeft: units, pricePaid: price, offPeak,
        offerSnapshot: snapshotOffer(o),
        validUntil: new Date(Date.now() + o.validDays * 86400_000), status: "pending_payment", source: "purchase",
        bonusScope: features.bonus ? "venue" : "none" }).returning();
      ids.push(pack.id);
    }
    await tx.update(payments).set({ packId: ids[0], ...(count > 1 ? { meta: sql`${payments.meta} || ${JSON.stringify({ packIds: ids })}::jsonb` } : {}) }).where(eq(payments.id, pay.id));
    return { ...pay, packId: ids[0], viaProvider };
  }).catch(async (e) => {
    if (e instanceof PurchaseError && e.code === "payment_method_unavailable") return { refused: e.code } as const;
    if (pgCode(e) === "23505") {
      const [again] = await db.select().from(payments).where(and(eq(payments.userId, user.id), eq(payments.idempotencyKey, body.idempotencyKey))).limit(1);
      if (again) return { repeated: again } as const;
    }
    throw e;
  });
  if ("repeated" in created && created.repeated) return { type: "repeated", pay: created.repeated };
  if ("refused" in created) return err(created.refused, 400);

  if ("limit" in created && created.limit) return err(created.limit.code, 409, created.limit.extra);
  // Сынақ режимі (Kaspi, сынақ, картасыз) не толық бонуспен: бірден «төленді»
  if (!created.viaProvider) {
    const out = await finalizePurchase(db, cfg, created.id);
    if ("error" in out) return err(out.error);
    kickFiscal(db, cfg);
    return { type: "paid", paymentId: created.id, out };
  }
  let res: Awaited<ReturnType<typeof provider.charge>>;
  try {
    res = await provider.charge({ paymentId: created.id, orderNo: created.no, amount: created.amount, description: `Medeo · ${o.title}${count > 1 ? ` × ${count}` : ""}`.slice(0, 60), user: { id: user.id, telegramId: user.telegramId }, ...(payerPhone ? { payerPhone } : {}),
      card: { token: card!.token, cryptogram: card!.cryptogram, save: card!.save, hosted: card!.hosted, qr: card!.qr },
      ...(features.installment && cfg.HALYK_INSTALLMENT === "on" && card!.hosted && !card!.qr && rules.installment?.length ? { installment: rules.installment, preferInstallment: Boolean(card!.installment) } : {}), returnUrl: payReturnUrl(cfg, created.id, opts.base ?? DEFAULT_BASE) });
  } catch (e) { res = { status: "failed", reason: e instanceof PaymentError && e.code === "bad_card" ? "declined" : "provider_error" }; }
  if (res.status === "action_required" && opts.background && !res.pending) res = { status: "failed", externalId: res.externalId, reason: "3ds_required" };
  if (res.status === "failed") {
    const [upd] = await db.update(payments).set({ status: "failed", failure: res.reason, externalId: sql`coalesce(${payments.externalId}, ${res.externalId ?? null})` })
      .where(and(eq(payments.id, created.id), inArray(payments.status, ["created", "pending"]))).returning({ id: payments.id });
    if (upd) {
      await releaseBonus(db, created.id);
      return { type: "failed", paymentId: created.id, reason: res.reason };
    }
    const [fresh] = await db.select().from(payments).where(eq(payments.id, created.id));
    return { type: "repeated", pay: fresh };
  }
  const [upd] = await db.update(payments).set({ externalId: res.externalId, status: res.status === "paid" ? "created" : "pending" })
    .where(and(eq(payments.id, created.id), inArray(payments.status, ["created", "pending"]))).returning({ id: payments.id });
  if (!upd) {
    if (res.externalId) {
      await db.update(payments).set({ externalId: res.externalId })
        .where(and(eq(payments.id, created.id), isNull(payments.externalId)));
    }
    const [fresh] = await db.select().from(payments).where(eq(payments.id, created.id));
    return { type: "repeated", pay: fresh };
  }
  if (res.status === "action_required") {
    await db.execute(sql`update app.payments set meta = meta || ${JSON.stringify({ confirmUrl: res.confirmUrl, ...(res.qr ? { qr: res.qr } : {}) })}::jsonb where id = ${created.id}`);
    return { type: "action", paymentId: created.id, confirmUrl: res.confirmUrl, qr: res.qr };
  }
  if (res.card) await saveCard(db, provider.name, user.id, res.card);
  const out = await finalizePurchase(db, cfg, created.id);
  if ("error" in out) return err(out.error);
  kickFiscal(db, cfg);
  return { type: "paid", paymentId: created.id, out };
}

type PackRow = typeof packs.$inferSelect;
type OfferRow = typeof offers.$inferSelect;
type VenueRow = typeof venues.$inferSelect;
function packDto(p: PackRow, o: OfferRow, v: VenueRow, rc?: { id: string; no: number }) {
  const d = (o.details ?? {}) as { packName?: string | null; packNameRu?: string | null; packNameEn?: string | null; choices?: unknown; portion?: unknown };
  const r = (o.rules ?? {}) as { planOnly?: boolean; preorder?: boolean; extend?: boolean };
  const snap = (p.offerSnapshot ?? null) as Partial<OfferSnapshot> | null;
  const choices = snap !== null ? (Array.isArray(snap.choices) ? snap.choices : []) : d.choices;
  const portion = snap?.portion !== undefined ? snap.portion : d.portion;
  return { id: p.id, offerSlug: o.slug, unitsTotal: p.unitsTotal, unitsLeft: p.unitsLeft, pricePaid: p.pricePaid, valueTotal: Number(p.valueTotal ?? p.pricePaid), validUntil: p.validUntil, status: packStatusNow(p), source: p.source, freeExtendUsed: p.freeExtendUsed, createdAt: p.createdAt, autoRenew: p.autoRenew, offPeak: p.offPeak ?? null,
    /** Мерзімі өткен бірлікпен не болады: none — күйеді, venue | any — құны бонусқа жазылады (сатылғандағы шарт) */
    bonusScope: p.bonusScope,
    receipt: rc ? { id: rc.id, no: receiptNo(rc.no) } : null,
    /** Мекеме/ұсыныс паузада не жабылған болса да, ереже өзгерсе де бұрын сатылған пакет өз snapshot шартымен жұмыс істейді (#32.2, 47-құжат №13) */
    offer: {
      title: o.title, titleRu: o.titleRu ?? null, titleEn: o.titleEn ?? null,
      packName: d.packName ?? null, packNameRu: d.packNameRu ?? null, packNameEn: d.packNameEn ?? null,
      ...(Array.isArray(choices) ? { choices } : {}),
      ...(portion ? { portion } : {}),
      kind: o.kind, unitName: snap?.unitName ?? o.unitName, photo: o.photos?.[0] ?? null, price: o.price, regularUnitPrice: snap?.regularUnitPrice ?? o.regularUnitPrice,
      status: o.status, planOnly: snap?.planOnly !== undefined ? Boolean(snap.planOnly) : Boolean(r.planOnly),
      preorder: snap?.preorder !== undefined ? Boolean(snap.preorder) : r.preorder !== false,
      extend: snap?.extend !== undefined ? Boolean(snap.extend) : r.extend !== false,
      ...(snap?.branches?.length ? { branches: snap.branches } : {}),
      venueSlug: v.slug, venueName: v.name, venueCity: v.city, venueStatus: v.status, acceptsPreorder: v.acceptsPreorder,
    } };
}

async function packAndReceipt(db: Db, userId: string, packId: string, paymentId?: string, kind?: string) {
  const [row] = await db.select({ p: packs, o: offers, v: venues }).from(packs).innerJoin(offers, eq(packs.offerId, offers.id)).innerJoin(venues, eq(offers.venueId, venues.id)).where(and(eq(packs.id, packId), eq(packs.userId, userId))).limit(1);
  const [rc] = kind === "extend" && paymentId
    ? await db.select().from(receipts).where(and(eq(receipts.paymentId, paymentId), eq(receipts.kind, "extend"))).limit(1)
    : await db.select().from(receipts).where(and(eq(receipts.packId, packId), eq(receipts.kind, "purchase"))).limit(1);
  return {
    pack: row ? packDto(row.p, row.o, row.v, rc ? { id: rc.id, no: rc.no } : undefined) : null,
    receipt: rc ? { id: rc.id, no: receiptNo(rc.no), kind: rc.kind, total: rc.total, currency: rc.currency, createdAt: rc.createdAt, ...(rc.public as object) } : null,
  };
}

/** Төлемнің күйі бойынша жауап (қайталанған сұрау мен GET /payments/:id үшін ортақ) */
export async function paymentReply(db: Db, userId: string, pay: typeof payments.$inferSelect, repeated = false): Promise<[object, 200 | 202 | 402]> {
  if (pay.status === "paid" && pay.packId) {
    const pm = (pay.meta as { packIds?: string[]; kind?: string; days?: number; price?: number } | null) ?? {};
    const ids = pm.packIds ?? [pay.packId];
    const gs = await db.select({ code: gifts.code, packId: gifts.packId, expiresAt: gifts.expiresAt }).from(gifts).where(inArray(gifts.packId, ids));
    const g = gs.find((x) => x.packId === pay.packId);
    const kind = pm.kind ?? "purchase";
    const giftList = ids.length > 1 ? gs.map((x) => ({ code: x.code, expiresAt: x.expiresAt })) : undefined;
    const extend = kind === "extend" ? { days: Number(pm.days ?? 0), price: Number(pm.price ?? pay.amount) } : undefined;
    return [{ ok: true, repeated, status: "paid", paymentId: pay.id, kind, ...(extend ? { extend } : {}), gift: g ? { code: g.code } : null, ...(giftList ? { gifts: giftList } : {}), ...(await packAndReceipt(db, userId, pay.packId, pay.id, kind)) }, 200];
  }
  if (pay.status === "failed") return [{ ok: false, repeated, error: "payment_failed", reason: pay.failure, paymentId: pay.id }, 402];
  const m = pay.meta as { confirmUrl?: string; qr?: string } | null;
  return [{ ok: true, repeated, status: "action_required", paymentId: pay.id, amount: pay.amount, confirmUrl: m?.confirmUrl ?? null, ...(m?.qr ? { qr: m.qr } : {}) }, 202];
}

/** Сақталған карта: бір провайдер токені — бір жол (қайта сақталса — жаңартылады, өшірілгені қайта көрінеді) */
export async function saveCard(db: Db, provider: string, userId: string, card: CardInfo) {
  const [row] = await db.insert(paymentCards).values({ userId, provider, token: card.token, brand: card.brand, last4: card.last4, expMonth: card.expMonth, expYear: card.expYear, holder: card.holder ?? null })
    .onConflictDoUpdate({ target: [paymentCards.provider, paymentCards.token], set: { removedAt: null, expMonth: card.expMonth, expYear: card.expYear } }).returning();
  return row;
}

type GiftLink = { code: string; link: string; expiresAt: Date };
/** Төлем расталды → пакет(тер) белсенді, көшіру/сыйлық, тарих, чек. Идемпотентті: екінші рет шақырылса ештеңе өзгермейді.
 *  Корпоративтік сыйлықта бір төлем — N пакет (meta.packIds): әр пакетке жеке сыйлық коды мен жеке чек (әрқайсысын бөлек қайтаруға болады). */
export type AutoRenewDone = { userId: string; title: string; titleRu: string | null; titleEn: string | null; amount: number; packId: string };

export async function finalizePurchase(db: Db, cfg: Config, paymentId: string): Promise<{ packId: string; receiptId: string | null; gift: GiftLink | null; gifts: GiftLink[]; carried: number; autoRenewInfo?: AutoRenewDone | null } | { error: string }> {
  return db.transaction(async (tx) => {
    const lk = (await tx.execute(sql`select id, status, pack_id from app.payments where id = ${paymentId} for update`)).rows[0] as { id: string; status: string; pack_id: string } | undefined;
    if (!lk) throw new PurchaseError("not_found");
    if (lk.status === "paid") {
      const [rc] = await tx.select({ id: receipts.id }).from(receipts).where(and(eq(receipts.packId, lk.pack_id), eq(receipts.kind, "purchase"))).limit(1);
      return { packId: lk.pack_id, receiptId: rc?.id ?? null, gift: null, gifts: [], carried: 0, autoRenewInfo: null };
    }
    if (lk.status === "failed" || lk.status === "refunded") throw new PurchaseError("payment_" + lk.status);
    const [pay] = await tx.select().from(payments).where(eq(payments.id, paymentId));
    const m = pay.meta as { body: z.infer<typeof Buy>; units: number; price: number; count?: number; packIds?: string[]; offPeak?: OffPeakT | null; methodLabel: string; card: { id: string; label: string } | null; client: Record<string, unknown>; bonus?: { used: number }; auto?: boolean; renewOf?: string };
    const body = m.body; const units = m.units; const size = { units, price: m.price }; const methodLabel = m.methodLabel;
    const ids = m.packIds?.length ? m.packIds : [pay.packId!];
    const bulk = ids.length > 1;
    const [pk0] = await tx.select().from(packs).where(eq(packs.id, ids[0]));
    const [{ o, v }] = await tx.select({ o: offers, v: venues }).from(offers).innerJoin(venues, eq(offers.venueId, venues.id)).where(eq(offers.id, pk0.offerId));
    const [user] = await tx.select().from(users).where(eq(users.id, pay.userId));
    if (!user || user.deletedAt) throw new PurchaseError("account_deleted");
    // Пакет бүкіл мекемеге (не ұсыныс ережесіндегі филиалдарға) жарайды — қай филиалда жұмсалатыны сатып алғанда белгісіз.
    // Түбіртекке филиал тек мекемеде жалғыз филиал болса жазылады (бұрын кездейсоқ «біріншісі» жазылатын)
    const act = await tx.select().from(branches).where(and(eq(branches.venueId, v.id), eq(branches.active, true))).limit(2);
    const branch = act.length === 1 ? act[0] : undefined;
    const now = pay.createdAt;
    const validUntil = new Date(Date.now() + o.validDays * 86400_000);
    const regularTotal = o.regularUnitPrice * units;
    const saving = Math.max(0, regularTotal - size.price);
    const feePct = v.feePct ?? v.autoFeePct ?? cfg.MEDEO_FEE_PCT;
    const fee = Math.round((size.price * feePct) / 100);
    const paidAt = new Date();
    await tx.update(payments).set({ status: "paid", paidAt }).where(eq(payments.id, pay.id));
    const gifts_: GiftLink[] = []; let firstReceipt: string | null = null; let carried = 0; let autoRenewInfo: AutoRenewDone | null = null;
    for (const [i, packId] of ids.entries()) {
      await tx.update(packs).set({ validUntil }).where(eq(packs.id, packId));
      const pack = { id: packId, validUntil };
      // B4 · көшіру (тек жалғыз пакетте): белсенді тапсырысы бар пакетке тимейміз (#22b), off-peak пен кәдімгіні араластырмаймыз (#22c)
      if (!bulk && !body.gift) {
        const res = await tx.execute(sql`select * from app.packs where user_id = ${user.id} and offer_id = ${o.id} and id <> ${pack.id}
            and not exists (select 1 from app.orders ord where ord.pack_id = app.packs.id and ord.status in ('sent','accepted','ready'))
            and (off_peak is not null) = ${Boolean(m.offPeak)}::boolean
            and (id = ${body.fromPackId ?? null}::uuid or (${!body.gift}::boolean and status in ('active', 'expired') and units_left > 0
              and valid_until < now() and valid_until >= ${pay.createdAt}::timestamptz - make_interval(days => ${CARRY_DAYS})))
          order by valid_until, id for update`);
        const olds = res.rows as { id: string; units_left: number; units_total: number; value_total: number; valid_until: Date; status: string }[];
        let carriedSum = 0;
        for (const old of olds) {
          const expiredFor = pay.createdAt.getTime() - new Date(old.valid_until).getTime();
          const n = ["active", "expired"].includes(old.status) && expiredFor <= CARRY_DAYS * 86400_000 ? Number(old.units_left) : 0;
          // Көшірілген бірліктер ескі пакетте төленген бағасымен келеді (Патша, 2026-11-18): мекеме оларды да толық бағасымен алады.
          // Мысал: латте 900 ₸, 3 кесе қалды → жаңа пакет 10 800 + 2 700 = 13 500 ₸ / 15 кесе = 900 ₸ (бұрын 720 ₸ болып, мекеме 2 700 ₸ жоғалтатын).
          if (!n) { // көшетіні жоқ: бірлігі қалса (3 күн өткен) — пакетке тимейміз, күту кезеңі біткенде creditBreakage өзі шешеді
            if (["active", "expired", "used"].includes(old.status)) await tx.update(packs).set({ ...(old.status === "active" && old.units_left < 1 ? { status: "used" as const } : {}), renewedTo: packId }).where(eq(packs.id, old.id));
            continue;
          }
          const carriedValue = leftValue(old.value_total, old.units_total, n);
          await tx.update(packs).set({ unitsLeft: 0, status: "used", renewedTo: packId }).where(eq(packs.id, old.id));
          await tx.insert(packEvents).values({ packId: old.id, type: "carry_out", unitsDelta: -n, meta: { toPackId: pack.id, value: carriedValue } });
          await tx.insert(packEvents).values({ packId: pack.id, type: "carry_in", unitsDelta: n, meta: { fromPackId: old.id, value: carriedValue } });
          carried += n; carriedSum += carriedValue;
        }
        if (carried) await tx.update(packs).set({ unitsTotal: units + carried, unitsLeft: units + carried, valueTotal: size.price + carriedSum }).where(eq(packs.id, pack.id));
      }
      await tx.update(packs).set({ status: body.gift ? "gifted" : "active", source: body.gift ? "gift" : body.fromPackId ? "rebuy" : "purchase" }).where(eq(packs.id, pack.id));
      // 47-құжат №11: pending автожаңарту вебхук/check арқылы аяқталғанда да renewed_to + auto_renew атомды көшіріледі
      const cl = (m.client ?? {}) as { auto?: boolean; renewOf?: string };
      const renewOf = cl.renewOf ?? m.renewOf;
      const isAuto = Boolean(cl.auto || m.auto);
      if (!bulk && !body.gift && isAuto && renewOf && /^[0-9a-f-]{36}$/i.test(renewOf)) {
        const oldRow = (await tx.execute(sql`select id, auto_renew, auto_renew_card, auto_renew_at,
          exists(select 1 from app.payment_cards pc where pc.id = auto_renew_card and pc.user_id = ${user.id} and pc.removed_at is null) as card_ok
          from app.packs where id = ${renewOf}::uuid and user_id = ${user.id} for update`)).rows[0] as { id: string; auto_renew: boolean; auto_renew_card: string | null; auto_renew_at: Date | null; card_ok: boolean } | undefined;
        if (oldRow) {
          await tx.execute(sql`update app.packs set renewed_to = ${pack.id} where id = ${oldRow.id}`);
          if (oldRow.auto_renew && oldRow.auto_renew_card && oldRow.card_ok) {
            await tx.execute(sql`update app.packs set auto_renew = true, auto_renew_card = ${oldRow.auto_renew_card}, auto_renew_at = ${oldRow.auto_renew_at} where id = ${pack.id}`);
          }
        }
        autoRenewInfo = { userId: user.id, title: o.title, titleRu: o.titleRu, titleEn: o.titleEn, amount: size.price, packId: pack.id };
      }
      await tx.insert(packEvents).values({ packId: pack.id, type: body.gift ? "gift_bought" : "purchase", unitsDelta: units, meta: { paymentId: pay.id, price: size.price, method: body.method, ...(bulk ? { bulk: i + 1, of: ids.length } : {}), ...(m.offPeak ? { offPeak: m.offPeak } : {}) } });
      if (body.gift) {
        // Корпоративтік сыйлыққа 30 күн (көп адамға тарату уақыт алады), жеке сыйлыққа — 7 күн
        const code = giftCode(); const expiresAt = new Date(Date.now() + (bulk ? BULK_GIFT_DAYS : GIFT_DAYS) * 86400_000);
        const toUsername = body.gift.toUsername?.replace(/^@/, "").toLowerCase() ?? null;
        const toPhone = body.gift.toPhone ? normalizePhone(body.gift.toPhone) : null;
        await tx.insert(gifts).values({ packId: pack.id, fromUserId: user.id, toUsername, toPhone, code, message: body.gift.message ?? null, anonymous: body.gift.anonymous, status: "sent", expiresAt });
        gifts_.push({ code, link: giftUrl(cfg, code), expiresAt });
      }
      const share = bulk ? Math.round(pay.amount / ids.length) : pay.amount; // бұл пакетке картадан келген үлес
      const pub = {
        title: body.gift ? "Сыйлық сатып алынды" : body.fromPackId ? "Пакет қайта алынды" : "Пакет сатып алынды", status: "Төленді",
        dateLocal: almaty(paidAt), timezone: "Asia/Almaty",
        seller: { name: v.name, kind: v.kind, address: branch?.address ?? null, city: v.city, bin: null as string | null },
        agent: { name: "Medeo", note: "Пакетті Medeo сервисі арқылы сатып алдыңыз" },
        item: { title: o.title, units, carried, unitName: o.unitName, pricePerUnit: Math.round(size.price / units), regularPricePerUnit: o.regularUnitPrice, regularTotal, saving, discountPct: regularTotal ? Math.round((saving / regularTotal) * 100) : 0, ...(m.offPeak ? { offPeak: m.offPeak } : {}) },
        total: size.price, currency: "KZT",
        payment: { method: pay.method, label: methodLabel, ref: pay.externalId, mode: cfg.PAYMENTS_MODE, bonus: Math.max(0, size.price - share), charged: share, ...(bulk ? { order: { count: ids.length, total: size.price * ids.length } } : {}) },
        pack: { id: pack.id, validFrom: almaty(now), validUntil: almaty(validUntil), validDays: o.validDays, howToUse: m.offPeak ? "Тек мекеменің бос уақытында: келу уақытын алдын ала таңдаңыз" : "Мекемеде «Medeo бойынша» деп айтып, кассадағы QR-ды сканерлеңіз немесе алдын ала тапсырыс беріңіз" },
        support: { bot: "@" + cfg.MINIAPP_BOT_USERNAME },
      };
      const internal = {
        version: 1,
        user: { id: user.id, telegramId: user.telegramId, lang: user.lang, city: user.city },
        // Патша (2026-11-17): клиент туралы толық дерек — аты-жөні, username, телефон (Telegram-да бөліссе)
        customer: { firstName: user.firstName, lastName: user.lastName, fullName: [user.firstName, user.lastName].filter(Boolean).join(" "), username: user.username ? "@" + user.username : null, phone: user.phone ?? null },
        item: { title: o.title, units, unitName: o.unitName },
        // Алу тәсілі, слот, бір реттік код — пакетті қолданғанда (B3: scan | order | plan) толтырылады; сатып алуда жоқ
        fulfillment: { type: null, slot: null, code: null },
        status: { current: "paid", history: [{ status: "created", at: now }, { status: "paid", at: paidAt }] },
        // Клиенттің бағасы (жұлдыз) — бағалағанда осы чекке жазылады (B4)
        rating: null,
        client: m.client,
        offer: { id: o.id, slug: o.slug, venueId: v.id, branchId: branch?.id ?? null, catalogPrice: o.price, sizesOffered: o.sizes ?? null, chosenUnits: units, priceSource: "server", offPeak: m.offPeak ?? null },
        money: { total: size.price, regularTotal, saving, medeoFeePct: feePct, medeoFee: fee, venuePayout: size.price - fee, currency: "KZT" },
        payment: { id: pay.id, provider: pay.provider, externalId: pay.externalId, idempotencyKey: body.idempotencyKey, createdAt: pay.createdAt, paidAt, card: m.card ?? null, ...(bulk ? { bulk: { index: i + 1, count: ids.length } } : {}) },
      };
      const [rc] = await tx.insert(receipts).values({ kind: "purchase", userId: user.id, packId: pack.id, paymentId: pay.id, venueId: v.id, branchId: branch?.id, total: size.price, public: pub, internal }).returning();
      if (i === 0) firstReceipt = rc.id;
    }
    return { packId: ids[0], receiptId: firstReceipt, gift: gifts_[0] ?? null, gifts: gifts_, carried, autoRenewInfo };
  }).then((out) => { if (!("error" in out)) void onPackChanged(out.packId); return out; }) // пакет картасы (сыйлық пакеті gifted — карта қабылданғанда)
    .catch((e) => { if (e instanceof PurchaseError) return { error: e.code }; throw e; });
}
