// 48-құжат, Санат 3 (AUD-019–AUD-027) және Санат 4 (AUD-028–AUD-043) регрессиялық тесттері
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { receiptPdf } from "../../src/receipt/pdf.js";
import { openSeedBranches } from "../helpers.js";

const DB_URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const ADMIN_TG = 993001;
const OWNER_TG = 993002;
const CLIENT_TG = 993003;
const ADMIN_PIN = "482913";
const d = DB_URL ? describe : describe.skip;

describe("AUD-019 · PDF чек статусы (pure)", () => {
  it("«Бас тартылды» статусына сары/күңгірт белгі қояды (жасыл емес)", async () => {
    const base = {
      no: "MD-1001", total: 1000, title: "Қолданылды", dateLocal: "2026-12-30 12:00", kind: "use",
      seller: { name: "Coffee", address: "Абай 1", bin: null },
      item: { title: "Латте", units: 1, unitName: "кесе", pricePerUnit: 1000 },
      verifyUrl: "https://medeo.kz/r/MD-1001",
    };
    const okPdf = await receiptPdf({ ...base, status: "Өтті" });
    const revPdf = await receiptPdf({ ...base, no: "MD-1002", status: "Бас тартылды" });
    expect(okPdf.length).toBeGreaterThan(500);
    expect(revPdf.length).toBeGreaterThan(500);
    expect(revPdf.equals(okPdf)).toBe(false);
  });
});

d("AUD-019–AUD-043 · Санат 3 және 4 интеграциялық тесттері", () => {
  const cfg = loadConfig({
    DATABASE_URL: DB_URL,
    BOT_TOKEN: TOKEN,
    DB_SSL: "disable",
    NODE_ENV: "test",
    ADMIN_IDS: String(ADMIN_TG),
    IIKO_APP_ID: "test-iiko-app",
    IIKO_CLIENT_SECRET: "test-iiko-secret",
  });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let adminTok = "";
  let venueId = "";
  let branchId = "";
  let offerId = "";
  let ownerUserId = "";
  let clientUserId = "";
  let packId = "";

  const tma = (tgId: number, firstName = "Тест") => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: tgId, first_name: firstName }) }, TOKEN),
    "Content-Type": "application/json",
  });
  const req = (method: string, path: string, tgId: number, body?: unknown, extra: Record<string, string> = {}) =>
    app.request(path, { method, headers: { ...tma(tgId), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
  const admReq = (method: string, path: string, body?: unknown) =>
    req(method, path, ADMIN_TG, body, { "X-Admin-Token": adminTok });

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: DB_URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(DB_URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    await openSeedBranches(dbh.pool);
    app = createApp(cfg, dbh.db);

    const pinRes = await req("POST", "/v1/admin/pin", ADMIN_TG, { pin: ADMIN_PIN, setup: true });
    expect(pinRes.status).toBe(200);
    adminTok = ((await pinRes.json()) as { token: string }).token;

    const { rows: [o] } = await dbh.pool.query<{ id: string; venue_id: string }>(`select id, venue_id from app.offers where status = 'active' limit 1`);
    offerId = o.id;
    venueId = o.venue_id;
    const { rows: [b] } = await dbh.pool.query<{ id: string }>(`select id from app.branches where venue_id = $1 limit 1`, [venueId]);
    branchId = b.id;

    await req("GET", "/v1/me", OWNER_TG);
    await req("GET", "/v1/me", CLIENT_TG);
    const { rows: [ou] } = await dbh.pool.query<{ id: string }>(`select id from app.users where telegram_id = $1`, [OWNER_TG]);
    const { rows: [cu] } = await dbh.pool.query<{ id: string }>(`select id from app.users where telegram_id = $1`, [CLIENT_TG]);
    ownerUserId = ou.id;
    clientUserId = cu.id;
    await dbh.pool.query(
      `insert into app.venue_staff (venue_id, user_id, role, status) values ($1, $2, 'owner', 'active') on conflict do nothing`,
      [venueId, ownerUserId],
    );

    const pRes = await dbh.pool.query<{ id: string }>(
      `insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status, source)
       values ($1, $2, 10, 10, 10000, now() + interval '30 days', 'active', 'purchase') returning id`,
      [clientUserId, offerId],
    );
    packId = pRes.rows[0].id;
  });

  afterAll(async () => { await dbh?.pool.end(); });

  it("AUD-026: complaintHours /v1/app/config, /v1/venue/me және /v1/admin/complaints жауаптарында қайтады", async () => {
    const ch = await admReq("POST", "/v1/admin/settings", { key: "complaintHours", value: 48, pin: ADMIN_PIN });
    expect(ch.status).toBe(200);

    const cfgRes = await app.request("/v1/app/config");
    expect(cfgRes.status).toBe(200);
    expect((await cfgRes.json()).complaintHours).toBe(48);

    const vme = await req("GET", "/v1/venue/me", OWNER_TG);
    expect(vme.status).toBe(200);
    expect((await vme.json()).complaintHours).toBe(48);

    const ac = await admReq("GET", "/v1/admin/complaints?tab=new");
    expect(ac.status).toBe(200);
    expect((await ac.json()).complaintHours).toBe(48);

    await admReq("POST", "/v1/admin/settings", { key: "complaintHours", value: 24, pin: ADMIN_PIN });
  });

  it("AUD-019 & AUD-022: шағым қайтаруында чек «Бас тартылды» болады және pack_events redemptionId сақтайды", async () => {
    const rId = randomUUID();
    await dbh.pool.query(
      `insert into app.redemptions (id, pack_id, branch_id, units, amount, fee_pct, created_at)
       values ($1, $2, $3, 1, 1000, 10, now())`,
      [rId, packId, branchId],
    );
    await dbh.pool.query(
      `insert into app.receipts (kind, user_id, pack_id, venue_id, total, public, internal)
       values ('use', $1, $2, $3, 1000, $4::jsonb, $5::jsonb)`,
      [clientUserId, packId, venueId, JSON.stringify({ status: "Өтті", title: "Қолданылды" }), JSON.stringify({ redemptionId: rId, status: { current: "done", history: [] } })],
    );
    await dbh.pool.query(`update app.packs set units_left = units_left - 1 where id = $1`, [packId]);

    const cRes = await req("POST", "/v1/complaints", CLIENT_TG, { packId, reason: "bad_quality", text: "Суық болды" });
    expect(cRes.status).toBe(200);
    const cJson = await cRes.json() as { complaint: { id: string }; complaintHours: number };
    expect(cJson.complaintHours).toBe(24);

    const dec = await req("POST", `/v1/venue/${venueId}/complaints/${cJson.complaint.id}/resolve`, OWNER_TG, { action: "refund", reply: "Кешіріңіз" });
    expect(dec.status).toBe(200);

    const { rows: [rc] } = await dbh.pool.query<{ public: { status?: string } }>(`select public from app.receipts where internal->>'redemptionId' = $1`, [rId]);
    expect(rc.public.status).toBe("Бас тартылды");

    const evRes = await req("GET", `/v1/packs/${packId}/events`, CLIENT_TG);
    expect(evRes.status).toBe(200);
    const evs = (await evRes.json()).events as { type: string; ref: string | null }[];
    expect(evs.some((e) => typeof e.ref === "string" && e.ref.startsWith("r"))).toBe(true);
  });

  it("AUD-029: refunding күйіндегі пакетке шағымнан бірлік қайтару 409 pack_refunding береді", async () => {
    const rId = randomUUID();
    const pRef = (await dbh.pool.query<{ id: string }>(
      `insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status, source)
       values ($1, $2, 5, 4, 5000, now() + interval '30 days', 'refunding', 'purchase') returning id`,
      [clientUserId, offerId],
    )).rows[0].id;
    await dbh.pool.query(
      `insert into app.redemptions (id, pack_id, branch_id, units, amount, fee_pct, created_at)
       values ($1, $2, $3, 1, 1000, 10, now())`,
      [rId, pRef, branchId],
    );
    const compId = (await dbh.pool.query<{ id: string }>(
      `insert into app.complaints (user_id, pack_id, venue_id, redemption_id, reason, text, status)
       values ($1, $2, $3, $4, 'not_received', 'Бермеді', 'new') returning id`,
      [clientUserId, pRef, venueId, rId],
    )).rows[0].id;

    const vDec = await req("POST", `/v1/venue/${venueId}/complaints/${compId}/resolve`, OWNER_TG, { action: "refund", reply: "ok" });
    expect(vDec.status).toBe(409);
    expect((await vDec.json()).error).toBe("pack_refunding");

    const aDec = await admReq("POST", `/v1/admin/complaints/${compId}/decide`, { side: "partial", reply: "Жартылай шешім" });
    expect(aDec.status).toBe(409);
    expect((await aDec.json()).error).toBe("pack_refunding");
  });

  it("AUD-020: мекеме closed болса /packs/:id/branches venueClosed=true қайтарады", async () => {
    await dbh.pool.query(`update app.venues set status = 'closed' where id = $1`, [venueId]);
    try {
      const res = await req("GET", `/v1/packs/${packId}/branches`, CLIENT_TG);
      expect(res.status).toBe(200);
      const body = await res.json() as { venueClosed: boolean; branches: { open: boolean; venueClosed?: boolean }[] };
      expect(body.venueClosed).toBe(true);
      expect(body.branches.length).toBeGreaterThan(0);
      expect(body.branches.every((b) => b.open === false && b.venueClosed === true)).toBe(true);
    } finally {
      await dbh.pool.query(`update app.venues set status = 'active' where id = $1`, [venueId]);
    }
  });

  it("AUD-023: кестесіз филиал /catalog/map-та open: false болады", async () => {
    const bNoHours = (await dbh.pool.query<{ id: string }>(
      `insert into app.branches (venue_id, address, lat, lng, active, is_247, hours)
       values ($1, 'Кестесіз көше 1', 43.2389, 76.8897, true, false, null) returning id`,
      [venueId],
    )).rows[0].id;
    try {
      const res = await app.request("/v1/catalog/map?minLat=43&maxLat=44&minLng=76&maxLng=77");
      expect(res.status).toBe(200);
      const pins = (await res.json()).pins as { branchId: string; open: boolean }[];
      const pin = pins.find((p) => p.branchId === bNoHours);
      expect(pin).toBeDefined();
      expect(pin!.open).toBe(false);
    } finally {
      await dbh.pool.query(`delete from app.branches where id = $1`, [bNoHours]);
    }
  });

  it("AUD-027: тапсырысты кодпен растағанда чек статусы «Берілді» болады", async () => {
    const oId = randomUUID();
    const code = "7412";
    await dbh.pool.query(
      `insert into app.orders (id, type, pack_id, user_id, branch_id, status, code, amount, fee_pct, created_at)
       values ($1, 'now', $2, $3, $4, 'ready', $5, 1000, 10, now())`,
      [oId, packId, clientUserId, branchId, code],
    );
    await dbh.pool.query(
      `insert into app.receipts (kind, user_id, pack_id, venue_id, total, public, internal)
       values ('order', $1, $2, $3, 1000, $4::jsonb, $5::jsonb)`,
      [clientUserId, packId, venueId, JSON.stringify({ status: "Дайын", title: "Тапсырыс" }), JSON.stringify({ orderId: oId, status: { current: "ready", history: [] } })],
    );
    const vRes = await req("POST", "/v1/venue/orders/verify", OWNER_TG, { code, venueId });
    expect(vRes.status).toBe(200);
    const { rows: [rc] } = await dbh.pool.query<{ public: { status?: string } }>(`select public from app.receipts where internal->>'orderId' = $1`, [oId]);
    expect(rc.public.status).toBe("Берілді");
  });

  it("AUD-028: параллель өтінім бекіту (approve) тек біреуін өткізіп, екіншісіне 409 береді", async () => {
    const appId = (await dbh.pool.query<{ id: string }>(
      `insert into app.venue_applications (user_id, status, data, submitted_at)
       values ($1, 'review', $2::jsonb, now()) returning id`,
      [ownerUserId, JSON.stringify({
        name: "Race Coffee", kind: "coffee", city: "Алматы", form: "ip",
        legalName: "ИП Race", bin: "990101300123", iban: "KZ86125KZT5004100100",
        branches: [{ address: "Абай 100", lat: 43.24, lng: 76.9, is247: true }],
        offer: { title: "Эспрессо", regularUnitPrice: 1000, validDays: 30, sizes: [{ units: 5, price: 4000 }] },
      })],
    )).rows[0].id;

    const [r1, r2] = await Promise.all([
      admReq("POST", `/v1/admin/applications/${appId}/approve`, { override: true, reason: "Тест race" }),
      admReq("POST", `/v1/admin/applications/${appId}/approve`, { override: true, reason: "Тест race" }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
  });

  it("AUD-032: жалғыз негізгі алушыдан isMain алып тастау 409 main_required береді", async () => {
    const p1 = await admReq("POST", `/v1/admin/venues/${venueId}/payees`, {
      legalName: "ТОО Негізгі", isMain: true, branchIds: [], pin: ADMIN_PIN,
    });
    expect(p1.status).toBe(200);
    const { id: pid } = await p1.json() as { id: string };

    const dropMain = await admReq("POST", `/v1/admin/venues/${venueId}/payees`, {
      id: pid, legalName: "ТОО Негізгі", isMain: false, branchIds: [], pin: ADMIN_PIN,
    });
    expect(dropMain.status).toBe(409);
    expect((await dropMain.json()).error).toBe("main_required");
  });

  it("AUD-034: бос branches массиві 400 branch_required береді, ал paused ұсыныс филиалды өшіруді бұғаттайды", async () => {
    const b2 = (await dbh.pool.query<{ id: string }>(
      `insert into app.branches (venue_id, address, active, is_247) values ($1, 'Екінші көше 2', true, true) returning id`,
      [venueId],
    )).rows[0].id;
    const badOffer = await req("POST", `/v1/venue/${venueId}/offers`, OWNER_TG, {
      title: "Бос филиал", regularUnitPrice: 1000, validDays: 30, sizes: [{ units: 5, price: 4000 }],
      rules: { preorder: true, branches: [] }, publish: false,
    });
    expect(badOffer.status).toBe(400);
    expect((await badOffer.json()).error).toBe("branch_required");

    const pausedId = (await dbh.pool.query<{ id: string }>(
      `insert into app.offers (venue_id, slug, title, kind, unit_name, units, price, regular_unit_price, valid_days, status, rules, sizes)
       values ($1, $2, 'Паузадағы', 'coffee', 'кесе', 5, 4000, 1000, 30, 'paused', $3::jsonb, '[{"units":5,"price":4000}]'::jsonb) returning id`,
      [venueId, "paused-" + randomUUID().slice(0, 8), JSON.stringify({ branches: [b2] })],
    )).rows[0].id;

    const rm = await req("POST", `/v1/venue/${venueId}/branches/${b2}/remove`, OWNER_TG, {});
    expect(rm.status).toBe(409);
    expect((await rm.json()).error).toBe("branch_has_exclusive_offers");

    await dbh.pool.query(`delete from app.offers where id = $1`, [pausedId]);
    await dbh.pool.query(`delete from app.branches where id = $1`, [b2]);
  });

  it("AUD-036: бөтен branchId шақыруда 404, қате ?branch= 400, қате iiko venueId 404 (500 емес)", async () => {
    const inv = await req("POST", `/v1/venue/${venueId}/invites`, OWNER_TG, { role: "cashier", branchId: randomUUID() });
    expect(inv.status).toBe(404);

    const dashBad = await req("GET", `/v1/venue/${venueId}/dashboard?branch=not-a-uuid`, OWNER_TG);
    expect(dashBad.status).toBe(400);

    const iikoBad = await req("GET", "/v1/venue/not-a-uuid/iiko", OWNER_TG);
    expect(iikoBad.status).toBe(404);
  });

  it("AUD-030 & AUD-033: есеп period=all 12 ай және 7 ай бұрынғыны қосады; 505 қолдану dashboard-та қиылмайды", async () => {
    const vBig = (await dbh.pool.query<{ id: string }>(
      `insert into app.venues (slug, name, kind, city, status) values ($1, 'Big Venue', 'coffee', 'Алматы', 'active') returning id`,
      ["big-" + randomUUID().slice(0, 8)],
    )).rows[0].id;
    const bBig = (await dbh.pool.query<{ id: string }>(
      `insert into app.branches (venue_id, address, active, is_247) values ($1, 'Үлкен 1', true, true) returning id`,
      [vBig],
    )).rows[0].id;
    const oBig = (await dbh.pool.query<{ id: string }>(
      `insert into app.offers (venue_id, slug, title, kind, unit_name, units, price, regular_unit_price, valid_days, status, sizes)
       values ($1, $2, 'Үлкен Латте', 'coffee', 'кесе', 5, 4000, 1000, 30, 'active', '[{"units":5,"price":4000}]'::jsonb) returning id`,
      [vBig, "big-o-" + randomUUID().slice(0, 8)],
    )).rows[0].id;
    const pBig = (await dbh.pool.query<{ id: string }>(
      `insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status, source)
       values ($1, $2, 1000, 490, 500000, now() + interval '365 days', 'active', 'purchase') returning id`,
      [clientUserId, oBig],
    )).rows[0].id;
    await dbh.pool.query(
      `insert into app.venue_staff (venue_id, user_id, role, status) values ($1, $2, 'owner', 'active')`,
      [vBig, ownerUserId],
    );
    // 505 бүгінгі қолдану (amount=100, fee_pct=10 → мекемеге 90 ₸) + 1 7 ай бұрынғы қолдану
    await dbh.pool.query(
      `insert into app.redemptions (pack_id, branch_id, cashier_id, units, amount, fee_pct, created_at)
       select $1, $2, $3, 1, 100, 10, now() from generate_series(1, 505)`,
      [pBig, bBig, ownerUserId],
    );
    await dbh.pool.query(
      `insert into app.redemptions (pack_id, branch_id, cashier_id, units, amount, fee_pct, created_at)
       values ($1, $2, $3, 1, 100, 10, now() - interval '210 days')`,
      [pBig, bBig, ownerUserId],
    );

    const dash = await req("GET", `/v1/venue/${vBig}/dashboard`, OWNER_TG);
    expect(dash.status).toBe(200);
    const dj = (await dash.json()).dashboard as { today: number; total: number };
    expect(dj.today).toBe(505);
    expect(dj.total).toBe(506);

    const st = await req("GET", `/v1/venue/${vBig}/staff/${ownerUserId}`, OWNER_TG);
    expect(st.status).toBe(200);
    const sj = (await st.json()).staff as { today: { count: number } };
    expect(sj.today.count).toBe(505);

    const rep = await req("GET", `/v1/venue/${vBig}/report?period=all`, OWNER_TG);
    expect(rep.status).toBe(200);
    const rj = (await rep.json()).report as { total: number; money: { earned: number }; bars: unknown[] };
    expect(rj.bars).toHaveLength(12);
    expect(rj.total).toBe(rj.money.earned);
    expect(rj.total).toBe(506 * 90);
  });

  it("AUD-031, AUD-037, AUD-042 & AUD-043: admin offers/:id, photo-reviews auto-pause, offPeakMaxDiscount және /admin/log?venue=", async () => {
    const oMulti = (await dbh.pool.query<{ id: string }>(
      `insert into app.offers (venue_id, slug, title, title_ru, title_en, kind, unit_name, units, price, regular_unit_price, valid_days, status, photos, sizes)
       values ($1, $2, 'Капучино', 'Капучино', 'Cappuccino', 'coffee', 'кесе', 5, 4000, 1000, 30, 'review', array['https://example.com/p1.webp'],
       '[{"units":5,"price":4000},{"units":10,"price":9500}]'::jsonb) returning id`,
      [venueId, "multi-" + randomUUID().slice(0, 8)],
    )).rows[0].id;
    const oRes = await admReq("GET", `/v1/admin/offers/${oMulti}`);
    expect(oRes.status).toBe(200);
    const oj = (await oRes.json()).offer as { client: { titleEn: string | null }; venueBranches: unknown[]; checks: { t: string; s: string }[] };
    expect(oj.client.titleEn).toBe("Cappuccino");
    expect(oj.venueBranches.length).toBeGreaterThan(0);
    expect(oj.checks.find((c) => c.t.includes("10%"))?.s).toBe("fail");

    const photoUrl = `https://example.com/audit37-${randomUUID().slice(0, 8)}.webp`;
    const oPhoto = (await dbh.pool.query<{ id: string }>(
      `insert into app.offers (venue_id, slug, title, kind, unit_name, units, price, regular_unit_price, valid_days, status, photos, sizes)
       values ($1, $2, 'Бір фотолы', 'coffee', 'кесе', 5, 4000, 1000, 30, 'active', array[$3], '[{"units":5,"price":4000}]'::jsonb) returning id`,
      [venueId, "ph-" + randomUUID().slice(0, 8), photoUrl],
    )).rows[0].id;
    const prId = (await dbh.pool.query<{ id: string }>(
      `insert into app.photo_reviews (venue_id, url, status, codes) values ($1, $2, 'pending', '{}'::text[]) returning id`,
      [venueId, photoUrl],
    )).rows[0].id;
    const prDec = await admReq("POST", `/v1/admin/photo-reviews/${prId}/decide`, { action: "remove" });
    expect(prDec.status).toBe(200);
    expect((await prDec.json()).pausedOffers).toBeGreaterThanOrEqual(1);
    const { rows: [afterPhoto] } = await dbh.pool.query<{ status: string; photos: string[] }>(`select status, photos from app.offers where id = $1`, [oPhoto]);
    expect(afterPhoto.status).toBe("paused");
    expect(afterPhoto.photos).toEqual([]);

    const opBad = await admReq("POST", "/v1/admin/settings", { key: "offPeakMaxDiscount", value: 25, pin: ADMIN_PIN });
    expect(opBad.status).toBe(400);
    const opOk = await admReq("POST", "/v1/admin/settings", { key: "offPeakMaxDiscount", value: 50, pin: ADMIN_PIN });
    expect(opOk.status).toBe(200);
    await admReq("POST", "/v1/admin/settings", { key: "offPeakMaxDiscount", value: 40, pin: ADMIN_PIN });

    const lg = await admReq("GET", `/v1/admin/log?venue=${venueId}`);
    expect(lg.status).toBe(200);
    const logs = (await lg.json()).log as { venueId: string | null }[];
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.every((l) => l.venueId === venueId)).toBe(true);
  });

  it("AUD-035 & AUD-041: insights қайтарылған пакеттерді сатылымнан алып тастайды және тапсырыс қолдануларын қосады", async () => {
    const vIns = (await dbh.pool.query<{ id: string }>(
      `insert into app.venues (slug, name, kind, city, status) values ($1, 'Ins Venue', 'coffee', 'Алматы', 'active') returning id`,
      ["ins-" + randomUUID().slice(0, 8)],
    )).rows[0].id;
    const bIns = (await dbh.pool.query<{ id: string }>(
      `insert into app.branches (venue_id, address, active, is_247) values ($1, 'Инсайт 1', true, true) returning id`,
      [vIns],
    )).rows[0].id;
    const oIns = (await dbh.pool.query<{ id: string }>(
      `insert into app.offers (venue_id, slug, title, kind, unit_name, units, price, regular_unit_price, valid_days, status, sizes)
       values ($1, $2, 'Инсайт Кофе', 'coffee', 'кесе', 5, 4000, 1000, 30, 'active', '[{"units":5,"price":4000}]'::jsonb) returning id`,
      [vIns, "ins-o-" + randomUUID().slice(0, 8)],
    )).rows[0].id;
    await dbh.pool.query(`insert into app.venue_staff (venue_id, user_id, role, status) values ($1, $2, 'owner', 'active')`, [vIns, ownerUserId]);
    const pOk = (await dbh.pool.query<{ id: string }>(
      `insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status, source)
       values ($1, $2, 5, 3, 4000, now() + interval '30 days', 'active', 'purchase') returning id`,
      [clientUserId, oIns],
    )).rows[0].id;
    await dbh.pool.query(
      `insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status, source)
       values ($1, $2, 5, 5, 4000, now() + interval '30 days', 'refunded', 'purchase')`,
      [clientUserId, oIns],
    );
    await dbh.pool.query(
      `insert into app.orders (type, pack_id, user_id, branch_id, status, code, amount, fee_pct, created_at)
       values ('now', $1, $2, $3, 'done', '1111', 800, 10, now()), ('now', $1, $2, $3, 'done', '2222', 800, 10, now())`,
      [pOk, clientUserId, bIns],
    );

    const ins = await req("GET", `/v1/venue/${vIns}/insights`, OWNER_TG);
    expect(ins.status).toBe(200);
    const ij = (await ins.json()).insights as { customers: { repeatRate: number | null }; offers: { id: string; packs: number; uses: number }[] };
    const row = ij.offers.find((x) => x.id === oIns)!;
    expect(row.packs).toBe(1);
    expect(ij.customers.repeatRate).toBe(0);
    expect(row.uses).toBe(2);
  });
});
