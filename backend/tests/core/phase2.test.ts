// 2-кезең (46-құжат): 2-топтың 9 қатесіне (#8–#16) арналған регрессиялық тестілер
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { createApp } from "../../src/app.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { branchOpenFor, branchStatus } from "../../src/core/hours.js";
import { inOffPeak } from "../../src/services/offpeak.js";
import { closeStaleOrders, isClosedPlan, isEverClosed } from "../../src/services/orders.js";
import { iikoTick, iikoWebhook } from "../../src/iiko/index.js";
import { makeNotifier, type Msg } from "../../src/notify/index.js";
import { makeDynamicQr } from "../../src/services/qr.js";
import { signKey } from "../../src/core/secret.js";
import { featuresOn } from "../on.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;

describe("2-кезең · таза функциялар (#13, #16)", () => {
  it("#16: мереке күні өтіп кеткеннен кейін until === null", () => {
    const hol = [{ name: "Наурыз", from: "2026-03-21", to: "2026-03-21", closed: false, open: "10:00", close: "16:00" }];
    const b = { hours: { days: Array.from({ length: 7 }, () => ({ on: true, open: "09:00", close: "22:00" })) }, is247: false, closedUntil: null, holidays: hol };
    // Алматы 08:00 (UTC 03:00) → жабық, 10:00-де ашылады
    expect(branchStatus(b, new Date("2026-03-21T03:00:00Z"))).toMatchObject({ open: false, kind: "holiday", until: "10:00" });
    // Алматы 12:00 (UTC 07:00) → ашық, 16:00-ге дейін
    expect(branchStatus(b, new Date("2026-03-21T07:00:00Z"))).toMatchObject({ open: true, kind: "holiday", until: "16:00" });
    // Алматы 18:00 (UTC 13:00) → жабық, өтіп кеткен until болмауы керек (null)
    expect(branchStatus(b, new Date("2026-03-21T13:00:00Z"))).toMatchObject({ open: false, kind: "holiday", until: null });
  });

  it("#13: branchOpenFor және inOffPeak қызмет ұзақтығын ескереді", () => {
    const b = { hours: { days: Array.from({ length: 7 }, () => ({ on: true, open: "09:00", close: "22:00" })) }, is247: false, closedUntil: null, holidays: [] };
    // Алматы 21:30 (UTC 16:30): 30 мин сыяды, 60 мин сыймайды
    expect(branchOpenFor(b, new Date("2026-12-25T16:30:00Z"), 30 * 60_000)).toBe(true);
    expect(branchOpenFor(b, new Date("2026-12-25T16:30:00Z"), 60 * 60_000)).toBe(false);
    // Алматы 21:50 (UTC 16:50): 15 мин «қазір» сыймайды
    expect(branchOpenFor(b, new Date("2026-12-25T16:50:00Z"), 15 * 60_000)).toBe(false);

    const w = { days: [5], from: "10:00", to: "12:00" }; // Жұма
    // Алматы 2026-12-25 (жұма) 11:30 (UTC 06:30)
    expect(inOffPeak(w, new Date("2026-12-25T06:30:00Z"))).toBe(true); // әдепкі durMs = 0
    expect(inOffPeak(w, new Date("2026-12-25T06:30:00Z"), 30 * 60_000)).toBe(true);
    expect(inOffPeak(w, new Date("2026-12-25T06:30:00Z"), 60 * 60_000)).toBe(false);
  });
});

d("2-кезең (46-құжат) интеграциялық регрессиялық тестілері", () => {
  const OWNER = 9901, C1 = 9902, C2 = 9903, ADMIN = 9904;
  const ORG = randomUUID(), TG = randomUUID(), PT = randomUUID(), PROD = randomUUID();
  const cfg = loadConfig({
    DATABASE_URL: URL,
    BOT_TOKEN: TOKEN,
    DB_SSL: "disable",
    NODE_ENV: "test",
    ADMIN_IDS: String(ADMIN),
    IIKO_APP_ID: "medeo-app",
    IIKO_CLIENT_SECRET: "medeo-secret-2",
    PUBLIC_URL: "https://api.medeo.test",
    IIKO_ORDER_PHONE: "+77010000000",
  });

  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let venueId = "";
  let branchId = "";
  let offerId = "";
  let otherOfferId = "";
  let otherOfferSlug = "";
  let stickerCode = "";
  const sent: Msg[] = [];
  let seq = 0;
  const key = () => `p2-${Date.now()}-${seq++}`;

  const q = (text: string, p: unknown[] = []) => dbh.pool.query(text, p).then((r) => r.rows);
  const h = (id: number, extra: Record<string, string> = {}) => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "К" + id }) }, TOKEN),
    "Content-Type": "application/json",
    ...extra,
  });
  const get = (path: string, id: number) => app.request(path, { headers: h(id) });
  const post = (path: string, body: object, id: number) => app.request(path, { method: "POST", headers: h(id), body: JSON.stringify(body) });
  const pj = async (path: string, body: object, id: number) => (await post(path, body, id)).json();
  const buy = async (id: number, slug = "doner", units?: number) => pj("/v1/purchases", { offerSlug: slug, ...(units ? { units } : {}), idempotencyKey: key() }, id);
  const openHours = () => ({ days: Array.from({ length: 7 }, () => ({ on: true, open: "00:00", close: "23:59" })) });

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    await featuresOn(dbh.db);
    app = createApp(cfg, dbh.db, { send: async (m) => { sent.push(m); } });

    await post("/v1/venue/dev-join", { venueSlug: "damdi" }, OWNER);
    const v = (await q("select v.id vid, b.id bid, b.sticker_code sc, o.id oid from app.venues v join app.branches b on b.venue_id = v.id join app.offers o on o.venue_id = v.id where v.slug = 'damdi' and o.slug = 'doner' limit 1"))[0];
    venueId = v.vid; branchId = v.bid; stickerCode = v.sc; offerId = v.oid;
    await q("update app.branches set hours = $2::jsonb where id = $1", [branchId, JSON.stringify(openHours())]);
    await q("update app.venues set sticker_enabled = true where id = $1", [venueId]);

    // Сол мекемеде басқа ұсыныс (offer_id) — #9 сынағы үшін
    const ins = await q(
      `insert into app.offers (venue_id, slug, title, kind, unit_name, units, price, regular_unit_price, valid_days, status)
       values ($1, 'doner-other', 'Басқа донер · 4 дана', 'food', 'донер', 4, 6000, 2000, 30, 'active') returning id, slug`,
      [venueId],
    );
    otherOfferId = ins[0].id;
    otherOfferSlug = ins[0].slug;
  });

  afterAll(async () => { vi.unstubAllGlobals(); await dbh?.pool.end(); });

  it("#8: параллель қайталанған /v1/orders және /v1/redeem 500 бермейді, тек 1 бірлік шегереді", async () => {
    const pack = (await buy(C1)).pack;
    const ikOrder = key();
    const slot = new Date(Date.now() + 5 * 3600_000).toISOString();
    const [o1, o2] = await Promise.all([
      pj("/v1/orders", { packId: pack.id, type: "plan", branchId, scheduledAt: slot, idempotencyKey: ikOrder }, C1),
      pj("/v1/orders", { packId: pack.id, type: "plan", branchId, scheduledAt: slot, idempotencyKey: ikOrder }, C1),
    ]);
    expect(o1.ok).toBe(true);
    expect(o2.ok).toBe(true);
    expect([o1.repeated, o2.repeated].sort()).toEqual([false, true]);
    expect(o1.left).toBe(pack.unitsTotal - 1);
    expect(o2.left).toBe(pack.unitsTotal - 1);
    expect(o1.receipt?.no).toMatch(/^MD-/);
    expect(o2.receipt?.no).toBe(o1.receipt?.no);

    const qr = makeDynamicQr(signKey(cfg), branchId, 1).payload;
    const ikRed = key();
    const [r1, r2] = await Promise.all([
      pj("/v1/redeem", { packId: pack.id, qr, units: 1, idempotencyKey: ikRed }, C1),
      pj("/v1/redeem", { packId: pack.id, qr, units: 1, idempotencyKey: ikRed }, C1),
    ]);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect([r1.repeated, r2.repeated].sort()).toEqual([false, true]);
    expect(r1.left).toBe(pack.unitsTotal - 2);
    expect(r2.left).toBe(pack.unitsTotal - 2);
  });

  it("#9: 1 бірліктік пакеттегі жоспар (unitsLeft=0), 2-пакет QR, басқа offer_id тимеу", async () => {
    const p1 = (await buy(C2)).pack;
    // Қолмен 1 бірлік қалдырып, жоспар жасаймыз → unitsLeft === 0, status === 'used'
    await q("update app.packs set units_left = 1 where id = $1", [p1.id]);
    const slot = new Date(Date.now() + 90 * 60_000).toISOString(); // +1.5 сағ (±3 сағ ішінде!)
    const o1 = await pj("/v1/orders", { packId: p1.id, type: "plan", branchId, scheduledAt: slot, idempotencyKey: key() }, C2);
    expect(o1.ok).toBe(true);
    expect(o1.left).toBe(0);

    // 1) Дәл сол unitsLeft=0 пакетімен QR сканерлегенде жоспар жабылып, 1 бірлік қайтады да сол бірлік жұмсалады
    const qr = makeDynamicQr(signKey(cfg), branchId, 1).payload;
    const rd1 = await pj("/v1/redeem", { packId: p1.id, qr, units: 1, idempotencyKey: key() }, C2);
    expect(rd1.ok).toBe(true);
    expect(rd1.left).toBe(0);
    const [st1] = await q("select status from app.orders where id = $1", [o1.order.id]);
    expect(st1.status).toBe("cancelled");

    // 2) Екінші пакет (сол offer_id) + басқа offer_id жоспары: бірінші пакеттегі жоспар жабылады, басқа offer_id тимейді
    await q("update app.packs set units_left = 1, status = 'active' where id = $1", [p1.id]);
    const o2 = await pj("/v1/orders", { packId: p1.id, type: "plan", branchId, scheduledAt: slot, idempotencyKey: key() }, C2);
    expect(o2.ok).toBe(true);

    const pOther = (await buy(C2, otherOfferSlug)).pack;
    const oOther = await pj("/v1/orders", { packId: pOther.id, type: "plan", branchId, scheduledAt: slot, idempotencyKey: key() }, C2);
    expect(oOther.ok).toBe(true);

    const p2 = (await buy(C2)).pack;
    const rd2 = await pj("/v1/redeem", { packId: p2.id, qr: makeDynamicQr(signKey(cfg), branchId, 1).payload, units: 1, idempotencyKey: key() }, C2);
    expect(rd2.ok).toBe(true);
    const [st2] = await q("select status from app.orders where id = $1", [o2.order.id]);
    const [stOther] = await q("select status from app.orders where id = $1", [oOther.order.id]);
    expect(st2.status).toBe("cancelled"); // бірдей offer_id жабылды
    expect(stOther.status).toBe("sent"); // басқа offer_id тиілмеді!
  });

  it("#10: кассир жоспарды ерте ready қойса да, клиент ≥2 сағат бұрын бас тарта алады", async () => {
    const pack = (await buy(C1)).pack;
    const slot = new Date(Date.now() + 6 * 3600_000).toISOString();
    const ord = await pj("/v1/orders", { packId: pack.id, type: "plan", branchId, scheduledAt: slot, idempotencyKey: key() }, C1);
    expect((await post(`/v1/venue/orders/${ord.order.id}/status`, { status: "ready" }, OWNER)).status).toBe(200);
    const cancel = await post(`/v1/orders/${ord.order.id}/cancel`, {}, C1);
    expect(cancel.status).toBe(200);
    const [row] = await q("select status from app.orders where id = $1", [ord.order.id]);
    expect(row.status).toBe("cancelled");
  });

  it("#11: жабық филиалда бас тартқанда да, moveFrom-мен ауыстырғанда да valid_until +7 күнге ұзарады", async () => {
    // 1) Self-cancel
    const p1 = (await buy(C1)).pack;
    const nearExpiry = new Date(Date.now() + 2 * 86_400_000).toISOString();
    await q("update app.packs set valid_until = $2 where id = $1", [p1.id, nearExpiry]);
    const o1 = await pj("/v1/orders", { packId: p1.id, type: "plan", branchId, scheduledAt: new Date(Date.now() + 6 * 3600_000).toISOString(), idempotencyKey: key() }, C1);
    await post(`/v1/venue/${venueId}/branches/${branchId}/close`, { for: "tomorrow", reason: "Жөндеу" }, OWNER);
    const c1 = await post(`/v1/orders/${o1.order.id}/cancel`, {}, C1);
    expect(c1.status).toBe(200);
    const [pk1] = await q("select valid_until from app.packs where id = $1", [p1.id]);
    expect(new Date(pk1.valid_until).getTime()).toBeGreaterThan(Date.now() + 6.5 * 86_400_000);
    await post(`/v1/venue/${venueId}/branches/${branchId}/open`, {}, OWNER);

    // 2) moveFrom ауыстыру
    const p2 = (await buy(C1)).pack;
    await q("update app.packs set valid_until = $2 where id = $1", [p2.id, nearExpiry]);
    const o2 = await pj("/v1/orders", { packId: p2.id, type: "plan", branchId, scheduledAt: new Date(Date.now() + 6 * 3600_000).toISOString(), idempotencyKey: key() }, C1);
    await post(`/v1/venue/${venueId}/branches/${branchId}/close`, { for: "tomorrow", reason: "Жарық жоқ" }, OWNER);
    try {
      const newSlot = new Date(Date.now() + 4 * 86_400_000).toISOString();
      const mv = await pj("/v1/orders", { packId: p2.id, type: "plan", branchId, scheduledAt: newSlot, moveFrom: o2.order.id, idempotencyKey: key() }, C1);
      expect(mv.ok).toBe(true);
      const [pk2] = await q("select valid_until from app.packs where id = $1", [p2.id]);
      expect(new Date(pk2.valid_until).getTime()).toBeGreaterThan(Date.now() + 6.5 * 86_400_000);
    } finally {
      await post(`/v1/venue/${venueId}/branches/${branchId}/open`, {}, OWNER);
    }
  });

  it("#12 (Option A): уақытша жабу → қайта ашу UI белгісін алады, хабарлама жібереді, бірақ келмесе failed қылып бірлікті қайтарады", async () => {
    const p = (await buy(C1)).pack;
    const slot = new Date(Date.now() + 3 * 3600_000).toISOString();
    const oPlan = await pj("/v1/orders", { packId: p.id, type: "plan", branchId, scheduledAt: slot, idempotencyKey: key() }, C1);
    const oNow = await pj("/v1/orders", { packId: p.id, type: "now", branchId, idempotencyKey: key() }, C1);
    expect(oPlan.ok && oNow.ok).toBe(true);
    // Кассир now тапсырысын accepted қойды
    await post(`/v1/venue/orders/${oNow.order.id}/status`, { status: "accepted" }, OWNER);

    sent.length = 0;
    await post(`/v1/venue/${venueId}/branches/${branchId}/close`, { for: "tomorrow", reason: "Су жоқ" }, OWNER);
    expect(await isClosedPlan(dbh.db, oPlan.order.id)).toBe(true);
    expect(await isEverClosed(dbh.db, oPlan.order.id)).toBe(true);
    expect(await isClosedPlan(dbh.db, oNow.order.id)).toBe(true);
    expect(sent.some((m) => m.text.includes("жабылды") || m.text.includes("жабық болады"))).toBe(true);

    // Қайта ашамыз
    sent.length = 0;
    await post(`/v1/venue/${venueId}/branches/${branchId}/open`, {}, OWNER);
    expect(await isClosedPlan(dbh.db, oPlan.order.id)).toBe(false);
    expect(await isEverClosed(dbh.db, oPlan.order.id)).toBe(true); // тарихи белгі САҚТАЛДЫ!
    expect(sent.some((m) => m.text.includes("қайта ашылды"))).toBe(true);

    // 47-құжат №12 (A нұсқасы): тарихи белгі (pclosed_ever) бар болғандықтан, қайта ашылса да UI-да тегін бас тарту/ауыстыру қосулы қалады
    const list = await (await get("/v1/orders", C1)).json();
    expect(list.orders.find((x: { id: string }) => x.id === oPlan.order.id)?.closed).toBe(true);
    expect(list.orders.find((x: { id: string }) => x.id === oNow.order.id)?.closed).toBe(true);

    // Уақыты өтіп кеткендей жылжытамыз: кассир missed қоя алмайды, ал closeStaleOrders failed (бірлік қайтады) қылады
    await q("update app.orders set scheduled_at = now() - interval '26 hours' where id = $1", [oPlan.order.id]);
    const missRes = await post(`/v1/venue/orders/${oPlan.order.id}/status`, { status: "missed" }, OWNER);
    expect(missRes.status).toBe(409);

    await closeStaleOrders(dbh.db, cfg);
    const [afterPlan] = await q("select status from app.orders where id = $1", [oPlan.order.id]);
    expect(afterPlan.status).toBe("failed");
  });

  it("#13: жабылуға 10 мин қалғанда now тапсырыс бұғатталады, ал /v1/redeem (касса QR) өтеді", async () => {
    const almatyNow = new Date(Date.now() + 5 * 3600_000);
    const nowMin = almatyNow.getUTCHours() * 60 + almatyNow.getUTCMinutes();
    const closeMin = (nowMin + 10) % (24 * 60);
    const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const openMin = (nowMin + 24 * 60 - 60) % (24 * 60);
    const closingSoonHours = { days: Array.from({ length: 7 }, () => ({ on: true, open: fmt(openMin), close: fmt(closeMin) })) };
    await q("update app.branches set hours = $2::jsonb where id = $1", [branchId, JSON.stringify(closingSoonHours)]);

    const p = (await buy(C1)).pack;
    const brs = await (await get(`/v1/packs/${p.id}/branches`, C1)).json();
    const b0 = brs.branches.find((x: { id: string }) => x.id === branchId);
    expect(b0.open).toBe(true);
    expect(b0.orderOpen).toBe(false);

    const ordRes = await post("/v1/orders", { packId: p.id, type: "now", branchId, idempotencyKey: key() }, C1);
    expect(ordRes.status).toBe(409);

    const rdRes = await pj("/v1/redeem", { packId: p.id, qr: makeDynamicQr(signKey(cfg), branchId, 1).payload, units: 1, idempotencyKey: key() }, C1);
    expect(rdRes.ok).toBe(true);

    await q("update app.branches set hours = $2::jsonb where id = $1", [branchId, JSON.stringify(openHours())]);
  });

  it("#14: QR 4 таңбалы код ротациясынан кейін ескі код 15с ішінде өтеді, 16с соң өтпейді", async () => {
    const made = await pj("/v1/venue/qr", { branchId, offerId, units: 1, extra: 0 }, OWNER);
    const oldCode = made.session.code as string;
    const sid = made.session.id as string;
    // codeExp өткізіп, GET арқылы ротациялаймыз
    await q("update app.qr_sessions set code_exp = now() - interval '2 seconds' where id = $1", [sid]);
    const rot = await (await get(`/v1/venue/qr/${sid}`, OWNER)).json();
    expect(rot.code).not.toBe(oldCode);

    // 15с ішінде ескі код жұмыс істейді
    const okOld = await post("/v1/qr/code", { code: oldCode }, C1);
    expect(okOld.status).toBe(200);
    // Жаңа код та жұмыс істейді
    const okNew = await post("/v1/qr/code", { code: rot.code }, C1);
    expect(okNew.status).toBe(200);

    // 16с өткен соң ескі код жарамайды
    await q("update app.qr_sessions set prev_code_exp = now() - interval '16 seconds' where id = $1", [sid]);
    const expiredOld = await post("/v1/qr/code", { code: oldCode }, C1);
    expect(expiredOld.status).toBe(404);
  });

  it("#15: iiko (a) CookingStarted->accepted & бас тарту бұғатталады, (b) Cancelled->failed+қайтады, (c) error дабылы, (d) /disconnect тазалау", async () => {
    // iiko қосамыз
    const fakeFetch = (async (url: string, init: RequestInit = {}) => {
      const path = new globalThis.URL(url).pathname;
      const body = init.body ? JSON.parse(String(init.body)) : {};
      const json = (s: number, b: object) => new Response(JSON.stringify(b), { status: s });
      if (path === "/api/v2/access_token") return json(200, { token: "tok" });
      if (path === "/api/1/organizations") return json(200, { organizations: [{ id: ORG, name: "Org" }] });
      if (path === "/api/1/payment_types") return json(200, { paymentTypes: [{ id: PT, name: "Medeo", paymentTypeKind: "Card", isDeleted: false, printCheque: false, paymentProcessingType: "External" }] });
      if (path === "/api/1/webhooks/update_settings") return json(200, { ok: true });
      if (path === "/api/1/deliveries/create") return json(200, { orderInfo: { id: body.order.id, creationStatus: "Success", order: { status: "Unconfirmed" } } });
      if (path === "/api/1/deliveries/cancel") return json(200, {});
      return json(404, {});
    }) as unknown as typeof fetch;
    vi.stubGlobal("fetch", fakeFetch);

    await post(`/v1/venue/${venueId}/iiko/key`, { apiKey: "test-iiko-key-12345678" }, OWNER);
    await post(`/v1/venue/${venueId}/iiko/settings`, {
      organizationId: ORG, paymentTypeId: PT, paymentTypeKind: "Card", enabled: true,
      branches: [{ branchId, terminalGroupId: TG }],
      offers: [{ offerId, productId: PROD, sizeId: null }],
    }, OWNER);

    const p = (await buy(C1)).pack;
    const o1 = await pj("/v1/orders", { packId: p.id, type: "now", branchId, idempotencyKey: key() }, C1);
    const [ik1] = await q("select id from app.iiko_orders where kind = 'order' and ref_id = $1", [o1.order.id]);
    const notify = makeNotifier(dbh.db, async (m) => { sent.push(m); }, { adminIds: String(ADMIN) });

    // (a) Unconfirmed → sent қалады; CookingStarted → accepted болады, бас тарту бұғатталады
    await iikoWebhook(dbh.db, venueId, { eventType: "DeliveryOrderUpdate", eventInfo: { id: ik1.id, creationStatus: "Success", order: { status: "Unconfirmed" } } }, notify);
    expect((await q("select status from app.orders where id = $1", [o1.order.id]))[0].status).toBe("sent");
    await iikoWebhook(dbh.db, venueId, { eventType: "DeliveryOrderUpdate", eventInfo: { id: ik1.id, creationStatus: "Success", order: { status: "CookingStarted" } } }, notify);
    expect((await q("select status from app.orders where id = $1", [o1.order.id]))[0].status).toBe("accepted");
    expect((await post(`/v1/orders/${o1.order.id}/cancel`, {}, C1)).status).toBe(409);

    // (b) Cancelled → failed + бірлік қайтады
    await iikoWebhook(dbh.db, venueId, { eventType: "DeliveryOrderUpdate", eventInfo: { id: ik1.id, creationStatus: "Success", order: { status: "Cancelled" } } }, notify);
    expect((await q("select status from app.orders where id = $1", [o1.order.id]))[0].status).toBe("failed");

    // (c) Error → iikoError дабылы
    sent.length = 0;
    const o2 = await pj("/v1/orders", { packId: p.id, type: "now", branchId, idempotencyKey: key() }, C1);
    const [ik2] = await q("select id from app.iiko_orders where kind = 'order' and ref_id = $1", [o2.order.id]);
    await iikoWebhook(dbh.db, venueId, { eventType: "DeliveryOrderError", eventInfo: { id: ik2.id, creationStatus: "Error", errorInfo: { message: "stop list" } } }, notify);
    expect(sent.some((m) => m.text.includes("iiko"))).toBe(true);

    // 24h stuck Unconfirmed → closeStaleOrders failed қылады
    const o3 = await pj("/v1/orders", { packId: p.id, type: "now", branchId, idempotencyKey: key() }, C1);
    await q("update app.orders set status = 'accepted', created_at = now() - interval '26 hours' where id = $1", [o3.order.id]);
    await q("insert into app.iiko_orders (venue_id, kind, ref_id, status, iiko_status) values ($1, 'order', $2, 'created', 'Unconfirmed') on conflict (kind, ref_id) do update set status = 'created', iiko_status = 'Unconfirmed'", [venueId, o3.order.id]);
    await closeStaleOrders(dbh.db, cfg);
    expect((await q("select status from app.orders where id = $1", [o3.order.id]))[0].status).toBe("failed");

    // (d) /disconnect тазалау — kickIiko жарысына түспеу үшін бөлек кезек жолын қоямыз
    const fakeRef = randomUUID();
    await q("insert into app.iiko_orders (venue_id, kind, ref_id, status, next_at) values ($1, 'order', $2, 'queued', now() + interval '10 minutes')", [venueId, fakeRef]);
    await post(`/v1/venue/${venueId}/iiko/disconnect`, {}, OWNER);
    expect((await q("select 1 from app.venue_iiko where venue_id = $1", [venueId])).length).toBe(0);
    expect((await q("select iiko_terminal_group_id from app.branches where id = $1", [branchId]))[0].iiko_terminal_group_id).toBeNull();
    expect((await q("select iiko_product_id, iiko_size_id from app.offers where id = $1", [offerId]))[0]).toEqual({ iiko_product_id: null, iiko_size_id: null });
    expect((await q("select status, last_error from app.iiko_orders where kind = 'order' and ref_id = $1", [fakeRef]))[0]).toEqual({ status: "skipped", last_error: "disconnected" });
    void iikoTick;
  });

  it("#16: стикер мен /qr/resolve белсенді емес/жабық мекемеде өтпейді (paused өтеді), бұзық MDQ2 → 400", async () => {
    const badDyn = makeDynamicQr("wrong-signing-key-for-test-123456", branchId, 1).payload;
    const badRes = await post("/v1/qr/resolve", { qr: badDyn }, C1);
    expect(badRes.status).toBe(400);
    expect((await badRes.json()).error).toBe("bad_qr");

    // Paused → жұмыс істей береді (1-кезең ережесі)
    await q("update app.venues set status = 'paused' where id = $1", [venueId]);
    const stPaused = await app.request(`/b/${stickerCode}`, { redirect: "manual" });
    expect(stPaused.headers.get("location")).toContain(`b_${stickerCode}`);
    const qrPaused = await post("/v1/qr/resolve", { qr: `https://api.medeo.test/b/${stickerCode}` }, C1);
    expect(qrPaused.status).toBe(200);

    // Closed → стикер басты /app-ке, resolve → 404
    await q("update app.venues set status = 'closed' where id = $1", [venueId]);
    const stClosed = await app.request(`/b/${stickerCode}`, { redirect: "manual" });
    expect(stClosed.headers.get("location")).not.toContain(`b_${stickerCode}`);
    const qrClosed = await post("/v1/qr/resolve", { qr: `https://api.medeo.test/b/${stickerCode}` }, C1);
    expect(qrClosed.status).toBe(404);
    await q("update app.venues set status = 'active' where id = $1", [venueId]);

    // Уақытша жабық филиал → resolve 409 branch_closed
    await post(`/v1/venue/${venueId}/branches/${branchId}/close`, { for: "1h", reason: "Үзіліс" }, OWNER);
    const qrBrClosed = await post("/v1/qr/resolve", { qr: `https://api.medeo.test/b/${stickerCode}` }, C1);
    expect(qrBrClosed.status).toBe(409);
    expect((await qrBrClosed.json()).error).toBe("branch_closed");
    await post(`/v1/venue/${venueId}/branches/${branchId}/open`, {}, OWNER);

    void otherOfferId;
  });
});
