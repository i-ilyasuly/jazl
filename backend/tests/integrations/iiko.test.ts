// iiko (src/iiko): Medeo тапсырысы мен QR-мен жұмсау мекеменің iiko кассасына «самовывоз» тапсырысы болып түседі.
// Сыртқы iiko жалған fetch-пен ауыстырылған — нақты касса/желі жоқ.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { openSeedBranches } from "../helpers.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { iikoTime, openKey, sealKey } from "../../src/iiko/client.js";
import { iikoTick, openVenueKey, resealVenueKey } from "../../src/iiko/index.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const ORG = randomUUID(), TG = randomUUID(), PT = randomUUID(), PT_FISCAL = randomUUID(), PT_INTERNAL = randomUUID(), MENU = "m-1", PRODUCT = randomUUID(), SIZE = randomUUID();
const API_KEY = "bahandi-test-api-key-0001";

/** Жалған iikoCloud: сұрауларды жазып алады; createMode арқылы iiko-ның жауабын басқарамыз */
function fakeIiko() {
  const calls: { path: string; body: Record<string, unknown>; auth?: string }[] = [];
  const orders = new Map<string, { status: string }>();
  let createMode: "ok" | "progress" | "temp" | "reject" = "ok";
  const fetch = (async (url: string, init: RequestInit = {}) => {
    const path = new globalThis.URL(url).pathname; const body = init.body ? JSON.parse(String(init.body)) : {};
    const auth = (init.headers as Record<string, string>)?.Authorization;
    calls.push({ path, body, auth });
    const json = (s: number, b: object) => new Response(JSON.stringify(b), { status: s });
    if (path === "/api/v2/access_token") return body.apiKey === API_KEY && body.appId === "medeo-app" ? json(200, { correlationId: "c", token: "jwt-1" }) : json(401, { errorDescription: "bad key" });
    if (auth !== "Bearer jwt-1") return json(401, { errorDescription: "no token" });
    switch (path) {
      case "/api/1/organizations": return json(200, { organizations: [{ id: ORG, name: "Bahandi Караганда" }] });
      case "/api/1/terminal_groups": return json(200, { terminalGroups: [{ organizationId: ORG, items: [{ id: TG, name: "Касса 1" }] }], terminalGroupsInSleep: [] });
      // iiko нұсқаулығы: «Medeo» — «Банковские карты» (Card), «Только внешний», «Является фискальным» алынған
      case "/api/1/payment_types": return json(200, { paymentTypes: [
        { id: PT, name: "Medeo", paymentTypeKind: "Card", isDeleted: false, printCheque: false, paymentProcessingType: "External" },
        { id: PT_FISCAL, name: "Medeo (фискальный)", paymentTypeKind: "Card", isDeleted: false, printCheque: true, paymentProcessingType: "External" },
        { id: PT_INTERNAL, name: "Банковская карта", paymentTypeKind: "Card", isDeleted: false, printCheque: false, paymentProcessingType: "Internal" },
        { id: randomUUID(), name: "Наличные", paymentTypeKind: "Cash", isDeleted: false, printCheque: true, paymentProcessingType: "Internal" }] });
      case "/api/2/menu": return json(200, { externalMenus: [{ id: MENU, name: "Основное" }], priceCategories: [] });
      case "/api/menu/v3/by_id": return json(200, { itemsGroups: [{ name: "Донеры", items: [{ productId: PRODUCT, name: "Донер классический", sizePrices: [{ sizeId: SIZE, price: 1990 }] }, { productId: PRODUCT, name: "Донер (дубль)" }] }] });
      case "/api/1/webhooks/update_settings": return json(200, { correlationId: "w" });
      case "/api/1/deliveries/create": {
        if (createMode === "temp") return json(503, {});
        if (createMode === "reject") return json(400, { errorDescription: "Product is in stop list" });
        const id = body.order.id as string; orders.set(id, { status: "Unconfirmed" });
        return json(200, { correlationId: "cr", orderInfo: { id, creationStatus: createMode === "progress" ? "InProgress" : "Success", order: createMode === "progress" ? null : { status: "Unconfirmed" } } });
      }
      case "/api/1/deliveries/by_id": return json(200, { orders: (body.orderIds as string[]).map((id) => ({ id, creationStatus: "Success", order: { status: "WaitCooking" } })) });
      case "/api/1/deliveries/cancel": return json(200, { correlationId: "cc" });
    }
    return json(404, { errorDescription: "unknown" });
  }) as unknown as typeof fetch;
  return { fetch, calls, setMode: (m: typeof createMode) => { createMode = m; }, creates: () => calls.filter((c) => c.path === "/api/1/deliveries/create") };
}

describe("iiko · көмекшілер", () => {
  it("кілт шифрланады: дұрыс құпиямен ашылады, басқа құпиямен — жоқ", () => {
    const s = sealKey("secret-a", API_KEY);
    expect(s).not.toContain(API_KEY);
    expect(openKey("secret-a", s)).toBe(API_KEY);
    expect(openKey("secret-b", s)).toBeNull();
  });
  it("iiko уақыты — Қазақстан уақытымен, yyyy-MM-dd HH:mm:ss.fff", () => {
    expect(iikoTime(new Date("2026-12-07T10:30:00Z"))).toBe("2026-12-07 15:30:00.000");
  });
});

const d = URL ? describe : describe.skip;
d("iiko · Medeo тапсырысы кассаға түседі", () => {
  const x = fakeIiko();
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", IIKO_APP_ID: "medeo-app", IIKO_CLIENT_SECRET: "medeo-secret-1", PUBLIC_URL: "https://api.medeo.test", IIKO_ORDER_PHONE: "+77010000000" });
  let dbh: ReturnType<typeof createDb>; let app: ReturnType<typeof createApp>;
  let venueId = "", branchId = "", offerId = "";
  const CLIENT = 1301, OWNER = 1302;
  const h = (id: number) => ({ Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: id === CLIENT ? "Айгерім" : "Иесі" }) }, TOKEN), "Content-Type": "application/json" });
  const post = (p: string, body: object, id = CLIENT) => app.request(p, { method: "POST", headers: h(id), body: JSON.stringify(body) });
  const get = (p: string, id = CLIENT) => app.request(p, { headers: h(id) });
  let n = 0; const key = () => "ki-" + Date.now() + "-" + n++;
  const buy = async () => (await (await post("/v1/purchases", { offerSlug: "doner", idempotencyKey: key() })).json()).pack.id as string;
  const row = async (kind: string, ref: string) => (await dbh.pool.query("select * from app.iiko_orders where kind = $1 and ref_id = $2", [kind, ref])).rows[0];
  // Фондағы жіберу біткенше күтеміз (кезекте тұрғанда «queued»; алынған сәтте next_at алға жылжиды, сондықтан тек күйге қараймыз)
  const settle = async (kind: string, ref: string) => { await vi.waitFor(async () => expect((await row(kind, ref))?.status ?? "queued").not.toBe("queued"), { timeout: 3000 }); };
  const hook = (events: object, token: string) => app.request(`/iiko/webhook/${venueId}`, { method: "POST", headers: { Authorization: token, "Content-Type": "application/json" }, body: JSON.stringify(events) });

  beforeAll(async () => {
    vi.stubGlobal("fetch", x.fetch);
    const admin = new pg.Client({ connectionString: URL }); await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await admin.end();
    await runMigrations(URL!, "disable"); dbh = createDb(cfg); await seedCatalog(dbh.db); await openSeedBranches(dbh.pool); app = createApp(cfg, dbh.db);
    const v = (await dbh.pool.query("select o.id as offer, o.venue_id as venue from app.offers o where o.slug = 'doner'")).rows[0];
    venueId = v.venue; offerId = v.offer;
    branchId = (await dbh.pool.query("select id from app.branches where venue_id = $1 order by created_at limit 1", [venueId])).rows[0].id;
    await get("/v1/me", OWNER); // пайдаланушы жасалады
    await dbh.pool.query("insert into app.venue_staff (venue_id, user_id, role) select $1, id, 'owner' from app.users where telegram_id = $2 on conflict do nothing", [venueId, OWNER]);
  });
  afterAll(async () => { vi.unstubAllGlobals(); await dbh?.pool.end(); });

  it("баптау: тек иесі; кілт тексеріліп шифрланып сақталады; кассалар, «Medeo» төлем түрі, мәзір тағамдары көрінеді", async () => {
    expect((await post(`/v1/venue/${venueId}/iiko/key`, { apiKey: API_KEY }, CLIENT)).status).toBe(403);
    expect((await post(`/v1/venue/${venueId}/iiko/key`, { apiKey: "wrong-key-wrong-key-0" }, OWNER)).status).toBe(422);
    const k = await (await post(`/v1/venue/${venueId}/iiko/key`, { apiKey: API_KEY }, OWNER)).json();
    expect(k.organizations).toEqual([{ id: ORG, name: "Bahandi Караганда" }]);
    const stored = (await dbh.pool.query("select api_key_enc from app.venue_iiko where venue_id = $1", [venueId])).rows[0].api_key_enc;
    expect(stored).not.toContain(API_KEY);
    const cat = await (await get(`/v1/venue/${venueId}/iiko/catalog?menu=${MENU}`, OWNER)).json();
    expect(cat.terminalGroups).toEqual([{ id: TG, name: "Касса 1", address: null }]);
    expect(cat.paymentTypes.find((p: { id: string }) => p.id === PT)).toMatchObject({ name: "Medeo", kind: "Card", problem: null });
    expect(cat.paymentTypes.find((p: { id: string }) => p.id === PT_FISCAL).problem).toBe("payment_type_fiscal");
    expect(cat.paymentTypes.find((p: { id: string }) => p.id === PT_INTERNAL).problem).toBe("payment_type_internal");
    expect(cat.products).toEqual([{ productId: PRODUCT, name: "Донер классический", group: "Донеры", sizes: [{ sizeId: SIZE, price: 1990 }] }]);
    expect(JSON.stringify(await (await get(`/v1/venue/${venueId}/iiko`, OWNER)).json())).not.toContain(API_KEY);
  });

  it("баптау сақталады: төлем түрінсіз қосылмайды; қосқанда iiko-да вебхук тіркеледі", async () => {
    const base = { organizationId: ORG, branches: [{ branchId, terminalGroupId: TG }], offers: [{ offerId, productId: PRODUCT, sizeId: SIZE }] };
    expect((await post(`/v1/venue/${venueId}/iiko/settings`, { ...base, paymentTypeId: null, enabled: true }, OWNER)).status).toBe(400);
    // Қос чек қаупі: «Является фискальным» қойылған түр; iiko ішіндегі ғана түр; жоқ түр — қосылмайды, вебхук та тіркелмейді
    const bad = async (pt: string) => (await (await post(`/v1/venue/${venueId}/iiko/settings`, { ...base, paymentTypeId: pt, enabled: true }, OWNER)).json()).error;
    expect(await bad(PT_FISCAL)).toBe("payment_type_fiscal");
    expect(await bad(PT_INTERNAL)).toBe("payment_type_internal");
    expect(await bad(randomUUID())).toBe("payment_type_not_found");
    expect(x.calls.some((c) => c.path === "/api/1/webhooks/update_settings")).toBe(false);
    // Панель ескіше «External» жіберсе де, түрі iiko-дағы төлем түрінен алынады (Card)
    expect((await post(`/v1/venue/${venueId}/iiko/settings`, { ...base, paymentTypeId: PT, paymentTypeKind: "External", enabled: true }, OWNER)).status).toBe(200);
    expect((await dbh.pool.query("select payment_type_kind from app.venue_iiko where venue_id = $1", [venueId])).rows[0].payment_type_kind).toBe("Card");
    const wh = x.calls.find((c) => c.path === "/api/1/webhooks/update_settings")!;
    expect(wh.body).toMatchObject({ organizationId: ORG, webHooksUri: `https://api.medeo.test/iiko/webhook/${venueId}` });
    expect(String(wh.body.authToken)).toMatch(/^[0-9a-f]{48}$/);
  });

  it("Medeo-дан «қазір» тапсырыс → iiko-ға самовывоз: біздің ID, тағам, баға, «Medeo» төлемі (чекті Medeo берген — кассада екінші чек жоқ), код түсіндірмеде", async () => {
    const pack = await buy();
    const o = await (await post("/v1/orders", { packId: pack, type: "now", branchId, idempotencyKey: key() })).json();
    expect(o.ok).toBe(true);
    await settle("order", o.order.id);
    const r = await row("order", o.order.id);
    expect(r.status).toBe("created");
    const req = x.creates().at(-1)!.body as { organizationId: string; terminalGroupId: string; order: Record<string, unknown> };
    expect(req).toMatchObject({ organizationId: ORG, terminalGroupId: TG });
    expect(req.order).toMatchObject({ id: r.id, externalNumber: `MD-${o.order.no}`, phone: "+77010000000", orderServiceType: "DeliveryByClient", sourceKey: "Medeo" });
    const amount = (await dbh.pool.query("select amount from app.orders where id = $1", [o.order.id])).rows[0].amount;
    expect(req.order.items).toEqual([{ type: "Product", productId: PRODUCT, productSizeId: SIZE, amount: 1, price: amount }]);
    // iiko нұсқаулығы, «Вариант 1. Платит агрегатор»: проведён извне — иә, фискализирован извне — жоқ, предоплата белгісі — жоқ
    expect(req.order.payments).toEqual([{ paymentTypeKind: "Card", paymentTypeId: PT, sum: amount, isProcessedExternally: true, isFiscalizedExternally: false }]);
    expect(String(req.order.comment)).toContain(`код ${o.order.code}`);
    expect(String(req.order.comment)).toContain("Айгерім");
    expect(JSON.stringify(req)).not.toMatch(/telegram|username/i);
  });

  it("iiko вебхугы: қате токен — 401; «дайын» → Medeo-да дайын; кассир iiko-да жапты → Medeo-да берілді", async () => {
    const pack = await buy();
    const o = await (await post("/v1/orders", { packId: pack, type: "now", branchId, idempotencyKey: key() })).json();
    await settle("order", o.order.id);
    const r = await row("order", o.order.id);
    const token = (await dbh.pool.query("select webhook_token from app.venue_iiko where venue_id = $1", [venueId])).rows[0].webhook_token;
    const ev = (status: string) => [{ eventType: "DeliveryOrderUpdate", organizationId: ORG, eventInfo: { id: r.iiko_order_id, creationStatus: "Success", order: { status } } }];
    expect((await hook(ev("CookingCompleted"), "wrong")).status).toBe(401);
    expect((await hook(ev("CookingCompleted"), token)).status).toBe(200);
    expect((await dbh.pool.query("select status from app.orders where id = $1", [o.order.id])).rows[0].status).toBe("ready");
    expect((await hook(ev("Closed"), "Bearer " + token)).status).toBe(200);
    expect((await dbh.pool.query("select status, done_at from app.orders where id = $1", [o.order.id])).rows[0]).toMatchObject({ status: "done" });
    expect((await row("order", o.order.id)).iiko_status).toBe("Closed");
  });

  it("iiko вебхугы: uuid емес id — 500 емес, елемейді", async () => {
    const token = (await dbh.pool.query("select webhook_token from app.venue_iiko where venue_id = $1", [venueId])).rows[0].webhook_token;
    expect((await hook([{ eventType: "DeliveryOrderUpdate", eventInfo: { id: "not-a-uuid", creationStatus: "Success", order: { status: "Closed" } } }], token)).status).toBe(200);
  });

  it("APP_SECRET ауысса: ескі кілт APP_SECRET_PREV арқылы ашылып, жаңасымен қайта шифрланады (мекеме кілтті қайта енгізбейді)", async () => {
    const enc = (await dbh.pool.query("select api_key_enc from app.venue_iiko where venue_id = $1", [venueId])).rows[0].api_key_enc;
    const NEW = "n".repeat(40);
    const rotated = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", IIKO_APP_ID: "medeo-app", IIKO_CLIENT_SECRET: "medeo-secret-1", APP_SECRET: NEW, APP_SECRET_PREV: cfg.APP_SECRET ?? undefined });
    expect(openVenueKey(rotated, enc)).toEqual({ apiKey: API_KEY, stale: true });
    await resealVenueKey(dbh.db, rotated, venueId, enc);
    const enc2 = (await dbh.pool.query("select api_key_enc from app.venue_iiko where venue_id = $1", [venueId])).rows[0].api_key_enc;
    expect(enc2).not.toBe(enc);
    expect(openKey(NEW, enc2)).toBe(API_KEY);
    expect(openVenueKey(rotated, enc2)).toEqual({ apiKey: API_KEY, stale: false });
    // Ескі кілт белгісіз болса — ашылмайды (мекеме қайта енгізеді)
    expect(openVenueKey(loadConfig({ DATABASE_URL: URL, BOT_TOKEN: "other:token", DB_SSL: "disable", NODE_ENV: "test", APP_SECRET: "z".repeat(40) }), enc)).toBeNull();
    await dbh.pool.query("update app.venue_iiko set api_key_enc = $2 where venue_id = $1", [venueId, enc]); // келесі сынақтарға бастапқы күй
  });

  it("мекемедегі QR-мен жұмсау да iiko-ға түседі (дана саны, «клиентке берілді»)", async () => {
    const pack = await buy();
    const res = await (await post("/v1/redeem", { packId: pack, qr: "JZB1:" + branchId, idempotencyKey: key() })).json();
    expect(res.ok).toBe(true);
    const rid = (await dbh.pool.query("select id from app.redemptions where pack_id = $1", [pack])).rows[0].id;
    await settle("redemption", rid);
    expect((await row("redemption", rid)).status).toBe("created");
    const req = x.creates().at(-1)!.body as { order: { comment: string; items: { amount: number }[] } };
    expect(req.order.items[0].amount).toBe(1);
    expect(req.order.comment).toContain("клиентке берілді");
  });

  it("iiko уақытша жауап бермесе — клиент бәрібір алады, тапсырыс кейін қайта жіберіледі; iiko қабылдамаса — «қате», қайталау батырмасы", async () => {
    x.setMode("temp");
    const o = await (await post("/v1/orders", { packId: await buy(), type: "now", branchId, idempotencyKey: key() })).json();
    expect(o.ok).toBe(true);
    await vi.waitFor(async () => expect((await row("order", o.order.id)).attempts).toBe(1), { timeout: 3000 });
    expect((await row("order", o.order.id)).status).toBe("queued");
    x.setMode("ok");
    await dbh.pool.query("update app.iiko_orders set next_at = now() where kind = 'order' and ref_id = $1", [o.order.id]);
    await iikoTick(dbh.db, cfg);
    expect((await row("order", o.order.id)).status).toBe("created");
    x.setMode("reject");
    const o2 = await (await post("/v1/orders", { packId: await buy(), type: "now", branchId, idempotencyKey: key() })).json();
    await settle("order", o2.order.id);
    expect(await row("order", o2.order.id)).toMatchObject({ status: "error", last_error: "Product is in stop list" });
    x.setMode("ok");
    expect((await (await post(`/v1/venue/${venueId}/iiko/retry`, {}, OWNER)).json()).requeued).toBeGreaterThanOrEqual(1);
    await settle("order", o2.order.id);
    expect((await row("order", o2.order.id)).status).toBe("created");
  });

  it("жоспар: уақытқа 45 минут қалғанда жіберіледі; оған дейін бас тартса — iiko-ға бармайды; жіберілгеннен кейін бас тартса — iiko-да да бас тартылады", async () => {
    const at = new Date(Date.now() + 5 * 3600_000).toISOString();
    const o = await (await post("/v1/orders", { packId: await buy(), type: "plan", scheduledAt: at, branchId, idempotencyKey: key() })).json();
    expect(o.ok).toBe(true);
    const r = await row("order", o.order.id);
    expect(r.status).toBe("queued");
    expect(new Date(r.next_at).getTime()).toBeGreaterThan(Date.now() + 4 * 3600_000);
    const before = x.creates().length;
    expect((await (await post(`/v1/orders/${o.order.id}/cancel`, {})).json()).ok).toBe(true);
    expect((await row("order", o.order.id)).status).toBe("skipped");
    expect(x.creates().length).toBe(before);
    // «қазір» тапсырысы iiko-ға кеткен соң бас тартылса
    const o2 = await (await post("/v1/orders", { packId: await buy(), type: "now", branchId, idempotencyKey: key() })).json();
    await settle("order", o2.order.id);
    expect((await (await post(`/v1/orders/${o2.order.id}/cancel`, {})).json()).ok).toBe(true);
    await vi.waitFor(async () => expect((await row("order", o2.order.id)).status).toBe("cancelled"), { timeout: 3000 });
    expect(x.calls.filter((c) => c.path === "/api/1/deliveries/cancel").at(-1)!.body).toMatchObject({ organizationId: ORG, orderId: (await row("order", o2.order.id)).iiko_order_id });
  });

  it("тағамы байланыстырылмаған ұсыныс — «қате: no_product», iiko-ға жіберілмейді; iiko өшірулі мекеме — кезекке түспейді", async () => {
    await dbh.pool.query("update app.offers set iiko_product_id = null where id = $1", [offerId]);
    const before = x.creates().length;
    const o = await (await post("/v1/orders", { packId: await buy(), type: "now", branchId, idempotencyKey: key() })).json();
    await settle("order", o.order.id);
    expect(await row("order", o.order.id)).toMatchObject({ status: "error", last_error: "no_product" });
    expect(x.creates().length).toBe(before);
    await dbh.pool.query("update app.venue_iiko set enabled = false where venue_id = $1", [venueId]);
    const o2 = await (await post("/v1/orders", { packId: await buy(), type: "now", branchId, idempotencyKey: key() })).json();
    expect(o2.ok).toBe(true);
    expect(await row("order", o2.order.id)).toBeUndefined();
  });
});
