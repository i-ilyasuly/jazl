// D-кезең (47-құжат): №19, №20, №21, №24, №25 регрессиялық тестілері
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createSign, generateKeyPairSync, randomUUID } from "node:crypto";
import { createApp } from "../../src/app.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { branchDisplayStatus, branchStatus } from "../../src/core/hours.js";
import { mergeEmptyInto } from "../../src/services/account.js";
import type { Jwk } from "../../src/auth/oidc.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const ADMIN_TG = 990401;
const OWNER_TG = 990402;
const d = URL ? describe : describe.skip;

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...(publicKey.export({ format: "jwk" }) as Jwk), kid: "pd", alg: "RS256", use: "sig" };
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const googleJwt = (sub: string) => {
  const head = b64u({ alg: "RS256", kid: "pd", typ: "JWT" });
  const body = b64u({ iss: "https://accounts.google.com", aud: "g-d.apps", sub, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600, email: `${sub}@gmail.com`, email_verified: true });
  return `${head}.${body}.${createSign("RSA-SHA256").update(`${head}.${body}`).sign(privateKey).toString("base64url")}`;
};
const appleJwt = (sub: string) => {
  const head = b64u({ alg: "RS256", kid: "pd", typ: "JWT" });
  const body = b64u({ iss: "https://appleid.apple.com", aud: "a-d.app", sub, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600, email: `${sub}@privaterelay.appleid.com`, email_verified: "true" });
  return `${head}.${body}.${createSign("RSA-SHA256").update(`${head}.${body}`).sign(privateKey).toString("base64url")}`;
};

describe("D-кезең · hours.ts unit тесті (№21)", () => {
  it("көпкүндік түнгі мереке (21–23 наурыз 18:00–02:00) және кестесіз филиал", () => {
    const hol = [{ name: "Наурыз", from: "2026-03-21", to: "2026-03-23", closed: false, open: "18:00", close: "02:00" }];
    // 2026-03-22 01:00 Almaty = 2026-03-21 20:00 UTC
    const night = new Date("2026-03-21T20:00:00.000Z");
    const b = { is247: false, hours: null, holidays: hol, closedUntil: null };
    expect(branchStatus(b, night)).toMatchObject({ open: true, kind: "holiday", until: "02:00" });
    expect(branchDisplayStatus(b, night)).toMatchObject({ open: true, kind: "holiday", until: "02:00" });

    // Кестесіз филиал: fail-closed (branchStatus және branchDisplayStatus екеуі де жабық: open: false, kind: unknown)
    const noHours = { is247: false, hours: null, holidays: [], closedUntil: null };
    expect(branchStatus(noHours, night)).toMatchObject({ open: false, kind: "unknown" });
    expect(branchDisplayStatus(noHours, night)).toMatchObject({ open: false, kind: "unknown" });
  });
});

d("D-кезең (47-құжат) интеграциялық регрессиялық тестілері", () => {
  const cfg = loadConfig({
    DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", PAYMENTS_MODE: "test",
    ADMIN_IDS: String(ADMIN_TG), GOOGLE_CLIENT_IDS: "g-d.apps", APPLE_CLIENT_IDS: "a-d.app",
  });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let adminToken = "";
  const PIN = "582914";
  const h = (id: number) => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "PD" }) }, TOKEN),
    "Content-Type": "application/json",
  });
  const bearer = (t: string, extra: Record<string, string> = {}) => ({ Authorization: "Bearer " + t, "Content-Type": "application/json", ...extra });
  const admH = () => ({ ...h(ADMIN_TG), "X-Admin-Token": adminToken });
  const q = (text: string, p: unknown[] = []) => dbh.pool.query(text, p).then((r) => r.rows);
  const post = (path: string, body: unknown, headers = h(OWNER_TG)) => app.request(path, { method: "POST", headers, body: JSON.stringify(body) });
  const get = (path: string, headers = h(OWNER_TG)) => app.request(path, { headers });
  const googleLogin = async (sub: string) => {
    const r = await app.request("/v1/auth/google", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: googleJwt(sub), client: { platform: "android", device: sub } }) });
    expect(r.status).toBe(200);
    return r.json();
  };

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    app = createApp(cfg, dbh.db, { auth: { jwks: async () => ({ keys: [jwk] }) } });
    await get("/v1/me", h(ADMIN_TG));
    const pinRes = await post("/v1/admin/pin", { pin: PIN, setup: true }, h(ADMIN_TG));
    adminToken = (await pinRes.json()).token;
    await get("/v1/me", h(OWNER_TG));
  });

  afterAll(async () => { await dbh?.pool.end(); });

  it("№19: admin extend/refund-use күй тексерістері, /price big_off_peak, admin/export CSV sanitize және period", async () => {
    const [{ id: offerId, venue_id: venueId }] = await q("select id, venue_id from app.offers where slug='doner'");
    const [{ id: branchId }] = await q("select id from app.branches where venue_id=$1 and active=true limit 1", [venueId]);
    const ownerId = (await q("select id from app.users where telegram_id=$1", [OWNER_TG]))[0].id as string;
    await q("insert into app.venue_staff (venue_id, user_id, role, status) values ($1,$2,'owner','active') on conflict do nothing", [venueId, ownerId]);

    const cUser = await googleLogin("g-p19-user");
    // 1) refunded және 0 бірлікті пакетке extend -> 409
    const pRef = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,4,4,6000,6000,now()+interval '10 days','refunded','purchase')", [pRef, cUser.user.id, offerId]);
    expect((await post(`/v1/admin/packs/${pRef}/extend`, { days: 7, pin: PIN }, admH())).status).toBe(409);

    const pZero = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,4,0,6000,6000,now()+interval '10 days','active','purchase')", [pZero, cUser.user.id, offerId]);
    expect((await post(`/v1/admin/packs/${pZero}/extend`, { days: 7, pin: PIN }, admH())).status).toBe(409);

    // 2) refund-use: refunded -> 409 pack_closed; expired -> active + valid_until > now + 6d
    const rRef = randomUUID();
    await q("insert into app.redemptions (id, pack_id, branch_id, units, amount, fee_pct, idempotency_key) values ($1,$2,$3,1,1500,10,$4)", [rRef, pRef, branchId, randomUUID()]);
    const refClosed = await post(`/v1/admin/packs/${pRef}/refund-use`, { reason: "test closed", pin: PIN }, admH());
    expect(refClosed.status).toBe(409);
    expect((await refClosed.json()).error).toBe("pack_closed");

    const pExp = randomUUID();
    const rExp = randomUUID();
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,4,2,6000,6000,now()-interval '2 days','expired','purchase')", [pExp, cUser.user.id, offerId]);
    await q("insert into app.redemptions (id, pack_id, branch_id, units, amount, fee_pct, idempotency_key) values ($1,$2,$3,1,1500,10,$4)", [rExp, pExp, branchId, randomUUID()]);
    expect((await post(`/v1/admin/packs/${pExp}/refund-use`, { reason: "expired fix", pin: PIN }, admH())).status).toBe(200);
    const [expAfter] = await q("select status, units_left, valid_until from app.packs where id=$1", [pExp]);
    expect(expAfter.status).toBe("active");
    expect(expAfter.units_left).toBe(3);
    expect(new Date(expAfter.valid_until).getTime()).toBeGreaterThan(Date.now() + 6 * 86400_000);

    // 3) /price big_off_peak: regular=2000, 4 units (8000), price=5800 (-27.5% <= 30%), offPeak 20% -> 4640 (-42% > 40%)
    const opOffer = randomUUID();
    await q("insert into app.offers (id, venue_id, slug, title, unit_name, kind, units, price, regular_unit_price, valid_days, status, rules) values ($1,$2,'op-test','OP · 4 дана','дана','food',4,6400,2000,30,'active',$3::jsonb)", [opOffer, venueId, JSON.stringify({ carry: true, extend: true, preorder: true, branches: null, offPeak: { days: [0, 1, 2, 3, 4], from: "14:00", to: "17:00", pct: 20 } })]);
    const opPrice = await post(`/v1/venue/${venueId}/offers/${opOffer}/price`, { units: 4, price: 5800 }, h(OWNER_TG));
    expect(opPrice.status).toBe(409);
    expect((await opPrice.json()).error).toBe("big_off_peak");

    // 4) admin/export: CSV formula injection ('=1+1) және period сүзгісі (today vs all)
    const evilUser = await googleLogin("g-p19-evil");
    await q("update app.users set first_name='=1+1' where id=$1", [evilUser.user.id]);
    await q("insert into app.payments (user_id, pack_id, provider, amount, method, status, created_at) values ($1,$2,'test',6000,'card','paid',now())", [evilUser.user.id, pExp]);
    // 45 күн бұрынғы қолдану
    await q("insert into app.redemptions (pack_id, branch_id, units, amount, fee_pct, idempotency_key, created_at) values ($1,$2,1,1500,10,$3,now()-interval '45 days')", [pExp, branchId, randomUUID()]);
    const csvAll = await (await get("/v1/admin/export?period=all&parts=payments,settlements", admH())).text();
    const csvToday = await (await get("/v1/admin/export?period=today&parts=settlements", admH())).text();
    expect(csvAll).toContain("'=1+1");
    expect(csvAll).toContain("Мекемелермен есеп · барлығы");
    expect(csvToday).toContain("Мекемелермен есеп · бүгін");
    expect(csvAll).not.toBe(csvToday);
  });

  it("№20: алғашқы аударым from = ең ерте қолдану күні; ішінара аударым қалдығы (remainder)", async () => {
    const vId = randomUUID(), bId = randomUUID(), oId = randomUUID(), pkId = randomUUID();
    const cUser = await googleLogin("g-p20-user");
    await q("insert into app.venues (id, slug, name, kind, city, status) values ($1,'p20-v','P20 Cafe','coffee','karaganda','active')", [vId]);
    await q("insert into app.branches (id, venue_id, address, active, is_247) values ($1,$2,'Абай 20',true,true)", [bId, vId]);
    await q("insert into app.offers (id, venue_id, slug, title, unit_name, kind, units, price, regular_unit_price, valid_days, status) values ($1,$2,'p20-o','Кофе · 4','кофе','coffee',4,4000,1300,30,'active')", [oId, vId]);
    await q("insert into app.packs (id, user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1,$2,$3,4,2,4000,4000,now()+interval '20 days','active','purchase')", [pkId, cUser.user.id, oId]);
    const tenDaysAgo = new Date(Date.now() - 10 * 86400_000);
    const fiveDaysAgo = new Date(Date.now() - 5 * 86400_000);
    await q("insert into app.redemptions (pack_id, branch_id, units, amount, fee_pct, idempotency_key, created_at) values ($1,$2,1,1000,10,$3,$4)", [pkId, bId, randomUUID(), tenDaysAgo]);
    await q("insert into app.redemptions (pack_id, branch_id, units, amount, fee_pct, idempotency_key, created_at) values ($1,$2,1,1000,10,$3,$4)", [pkId, bId, randomUUID(), fiveDaysAgo]);
    const earliestExpected = tenDaysAgo.toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
    const yesterday = new Date(Date.now() - 86400_000).toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });

    const g0 = await (await get(`/v1/admin/venues/${vId}/payouts`, admH())).json();
    expect(g0.suggest.from).toBe(earliestExpected);
    expect(g0.suggest.amount).toBe(1800);
    expect(g0.groups[0].remainder).toBeNull();

    // Ішінара төлем: 1800 орнына 1000 төленді
    const partial = await post(`/v1/admin/venues/${vId}/payouts`, { amount: 1000, from: earliestExpected, to: yesterday, paidAt: yesterday, pin: PIN }, admH());
    expect(partial.status).toBe(200);
    // Қалыпты қайта аударым -> 409 overlap
    expect((await post(`/v1/admin/venues/${vId}/payouts`, { amount: 800, from: earliestExpected, to: yesterday, paidAt: yesterday, pin: PIN }, admH())).status).toBe(409);

    const g1 = await (await get(`/v1/admin/venues/${vId}/payouts`, admH())).json();
    expect(g1.groups[0].remainder).toMatchObject({ from: earliestExpected, to: yesterday, amount: 800 });

    // Қалдықтан көп сома -> 409 exceeds_due
    const tooMuch = await post(`/v1/admin/venues/${vId}/payouts`, { amount: 900, from: earliestExpected, to: yesterday, paidAt: yesterday, remainder: true, pin: PIN }, admH());
    expect(tooMuch.status).toBe(409);
    expect((await tooMuch.json()).error).toBe("exceeds_due");

    // Дұрыс қалдық -> 200
    expect((await post(`/v1/admin/venues/${vId}/payouts`, { amount: 800, from: earliestExpected, to: yesterday, paidAt: yesterday, remainder: true, pin: PIN }, admH())).status).toBe(200);
    // Енді қарыз 0 -> 409 already_paid
    const zero = await post(`/v1/admin/venues/${vId}/payouts`, { amount: 100, from: earliestExpected, to: yesterday, paidAt: yesterday, remainder: true, pin: PIN }, admH());
    expect(zero.status).toBe(409);
    expect((await zero.json()).error).toBe("already_paid");
  });

  it("№21: /v1/catalog/map кестесіз филиалға open: null береді және openNow=1 сүзгісінен өтпейді", async () => {
    const vId = randomUUID(), bId = randomUUID(), oId = randomUUID();
    await q("insert into app.venues (id, slug, name, kind, city, status) values ($1,'p21-v','NoHours','coffee','karaganda','active')", [vId]);
    await q("insert into app.branches (id, venue_id, address, lat, lng, active, is_247, hours) values ($1,$2,'Кестесіз 1',49.8,73.1,true,false,null)", [bId, vId]);
    await q("insert into app.offers (id, venue_id, slug, title, unit_name, kind, units, price, regular_unit_price, valid_days, status) values ($1,$2,'p21-o','Латте · 4','латте','coffee',4,4000,1300,30,'active')", [oId, vId]);

    const mAll = await (await get("/v1/catalog/map?minLat=49.5&maxLat=50.1&minLng=72.8&maxLng=73.4")).json();
    const pin = mAll.pins.find((x: { branchId: string }) => x.branchId === bId);
    expect(pin).toBeTruthy();
    expect(pin.open).toBe(false);

    const mOpen = await (await get("/v1/catalog/map?minLat=49.5&maxLat=50.1&minLng=72.8&maxLng=73.4&openNow=1")).json();
    expect(mOpen.pins.some((x: { branchId: string }) => x.branchId === bId)).toBe(false);
  });

  it("№24: биометрия сессияға байланған — екінші телефон біріншісінің Face ID-ін өшірмейді, PIN өзгерсе екеуі де өшеді", async () => {
    const sA = await googleLogin("g-p24-bio");
    const sB = await googleLogin("g-p24-bio");
    const hA = bearer(sA.session.accessToken);
    const hB = bearer(sB.session.accessToken);
    expect((await post("/v1/me/pin", { pin: "2468" }, hA)).status).toBe(200);
    const ptA = (await (await post("/v1/me/pin/verify", { pin: "2468" }, hA)).json()).pinToken;
    const ptB = (await (await post("/v1/me/pin/verify", { pin: "2468" }, hB)).json()).pinToken;
    const secA = "a".repeat(64);
    const secB = "b".repeat(64);
    expect((await post("/v1/me/pin/bio", { bio: secA }, bearer(sA.session.accessToken, { "X-Pin-Token": ptA }))).status).toBe(200);
    expect((await post("/v1/me/pin/bio", { bio: secB }, bearer(sB.session.accessToken, { "X-Pin-Token": ptB }))).status).toBe(200);

    // Екі құрылғы да өз биометриясымен өтеді
    expect((await post("/v1/me/pin/verify", { bio: secA }, hA)).status).toBe(200);
    expect((await post("/v1/me/pin/verify", { bio: secB }, hB)).status).toBe(200);
    // B өзінікін өшірсе — A-нікі тірі қалады
    expect((await app.request("/v1/me/pin/bio", { method: "DELETE", headers: hB })).status).toBe(200);
    expect((await post("/v1/me/pin/verify", { bio: secB }, hB)).status).toBe(403);
    expect((await post("/v1/me/pin/verify", { bio: secA }, hA)).status).toBe(200);

    // PIN ауысқанда барлық сессияның биометриясы өшеді
    expect((await post("/v1/me/pin", { old: "2468", pin: "1357" }, hA)).status).toBe(200);
    expect((await post("/v1/me/pin/verify", { bio: secA }, hA)).status).toBe(403);
  });

  it("№25: legacy Telegram біріктіруі, DELETE /me/identities PIN + race қорғанысы және (user_id, provider) unique", async () => {
    // 1) Ескі мини апп аккаунты: telegram_id бар, user_identities жоқ
    const dstId = randomUUID(), srcId = randomUUID();
    await q("insert into app.users (id, telegram_id, first_name, username) values ($1, 7770001, 'Old', 'old_tg')", [dstId]);
    await q("insert into app.users (id, first_name, username) values ($1, 'New', 'new_tg')", [srcId]);
    await q("insert into app.user_identities (user_id, provider, subject) values ($1, 'telegram', '7770002')", [srcId]);
    await q("insert into app.user_identities (user_id, provider, subject) values ($1, 'google', 'g-merge-25')", [srcId]);
    await mergeEmptyInto(dbh.db, srcId, dstId);
    const [dstAfter] = await q("select telegram_id::text as tg, username from app.users where id=$1", [dstId]);
    expect(dstAfter).toMatchObject({ tg: "7770001", username: "old_tg" });
    const idsAfter = (await q("select provider from app.user_identities where user_id=$1", [dstId])).map((x) => x.provider);
    expect(idsAfter).toEqual(["google"]); // telegram көшірілмеді

    // 2) (user_id, provider) unique индексі
    await expect(q("insert into app.user_identities (user_id, provider, subject) values ($1, 'google', 'g-dup-25')", [dstId])).rejects.toThrow(/unique|duplicate/i);

    // 3) DELETE /me/identities: PIN бар болса pin_required, параллель қос DELETE -> тек біреуі 200, екіншісі 409 last_method
    const u = await googleLogin("g-del-25");
    const uh = bearer(u.session.accessToken);
    expect((await post("/v1/me/identities/apple", { idToken: appleJwt("a-del-25") }, uh)).status).toBe(200);
    expect((await post("/v1/me/pin", { pin: "2580" }, uh)).status).toBe(200);
    expect((await app.request("/v1/me/identities/apple", { method: "DELETE", headers: uh })).status).toBe(403);
    const pt = (await (await post("/v1/me/pin/verify", { pin: "2580" }, uh)).json()).pinToken;
    const hPin = bearer(u.session.accessToken, { "X-Pin-Token": pt });
    const [d1, d2] = await Promise.all([
      app.request("/v1/me/identities/apple", { method: "DELETE", headers: hPin }),
      app.request("/v1/me/identities/google", { method: "DELETE", headers: hPin }),
    ]);
    const statuses = [d1.status, d2.status].sort();
    expect(statuses).toEqual([200, 409]);
  });
});
