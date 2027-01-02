// C-кезең (47-құжат): №8, №10, №14, №17 регрессиялық тестілері
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { createApp } from "../../src/app.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { sealKey } from "../../src/iiko/client.js";
import { iikoTick } from "../../src/iiko/index.js";
import { makeNotifier, telegramSender, type Notifier } from "../../src/notify/index.js";
import { resetRateLimits } from "../../src/core/rateLimit.js";
import { signKey } from "../../src/core/secret.js";
import { featuresOn } from "../on.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const ADMIN_TG = 990301;
const d = URL ? describe : describe.skip;

describe("C-кезең · telegramSender unit тесті (№10)", () => {
  it("№10a: Telegram API 403 қайтарса telegramSender false қайтарады", async () => {
    const cfg = loadConfig({ DATABASE_URL: "postgres://x:x@127.0.0.1:5432/x", BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test" });
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response('{"ok":false,"description":"Forbidden: bot was blocked by the user"}', { status: 403 })) as typeof fetch;
    try {
      const send = telegramSender(cfg);
      expect(await send({ chatId: 123, text: "test" })).toBe(false);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

d("C-кезең (47-құжат) интеграциялық регрессиялық тестілері", () => {
  const cfg = loadConfig({
    DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", PAYMENTS_MODE: "test",
    ADMIN_IDS: String(ADMIN_TG), IIKO_APP_ID: "medeo-c", IIKO_CLIENT_SECRET: "medeo-secret-c", IIKO_ORDER_PHONE: "+77010000000",
  });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let adminToken = "";
  const PIN = "582914";
  const h = (id = 6001) => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "PC", username: `pc_${id}` }) }, TOKEN),
    "Content-Type": "application/json",
  });
  const admH = () => ({ ...h(ADMIN_TG), "X-Admin-Token": adminToken });
  const q = (text: string, p: unknown[] = []) => dbh.pool.query(text, p).then((r) => r.rows);
  const post = (path: string, body: unknown, headers = h()) => app.request(path, { method: "POST", headers, body: JSON.stringify(body) });
  const get = (path: string, headers = h()) => app.request(path, { headers });
  const uidOf = async (tgId: number) => (await q("select id from app.users where telegram_id=$1", [tgId]))[0].id as string;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    await featuresOn(dbh.db);
    app = createApp(cfg, dbh.db);
    await get("/v1/me", h(ADMIN_TG));
    const pinRes = await post("/v1/admin/pin", { pin: PIN, setup: true }, h(ADMIN_TG));
    adminToken = (await pinRes.json()).token;
  });

  afterAll(async () => { await dbh?.pool.end(); });

  it("№8: app.orders бойынша шағымда order_id байланады, тізім/admin уақыт пен соманы көрсетеді, мекеме мен admin бірлікті қайтарады", async () => {
    const clientTg = 6101;
    const ownerTg = 6102;
    await get("/v1/me", h(clientTg));
    await get("/v1/me", h(ownerTg));
    const clientId = await uidOf(clientTg);
    const ownerId = await uidOf(ownerTg);
    const [{ id: offerId, venue_id: venueId }] = await q("select id, venue_id from app.offers where slug='doner'");
    const [{ id: branchId }] = await q("select id from app.branches where venue_id=$1 and active=true limit 1", [venueId]);
    await q("insert into app.venue_staff (venue_id, user_id, role, status) values ($1,$2,'owner','active') on conflict do nothing", [venueId, ownerId]);

    // 1-шағым: мекеме қайтарады
    const pack1 = randomUUID();
    const order1 = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,4,3,6000,6000,now()+interval '30 days','active','purchase')", [pack1, clientId, offerId]);
    await q("insert into app.orders (id, pack_id, user_id, branch_id, type, status, amount, done_at, code) values ($1,$2,$3,$4,'now','done',1500,now(),'1122')", [order1, pack1, clientId, branchId]);

    const cRes = await post("/v1/complaints", { packId: pack1, reason: "quality", text: "Тапсырыс суық келді, ауыстыру керек" }, h(clientTg));
    expect(cRes.status).toBe(200);
    const cid1 = (await cRes.json()).complaint.id as string;
    expect((await q("select order_id, redemption_id from app.complaints where id=$1", [cid1]))[0]).toEqual({ order_id: order1, redemption_id: null });

    const vList = await (await get(`/v1/venue/${venueId}/complaints`, h(ownerTg))).json();
    const vc = vList.complaints.find((x: { id: string }) => x.id === cid1);
    expect(vc.usedAt).toBeTruthy();
    expect(vc.amount).toBe(1500);

    const aDet = await (await get(`/v1/admin/complaints/${cid1}`, admH())).json();
    expect(aDet.complaint.usedAt).toBeTruthy();
    expect(aDet.complaint.amount).toBe(1500);

    const rRes = await post(`/v1/venue/${venueId}/complaints/${cid1}/resolve`, { action: "refund", reply: "Кешіріңіз" }, h(ownerTg));
    expect(rRes.status).toBe(200);
    expect(await rRes.json()).toEqual({ ok: true, returned: 1 });
    expect((await q("select status from app.orders where id=$1", [order1]))[0].status).toBe("failed");
    expect((await q("select units_left from app.packs where id=$1", [pack1]))[0].units_left).toBe(4);
    expect((await q("select type, units_delta from app.pack_events where pack_id=$1 and type='complaint_refund'", [pack1]))).toHaveLength(1);

    // Қайта шешу — 409
    const rRes2 = await post(`/v1/venue/${venueId}/complaints/${cid1}/resolve`, { action: "refund", reply: "Қайта" }, h(ownerTg));
    expect(rRes2.status).toBe(409);

    // 2-шағым: Басқару side='client' арқылы order бойынша қайтарады
    const pack2 = randomUUID();
    const order2 = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,4,3,6000,6000,now()+interval '30 days','active','purchase')", [pack2, clientId, offerId]);
    await q("insert into app.orders (id, pack_id, user_id, branch_id, type, status, amount, done_at, code) values ($1,$2,$3,$4,'plan','missed',1500,now(),'3344')", [order2, pack2, clientId, branchId]);
    const cid2 = (await (await post("/v1/complaints", { packId: pack2, reason: "quality", text: "Жоспар бойынша қабылдамады" }, h(clientTg))).json()).complaint.id as string;
    const dec = await post(`/v1/admin/complaints/${cid2}/decide`, { side: "client", reply: "Клиент пайдасына" }, admH());
    expect(dec.status).toBe(200);
    expect(await dec.json()).toEqual({ ok: true, returned: 1 });
    expect((await q("select status from app.orders where id=$1", [order2]))[0].status).toBe("failed");
    expect((await q("select units_left from app.packs where id=$1", [pack2]))[0].units_left).toBe(4);
  });

  it("№10b: Telegram rawSend false қайтарса, мекеме қызметкеріне Expo Push fallback шақырылады", async () => {
    const ownerTg = 6201;
    await get("/v1/me", h(ownerTg));
    const ownerId = await uidOf(ownerTg);
    const [{ id: venueId }] = await q("select id from app.venues where id not in (select venue_id from app.venue_staff) limit 1");
    await q("insert into app.venue_staff (venue_id, user_id, role, status) values ($1,$2,'owner','active') on conflict do nothing", [venueId, ownerId]);

    const pushSend = vi.fn(async () => 1);
    const fakePush = { has: vi.fn(async (uid: string) => uid === ownerId), send: pushSend };
    const failedTg = vi.fn(async () => false);
    const notifier = makeNotifier(dbh.db, failedTg, { push: fakePush as never });
    await notifier.toVenue(venueId, "Сынақ хабар");
    expect(failedTg).toHaveBeenCalledTimes(1);
    expect(failedTg).toHaveBeenCalledWith(expect.objectContaining({ chatId: ownerTg }));
    expect(pushSend).toHaveBeenCalledTimes(1);
    expect(pushSend).toHaveBeenCalledWith(ownerId, expect.objectContaining({ title: "Medeo Бизнес" }));
  });

  it("№14: iiko тиын теңестіру (10000/3), cancel race condition және InProgress шегі", async () => {
    const [{ id: venueId }] = await q("select id from app.venues limit 1");
    const [{ id: branchId }] = await q("select id from app.branches where venue_id=$1 and active=true limit 1", [venueId]);
    const [{ id: offerId }] = await q("select id from app.offers where venue_id=$1 limit 1", [venueId]);
    const userTg = 6301;
    await get("/v1/me", h(userTg));
    const uid = await uidOf(userTg);
    const orgId = randomUUID(), tgId = randomUUID(), ptId = randomUUID(), prodId = randomUUID();
    await q("update app.branches set iiko_terminal_group_id=$1 where id=$2", [tgId, branchId]);
    await q("update app.offers set iiko_product_id=$1 where id=$2", [prodId, offerId]);
    await q("insert into app.venue_iiko (venue_id, api_key_enc, organization_id, payment_type_id, payment_type_kind, webhook_token, enabled) values ($1,$2,$3,$4,'Card',$5,true) on conflict (venue_id) do update set api_key_enc=$2, organization_id=$3, payment_type_id=$4, webhook_token=$5, enabled=true",
      [venueId, sealKey(signKey(cfg), "iiko-key-c"), orgId, ptId, "wh-tok-phase-c"]);

    const packId = randomUUID();
    const redId = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,3,0,10000,10000,now()+interval '30 days','used','purchase')", [packId, uid, offerId]);
    await q("insert into app.redemptions (id, pack_id, branch_id, units, amount) values ($1,$2,$3,3,10000)", [redId, packId, branchId]);
    const rowId = randomUUID();
    await q("insert into app.iiko_orders (id, venue_id, kind, ref_id, status, next_at) values ($1,$2,'redemption',$3,'queued',now()-interval '1 second')", [rowId, venueId, redId]);

    // (a) + (b): createDelivery ішінде items сомасы === 10000 (2×3333 + 1×3334), әрі аралықта skipped болса cancelDelivery шақырылады
    let capturedItems: { amount: number; price: number }[] = [];
    let cancelledId = "";
    const raceFetch: typeof fetch = async (input, init) => {
      const p = new globalThis.URL(String(input)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (p === "/api/v2/access_token") return new Response(JSON.stringify({ token: "jwt-c" }), { status: 200 });
      if (p === "/api/1/deliveries/create") {
        capturedItems = body.order.items;
        // Дәл осы сәтте клиент бас тартады → skipped
        await q("update app.iiko_orders set status='skipped' where id=$1", [rowId]);
        return new Response(JSON.stringify({ orderInfo: { id: rowId, creationStatus: "Success", order: { status: "Unconfirmed" } } }), { status: 200 });
      }
      if (p === "/api/1/deliveries/cancel") {
        cancelledId = body.orderId;
        return new Response(JSON.stringify({}), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    };
    await iikoTick(dbh.db, cfg, raceFetch);
    expect(capturedItems.map((i) => ({ amount: i.amount, price: i.price }))).toEqual([{ amount: 2, price: 3333 }, { amount: 1, price: 3334 }]);
    expect(capturedItems.reduce((a, i) => a + i.amount * i.price, 0)).toBe(10000);
    expect(cancelledId).toBe(rowId);
    expect((await q("select status from app.iiko_orders where id=$1", [rowId]))[0].status).toBe("cancelled");

    // (c) InProgress MAX_ATTEMPTS шегі → error + in_progress_timeout + iikoError
    const redId2 = randomUUID();
    const rowId2 = randomUUID();
    await q("insert into app.redemptions (id, pack_id, branch_id, units, amount) values ($1,$2,$3,1,3000)", [redId2, packId, branchId]);
    await q("insert into app.iiko_orders (id, venue_id, kind, ref_id, status, iiko_order_id, attempts, next_at) values ($1,$2,'redemption',$3,'sent',$1,9,now()-interval '1 second')", [rowId2, venueId, redId2]);
    const errSpy = vi.fn(async () => {});
    const progFetch: typeof fetch = async (input) => {
      const p = new globalThis.URL(String(input)).pathname;
      if (p === "/api/v2/access_token") return new Response(JSON.stringify({ token: "jwt-c" }), { status: 200 });
      if (p === "/api/1/deliveries/by_id") return new Response(JSON.stringify({ orders: [{ id: rowId2, creationStatus: "InProgress" }] }), { status: 200 });
      return new Response("{}", { status: 404 });
    };
    await iikoTick(dbh.db, cfg, progFetch, { iikoError: errSpy } as unknown as Notifier);
    const [afterProg] = await q("select status, last_error, attempts from app.iiko_orders where id=$1", [rowId2]);
    expect(afterProg).toEqual({ status: "error", last_error: "in_progress_timeout", attempts: 10 });
    expect(errSpy).toHaveBeenCalledWith(rowId2);
  });

  it("№17: telegram/link/poll ортақ /v1/auth/* (60/мин) IP лимитін тауыспайды", async () => {
    const prev = process.env.RATE_LIMIT;
    process.env.RATE_LIMIT = "1";
    resetRateLimits();
    try {
      const rlApp = createApp(cfg, dbh.db);
      const ipHeaders = { "Content-Type": "application/json", "X-Forwarded-For": "203.0.113.77" };
      for (let i = 0; i < 70; i++) {
        const res = await rlApp.request("/v1/auth/telegram/link/poll", {
          method: "POST",
          headers: ipHeaders,
          body: JSON.stringify({ token: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", client: { platform: "android", appVersion: "1.0.0" } }),
        });
        expect(res.status).not.toBe(429);
      }
      // Ортақ /v1/auth/* лимиті әлі бос
      const phoneRes = await rlApp.request("/v1/auth/telegram/link", { method: "POST", headers: ipHeaders, body: "{}" });
      expect(phoneRes.status).not.toBe(429);
    } finally {
      if (prev === undefined) delete process.env.RATE_LIMIT;
      else process.env.RATE_LIMIT = prev;
      resetRateLimits();
    }
  });
});
