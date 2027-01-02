// Мекеме панелінің «iiko» бөлімі (тек мекеме иесі) және iiko-ның вебхугы (кірусіз, токенмен).
// Баптау ретімен: 1) кілт (iikoWeb → API Keys) → ұйымдар тізімі; 2) ұйым → кассалар тобы, төлем түрлері, мәзір;
// 3) филиал ↔ кассалар тобы, ұсыныс ↔ iiko тағамы, «Medeo» төлем түрі; 4) қосу (вебхук iiko-да өзі тіркеледі).
import { Hono, type Context } from "hono";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../app.js";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import { branches, iikoOrders, offers, venueIiko, venueStaff } from "../db/schema.js";
import type { Notifier } from "../notify/index.js";
import { safeEqual, signKey } from "../core/secret.js";
import { isUuid } from "../core/validate.js";
import { IikoRejected, IikoTemporary, iikoClient, paymentTypeProblem, sealKey } from "./client.js";
import { clientFor, iikoEnabled, iikoWebhook, kickIiko, newWebhookToken, resealVenueKey } from "./index.js";

const uuid = z.string().uuid();
const Settings = z.object({
  organizationId: uuid,
  paymentTypeId: uuid.nullable(),
  /** Ескі панельдер үшін қалдырылды: қосқанда түрі iiko-дағы таңдалған төлем түрінен алынады */
  paymentTypeKind: z.enum(["External", "Card"]).default("External"),
  enabled: z.boolean(),
  branches: z.array(z.object({ branchId: uuid, terminalGroupId: uuid.nullable() })).max(200).default([]),
  offers: z.array(z.object({ offerId: uuid, productId: uuid.nullable(), sizeId: uuid.nullable().optional() })).max(500).default([]),
}).strict();

export function iikoRoutes(cfg: Config, db: Db, opts: { fetch?: typeof fetch; notify?: Notifier } = {}) {
  const r = new Hono<Env>();
  const owner = async (c: Context<Env>, venueId: string) => {
    if (!isUuid(venueId)) return false;
    const [me] = await db.select({ role: venueStaff.role, status: venueStaff.status }).from(venueStaff).where(and(eq(venueStaff.userId, c.get("user").id), eq(venueStaff.venueId, venueId))).limit(1);
    return me?.status === "active" && me.role === "owner";
  };
  const fail = (c: Context<Env>, e: unknown) => {
    if (e instanceof IikoRejected) return c.json({ ok: false, error: e.status === 401 || e.status === 403 ? "iiko_bad_key" : "iiko_rejected", message: e.message }, 422);
    if (e instanceof IikoTemporary) return c.json({ ok: false, error: "iiko_unavailable" }, 503);
    throw e;
  };
  const conf = async (venueId: string) => (await db.select().from(venueIiko).where(eq(venueIiko.venueId, venueId)).limit(1))[0];
  const hookUrl = (venueId: string) => (cfg.PUBLIC_URL ? `${cfg.PUBLIC_URL.replace(/\/$/, "")}/iiko/webhook/${venueId}` : null);

  // Барлық маршрутқа: iiko қосылмаған (Medeo-ның appId/secret жоқ) — 404; тек иесі
  r.use("/venue/:venueId/iiko/*", async (c, next) => {
    if (!iikoEnabled(cfg)) return c.json({ ok: false, error: "iiko_not_configured" }, 404);
    if (!(await owner(c, c.req.param("venueId")!))) return c.json({ ok: false, error: "forbidden" }, 403);
    await next();
  });
  r.use("/venue/:venueId/iiko", async (c, next) => {
    if (!iikoEnabled(cfg)) return c.json({ ok: false, error: "iiko_not_configured" }, 404);
    if (!(await owner(c, c.req.param("venueId")!))) return c.json({ ok: false, error: "forbidden" }, 403);
    await next();
  });

  r.get("/venue/:venueId/iiko", async (c) => {
    const venueId = c.req.param("venueId");
    const vc = await conf(venueId);
    const brs = await db.select({ id: branches.id, address: branches.address, terminalGroupId: branches.iikoTerminalGroupId }).from(branches).where(eq(branches.venueId, venueId));
    const ofs = await db.select({ id: offers.id, title: offers.title, status: offers.status, productId: offers.iikoProductId, sizeId: offers.iikoSizeId }).from(offers).where(eq(offers.venueId, venueId));
    const queue = await db.select({ kind: iikoOrders.kind, status: iikoOrders.status, iikoStatus: iikoOrders.iikoStatus, lastError: iikoOrders.lastError, createdAt: iikoOrders.createdAt })
      .from(iikoOrders).where(eq(iikoOrders.venueId, venueId)).orderBy(desc(iikoOrders.createdAt)).limit(20);
    const keyOk = vc ? Boolean(clientFor(cfg, vc.apiKeyEnc)) : false;
    if (vc && keyOk) await resealVenueKey(db, cfg, venueId, vc.apiKeyEnc);
    return c.json({ ok: true, connected: Boolean(vc), keyOk, enabled: vc?.enabled ?? false, organizationId: vc?.organizationId ?? null,
      paymentTypeId: vc?.paymentTypeId ?? null, paymentTypeKind: vc?.paymentTypeKind ?? "External", branches: brs, offers: ofs, queue });
  });

  // 1) Кілт: iiko-да тексеріп, шифрлап сақтаймыз. Кілттің өзі қайта ешқашан көрсетілмейді.
  r.post("/venue/:venueId/iiko/key", async (c) => {
    const b = z.object({ apiKey: z.string().trim().min(16).max(200) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const venueId = c.req.param("venueId");
    try {
      const cl = iikoClient({ base: cfg.IIKO_BASE, appId: cfg.IIKO_APP_ID!, clientSecret: cfg.IIKO_CLIENT_SECRET!, apiKey: b.data.apiKey, fetch: opts.fetch });
      const orgs = (await cl.organizations()).organizations ?? [];
      const enc = sealKey(signKey(cfg), b.data.apiKey);
      await db.insert(venueIiko).values({ venueId, apiKeyEnc: enc, webhookToken: newWebhookToken(), organizationId: orgs.length === 1 ? orgs[0].id : null })
        .onConflictDoUpdate({ target: venueIiko.venueId, set: { apiKeyEnc: enc, updatedAt: new Date() } });
      return c.json({ ok: true, organizations: orgs.map((o) => ({ id: o.id, name: o.name })) });
    } catch (e) { return fail(c, e); }
  });

  // 2) Таңдау тізімдері: ұйымдар, кассалар тобы, төлем түрлері, мәзір (?menu= берілсе — тағамдар)
  r.get("/venue/:venueId/iiko/catalog", async (c) => {
    const venueId = c.req.param("venueId");
    const vc = await conf(venueId);
    const cl = vc ? clientFor(cfg, vc.apiKeyEnc, opts.fetch) : null;
    if (!cl) return c.json({ ok: false, error: "iiko_no_key" }, 409);
    try {
      const organizations = (await cl.organizations()).organizations ?? [];
      const org = c.req.query("org") || vc!.organizationId || organizations[0]?.id;
      if (!org) return c.json({ ok: true, organizations, terminalGroups: [], paymentTypes: [], menus: [], products: [] });
      const [tg, pt, mn] = await Promise.all([cl.terminalGroups(org), cl.paymentTypes(org), cl.menus()]);
      const menuId = c.req.query("menu");
      const products: { productId: string; name: string; group: string; sizes: { sizeId: string | null; price: number | null }[] }[] = [];
      if (menuId) {
        const m = await cl.menu(org, menuId);
        const seen = new Set<string>();
        for (const g of m.itemsGroups ?? []) for (const it of g.items ?? []) {
          if (!it.productId || it.isHidden || seen.has(it.productId)) continue;
          seen.add(it.productId); products.push({ productId: it.productId, name: it.name, group: g.name, sizes: (it.sizePrices ?? []).map((x) => ({ sizeId: x.sizeId, price: x.price })) });
        }
      }
      return c.json({ ok: true, organizationId: org, organizations: organizations.map((o) => ({ id: o.id, name: o.name })),
        terminalGroups: (tg.terminalGroups ?? []).flatMap((x) => x.items).map((t) => ({ id: t.id, name: t.name, address: t.address ?? null })),
        paymentTypes: (pt.paymentTypes ?? []).filter((p) => p.id && !p.isDeleted).map((p) => ({ id: p.id, name: p.name, kind: p.paymentTypeKind, problem: paymentTypeProblem(p) })),
        menus: mn.externalMenus ?? [], products });
    } catch (e) { return fail(c, e); }
  });

  // 3) Баптауды сақтау. Қосылса — iiko-да вебхукты тіркейміз (кассаның күйі Medeo-ға келуі үшін)
  r.post("/venue/:venueId/iiko/settings", async (c) => {
    const b = Settings.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const venueId = c.req.param("venueId"); const d = b.data;
    const vc = await conf(venueId);
    if (!vc) return c.json({ ok: false, error: "iiko_no_key" }, 409);
    if (d.enabled && !d.paymentTypeId) return c.json({ ok: false, error: "payment_type_required" }, 400);
    // Тек осы мекеменің филиалдары мен ұсыныстары
    const myB = new Set((await db.select({ id: branches.id }).from(branches).where(eq(branches.venueId, venueId))).map((x) => x.id));
    const myO = new Set((await db.select({ id: offers.id }).from(offers).where(eq(offers.venueId, venueId))).map((x) => x.id));
    if (d.branches.some((x) => !myB.has(x.branchId)) || d.offers.some((x) => !myO.has(x.offerId))) return c.json({ ok: false, error: "not_found" }, 404);
    let kind: string = d.paymentTypeKind;
    if (d.enabled) {
      const cl = clientFor(cfg, vc.apiKeyEnc, opts.fetch);
      if (!cl) return c.json({ ok: false, error: "iiko_no_key" }, 409);
      // Төлем түрін iiko-дан тексереміз: «Является фискальным» қойылса — гостьқа екі чек шығады; «Только внутренний» — төлем түспейді
      try {
        const p = ((await cl.paymentTypes(d.organizationId)).paymentTypes ?? []).find((x) => x.id === d.paymentTypeId && !x.isDeleted);
        if (!p) return c.json({ ok: false, error: "payment_type_not_found" }, 400);
        const problem = paymentTypeProblem(p);
        if (problem) return c.json({ ok: false, error: problem }, 400);
        kind = p.paymentTypeKind || kind; // iiko «Банковские карты» түрін ұсынады → Card
      } catch (e) { return fail(c, e); }
      const url = hookUrl(venueId);
      if (url) { try { await cl.updateWebhooks(d.organizationId, url, vc.webhookToken); } catch (e) { return fail(c, e); } }
    }
    await db.transaction(async (tx) => {
      await tx.update(venueIiko).set({ organizationId: d.organizationId, paymentTypeId: d.paymentTypeId, paymentTypeKind: kind, enabled: d.enabled, updatedAt: new Date() }).where(eq(venueIiko.venueId, venueId));
      for (const x of d.branches) await tx.update(branches).set({ iikoTerminalGroupId: x.terminalGroupId }).where(eq(branches.id, x.branchId));
      for (const x of d.offers) await tx.update(offers).set({ iikoProductId: x.productId, iikoSizeId: x.sizeId ?? null }).where(eq(offers.id, x.offerId));
    });
    return c.json({ ok: true });
  });

  // Қатені түзеген соң: «қате» тапсырыстарды қайта жіберу (соңғы 24 сағат)
  r.post("/venue/:venueId/iiko/retry", async (c) => {
    const n = (await db.execute(sql`update app.iiko_orders set status = 'queued', attempts = 0, next_at = now(), updated_at = now()
      where venue_id = ${c.req.param("venueId")} and status = 'error' and created_at > now() - interval '24 hours' returning id`)).rows.length;
    kickIiko(db, cfg, opts.notify);
    return c.json({ ok: true, requeued: n });
  });

  r.post("/venue/:venueId/iiko/disconnect", async (c) => {
    const venueId = c.req.param("venueId");
    const vc = await conf(venueId);
    if (vc?.organizationId) {
      const cl = clientFor(cfg, vc.apiKeyEnc, opts.fetch);
      if (cl) await cl.updateWebhooks(vc.organizationId, "", vc.webhookToken).catch(() => null);
    }
    await db.transaction(async (tx) => {
      await tx.delete(venueIiko).where(eq(venueIiko.venueId, venueId));
      await tx.update(branches).set({ iikoTerminalGroupId: null }).where(eq(branches.venueId, venueId));
      await tx.update(offers).set({ iikoProductId: null, iikoSizeId: null }).where(eq(offers.venueId, venueId));
      await tx.execute(sql`update app.iiko_orders set status = 'skipped', last_error = 'disconnected', updated_at = now() where venue_id = ${venueId} and status = 'queued'`);
    });
    return c.json({ ok: true });
  });
  return r;
}

/** Ашық маршрут: iiko вебхугы. iiko біз тіркеген токенді Authorization тақырыбында жібереді */
export function iikoWebhookRoutes(cfg: Config, db: Db, notify?: Notifier) {
  const r = new Hono();
  r.post("/webhook/:venueId", async (c) => {
    if (!iikoEnabled(cfg)) return c.json({ ok: false, error: "not_found" }, 404);
    const venueId = c.req.param("venueId");
    if (!uuid.safeParse(venueId).success) return c.json({ ok: false, error: "not_found" }, 404);
    const [vc] = await db.select({ token: venueIiko.webhookToken }).from(venueIiko).where(eq(venueIiko.venueId, venueId)).limit(1);
    const got = (c.req.header("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!vc || !got || !safeEqual(got, vc.token)) return c.json({ ok: false, error: "unauthorized" }, 401);
    const body = await c.req.json().catch(() => null);
    const { readyOrders } = await iikoWebhook(db, venueId, body, notify);
    for (const id of readyOrders) await notify?.orderReady(id);
    return c.json({ ok: true });
  });
  return r;
}
