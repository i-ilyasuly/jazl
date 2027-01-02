// 1-кезең (46-құжат): 1-топтың 7 қатесіне және PIN қалпына келтірудің 2 жолына арналған регрессиялық тестілер
import { createHash, createSign, generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import type { Jwk } from "../../src/auth/oidc.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import type { Msg } from "../../src/notify/index.js";
import { makeDynamicQr } from "../../src/services/qr.js";
import { approve } from "../../src/routes/apply.js";
import { venueApplications } from "../../src/db/schema.js";
import { pruneUnusedPackRating, refreshVenueScores } from "../../src/services/venueScore.js";
import { featuresOn } from "../on.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...(publicKey.export({ format: "jwk" }) as Jwk), kid: "p1", alg: "RS256", use: "sig" };
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const signJwt = (claims: Record<string, unknown>) => {
  const head = b64u({ alg: "RS256", kid: "p1", typ: "JWT" }), body = b64u(claims);
  return `${head}.${body}.${createSign("RSA-SHA256").update(`${head}.${body}`).sign(privateKey).toString("base64url")}`;
};

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;

d("1-кезең (46-құжат) регрессиялық тестілері", () => {
  const ADMIN = 9801, OWNER = 9802, C1 = 9803, C2 = 9804, C3 = 9805;
  const ADMIN_PIN = "582193";
  const cfg = loadConfig({
    DATABASE_URL: URL,
    BOT_TOKEN: TOKEN,
    DB_SSL: "disable",
    NODE_ENV: "test",
    ADMIN_IDS: String(ADMIN),
    TELEGRAM_LOGIN_CLIENT_ID: "7700112233",
    TELEGRAM_LOGIN_REDIRECT: "https://app77-login.tg.dev/tglogin",
  });

  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let adminTok = "";
  let venueId = "";
  let branchId = "";
  let offerId = "";
  let stickerCode = "";
  const sent: Msg[] = [];
  let seq = 0;
  const key = () => `p1-${Date.now()}-${seq++}`;

  const q = (text: string, p: unknown[] = []) => dbh.pool.query(text, p).then((r) => r.rows);
  const h = (id: number, extra: Record<string, string> = {}) => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "К" + id }) }, TOKEN),
    "Content-Type": "application/json",
    ...extra,
  });
  const A = () => h(ADMIN, { "X-Admin-Token": adminTok });
  const get = (path: string, id: number, extra: Record<string, string> = {}) => app.request(path, { headers: id === ADMIN ? { ...A(), ...extra } : h(id, extra) });
  const post = (path: string, body: object, id: number, extra: Record<string, string> = {}) =>
    app.request(path, { method: "POST", headers: id === ADMIN ? { ...A(), ...extra } : h(id, extra), body: JSON.stringify(body) });
  const pj = async (path: string, body: object, id: number, extra: Record<string, string> = {}) => (await post(path, body, id, extra)).json();
  const buy = async (id: number, slug = "doner") => pj("/v1/purchases", { offerSlug: slug, idempotencyKey: key() }, id);
  const userIdOf = async (tgId: number) => (await q("select id from app.users where telegram_id = $1", [tgId]))[0].id as string;
  const sha = (s: string) => createHash("sha256").update(s).digest("hex");

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    await featuresOn(dbh.db);
    app = createApp(cfg, dbh.db, { send: async (m) => { sent.push(m); }, auth: { jwks: async () => ({ keys: [jwk] }) } });

    const s = await (await app.request("/v1/admin/pin", { method: "POST", headers: h(ADMIN), body: JSON.stringify({ pin: ADMIN_PIN, setup: true }) })).json();
    adminTok = s.token;

    await post("/v1/venue/dev-join", { venueSlug: "damdi" }, OWNER);
    const v = (await q("select v.id vid, b.id bid, b.sticker_code sc, o.id oid from app.venues v join app.branches b on b.venue_id = v.id join app.offers o on o.venue_id = v.id where v.slug = 'damdi' and o.slug = 'doner' limit 1"))[0];
    venueId = v.vid;
    branchId = v.bid;
    stickerCode = v.sc;
    offerId = v.oid;
    // Тест тәулік уақытына тәуелді болмауы үшін филиалды 00:00–23:59 ашық қыламыз
    await q("update app.branches set hours = $2::jsonb where id = $1", [branchId, JSON.stringify({ days: Array.from({ length: 7 }, () => ({ on: true, open: "00:00", close: "23:59" })) })]);
    await q("update app.venues set sticker_enabled = true where id = $1", [venueId]);
  });

  afterAll(async () => { await dbh?.pool.end(); });

  it("1.1: паузадағы/аяқталған ұсыныс пен мекемеде /v1/packs толық offer метадеректерін қайтарады", async () => {
    const r = await buy(C1);
    expect(r.ok).toBe(true);
    expect(r.pack.offer).toMatchObject({ venueSlug: "damdi", kind: "food", unitName: "донер", status: "active", venueStatus: "active" });

    await q("update app.offers set status = 'paused' where id = $1", [offerId]);
    await q("update app.venues set status = 'paused' where id = $1", [venueId]);
    const list = await (await get("/v1/packs", C1)).json();
    const p = list.packs.find((x: { id: string }) => x.id === r.pack.id);
    expect(p.offer).toMatchObject({
      title: expect.any(String),
      venueSlug: "damdi",
      venueName: expect.any(String),
      venueCity: "karaganda",
      status: "paused",
      venueStatus: "paused",
      regularUnitPrice: expect.any(Number),
    });
    await q("update app.offers set status = 'active' where id = $1", [offerId]);
    await q("update app.venues set status = 'active' where id = $1", [venueId]);
  });

  it("1.2: /venue/:id/offers activePacks қайтарады, ал ended ұсынысқа да QR жасалады", async () => {
    await buy(C1);
    await q("update app.offers set status = 'ended' where id = $1", [offerId]);
    const offersRes = await (await get(`/v1/venue/${venueId}/offers`, OWNER)).json();
    const off = offersRes.offers.find((x: { id: string }) => x.id === offerId);
    expect(off.status).toBe("ended");
    expect(off.activePacks).toBeGreaterThanOrEqual(1);

    const qrRes = await pj("/v1/venue/qr", { branchId, offerId, units: 1, extra: 0 }, OWNER);
    expect(qrRes.ok).toBe(true);
    expect(qrRes.session.payload).toBeTruthy();
    await q("update app.offers set status = 'active' where id = $1", [offerId]);
  });

  it("1.3: жапсырма QR /v1/redeem (жаңа және қайталанған) at, address, left, units және confirm қайтарады", async () => {
    const p = (await buy(C1)).pack.id as string;
    const idem = key();
    const qr = `https://sqrl.kz/b/${stickerCode}`;
    const first = await pj("/v1/redeem", { packId: p, qr, units: 1, idempotencyKey: idem }, C1);
    expect(first).toMatchObject({
      ok: true,
      repeated: false,
      units: 1,
      left: expect.any(Number),
      at: expect.any(String),
      address: expect.any(String),
      confirm: { at: expect.any(String), until: expect.any(String), venue: expect.any(String), address: expect.any(String) },
    });
    expect(Date.parse(first.confirm.until) - Date.parse(first.confirm.at)).toBe(5 * 60_000);

    const rep = await pj("/v1/redeem", { packId: p, qr, units: 1, idempotencyKey: idem }, C1);
    expect(rep).toMatchObject({
      ok: true,
      repeated: true,
      units: 1,
      left: first.left,
      at: first.at,
      address: first.address,
      confirm: first.confirm,
    });
  });

  it("1.4: PIN-ді қалпына келтіру — Telegram OIDC, Telegram poll және Басқару админ батырмасы (телефон өшірулі)", async () => {
    // Телеграм OIDC арқылы өзі тастау
    const pinSet = await pj("/v1/me/pin", { pin: "5821" }, C1);
    expect(pinSet.ok).toBe(true);
    const c1Id = await userIdOf(C1);
    await q("update app.users set pin_failed = 3, pin_locked_until = now() + interval '10 minutes', bio_hash = 'bio-x' where id = $1", [c1Id]);

    const opts = await (await get("/v1/me/pin/reset-options", C1)).json();
    expect(opts.hasPin).toBe(true);
    expect(opts.methods).toMatchObject({ phone: null, phoneEnabled: false, telegram: true });

    const tgJwt = (id: number) => signJwt({ iss: "https://oauth.telegram.org", aud: "7700112233", sub: `s-${id}`, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600, id });
    const badOidc = await post("/v1/me/pin/reset", { method: "telegram_oidc", idToken: tgJwt(C2) }, C1);
    expect(badOidc.status).toBe(403);
    expect((await badOidc.json()).error).toBe("wrong_account");
    const resetOidc = await pj("/v1/me/pin/reset", { method: "telegram_oidc", idToken: tgJwt(C1) }, C1);
    expect(resetOidc.ok).toBe(true);
    const u1 = (await q("select pin_hash, bio_hash, pin_failed, pin_locked_until from app.users where id = $1", [c1Id]))[0];
    expect(u1).toEqual({ pin_hash: null, bio_hash: null, pin_failed: 0, pin_locked_until: null });

    // Telegram poll: бөтен аккаунт → 403 wrong_account; иесі → 200 және PIN тасталады
    await pj("/v1/me/pin", { pin: "5821" }, C1);
    const wrongTok = "tok-wrong-" + "a".repeat(20);
    await q("insert into app.tg_logins (token_hash, tg_user, expires_at, confirmed_at) values ($1, $2::jsonb, now() + interval '5 minutes', now())", [sha(wrongTok), JSON.stringify({ id: C2, first_name: "Other", username: null })]);
    const wrongRes = await post("/v1/me/pin/reset/telegram/poll", { token: wrongTok }, C1);
    expect(wrongRes.status).toBe(403);
    expect((await wrongRes.json()).error).toBe("wrong_account");
    expect((await q("select pin_hash from app.users where id = $1", [c1Id]))[0].pin_hash).not.toBeNull();

    const okTok = "tok-owner-" + "b".repeat(20);
    await q("insert into app.tg_logins (token_hash, tg_user, expires_at, confirmed_at) values ($1, $2::jsonb, now() + interval '5 minutes', now())", [sha(okTok), JSON.stringify({ id: C1, first_name: "Owner", username: null })]);
    const okRes = await post("/v1/me/pin/reset/telegram/poll", { token: okTok }, C1);
    expect(okRes.status).toBe(200);
    expect((await q("select pin_hash from app.users where id = $1", [c1Id]))[0].pin_hash).toBeNull();

    // Админ тастауы: PIN жоқ → 409 no_pin; PIN бар → 200, admin_log жазылады, notify.pinReset барады
    const noPinRes = await post(`/v1/admin/users/${c1Id}/reset-pin`, { reason: "Клиент өтінді", pin: ADMIN_PIN }, ADMIN);
    expect(noPinRes.status).toBe(409);
    expect((await noPinRes.json()).error).toBe("no_pin");

    await pj("/v1/me/pin", { pin: "7391" }, C1);
    sent.length = 0;
    const admRes = await post(`/v1/admin/users/${c1Id}/reset-pin`, { reason: "Қолдау арқылы расталды", pin: ADMIN_PIN }, ADMIN);
    expect(admRes.status).toBe(200);
    expect((await q("select pin_hash from app.users where id = $1", [c1Id]))[0].pin_hash).toBeNull();
    expect((await q("select count(*)::int n from app.admin_log where meta->>'userId' = $1", [c1Id]))[0].n).toBe(1);
    expect(sent.some((m) => m.chatId === C1 && m.text.includes("PIN"))).toBe(true);
    expect((await q("select count(*)::int n from app.user_inbox where user_id = $1 and text_kk like '%PIN%'", [c1Id]))[0].n).toBe(1);
  });

  it("1.5: шағым қорғанысы — төленбеген пакет, елес бірлік жоқ, мерзімі өткен +7 күн, жартылай шешім", async () => {
    const c2Id = await userIdOf(C2).catch(async () => (await q("insert into app.users (telegram_id, first_name) values ($1, 'C2') returning id", [C2]))[0].id as string);
    // Төленбеген пакет → 409 pack_not_paid
    const pendingId = (await q("insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status) values ($1, $2, 4, 4, 6000, 6000, now() + interval '30 days', 'pending_payment') returning id", [c2Id, offerId]))[0].id as string;
    const unpaid = await post("/v1/complaints", { packId: pendingId, reason: "refused", text: "Төленбеген пакет шағымы" }, C2);
    expect(unpaid.status).toBe(409);
    expect((await unpaid.json()).error).toBe("pack_not_paid");

    // Автопауза: pending_payment және админ бас тартқан шағым есептелмейді
    await q("insert into app.complaints (user_id, venue_id, pack_id, reason, text, status) values ($1, $2, $3, 'refused', 'pending test', 'new')", [c2Id, venueId, pendingId]);
    const p2 = (await buy(C2)).pack.id as string;
    const rdRes = await pj("/v1/redeem", { packId: p2, qr: makeDynamicQr(TOKEN, branchId, 1).payload, units: 1, idempotencyKey: key() }, C2);
    expect(rdRes.ok).toBe(true);

    // Қолдануы жоқ refused шағымы → мекеме refund жасай алмайды (409 no_redemption)
    const refusedComp = await pj("/v1/complaints", { packId: p2, reason: "refused", text: "Есік жабық болды" }, C2);
    expect(refusedComp.ok).toBe(true);
    const noRed = await post(`/v1/venue/${venueId}/complaints/${refusedComp.complaint.id}/resolve`, { action: "refund", reply: "Қайтардым" }, OWNER);
    expect(noRed.status).toBe(409);
    expect((await noRed.json()).error).toBe("no_redemption");

    // Админ rejected қылып жабады
    const rej = await post(`/v1/admin/complaints/${refusedComp.complaint.id}/decide`, { side: "venue", reply: "Мекеме жұмыс істеген" }, ADMIN);
    expect(rej.status).toBe(200);
    const vInfo = (await (await get(`/v1/admin/venues/${venueId}`, ADMIN)).json()).venue;
    expect(vInfo.refused30).toBe(0);

    // Мерзімі өткен пакеттегі қолдануды шағыммен қайтару: status='active', valid_until +7 күн, пайдаланылмаған баға жойылады
    const pExp = (await buy(C2)).pack.id as string;
    await pj("/v1/redeem", { packId: pExp, qr: makeDynamicQr(TOKEN, branchId, 1).payload, units: 1, idempotencyKey: key() }, C2);
    await q("insert into app.ratings (user_id, venue_id, pack_id, stars) values ($1, $2, $3, 5)", [c2Id, venueId, pExp]);
    const compExp = await pj("/v1/complaints", { packId: pExp, reason: "quality", text: "Сапасы өте нашар болды" }, C2);
    expect(compExp.ok).toBe(true);
    await q("update app.packs set status = 'expired', valid_until = now() - interval '2 days' where id = $1", [pExp]);
    const refExp = await post(`/v1/venue/${venueId}/complaints/${compExp.complaint.id}/resolve`, { action: "refund", reply: "Кешіріңіз" }, OWNER);
    expect(refExp.status).toBe(200);
    const afterExp = (await q("select status, valid_until > now() + interval '6 days' as extended from app.packs where id = $1", [pExp]))[0];
    expect(afterExp).toEqual({ status: "active", extended: true });
    expect((await q("select count(*)::int n from app.ratings where pack_id = $1", [pExp]))[0].n).toBe(0);

    // Жартылай шешім (partial): жабық пакет → pack_closed, толық пакет → pack_full, мерзімі өткен → +7 күн
    const pClosed = (await buy(C3)).pack.id as string;
    const compClosed = await pj("/v1/complaints", { packId: pClosed, reason: "quality", text: "Жабық пакетке шағым" }, C3);
    await q("update app.packs set status = 'refunded' where id = $1", [pClosed]);
    const closedOut = await post(`/v1/admin/complaints/${compClosed.complaint.id}/decide`, { side: "partial", reply: "Тексеру" }, ADMIN);
    expect(closedOut.status).toBe(409);
    expect((await closedOut.json()).error).toBe("pack_closed");

    const pFull = (await buy(C3)).pack.id as string;
    const compFull = await pj("/v1/complaints", { packId: pFull, reason: "quality", text: "Толық пакетке шағым" }, C3);
    const fullOut = await post(`/v1/admin/complaints/${compFull.complaint.id}/decide`, { side: "partial", reply: "Тексеру" }, ADMIN);
    expect(fullOut.status).toBe(409);
    expect((await fullOut.json()).error).toBe("pack_full");

    const pPart = (await buy(C3)).pack.id as string;
    await q("update app.packs set units_left = units_total - 1, status = 'expired', valid_until = now() - interval '1 day' where id = $1", [pPart]);
    const compPart = await pj("/v1/complaints", { packId: pPart, reason: "quality", text: "Жартылай қайтару керек" }, C3);
    const partOut = await post(`/v1/admin/complaints/${compPart.complaint.id}/decide`, { side: "partial", reply: "Medeo есебінен қайтты" }, ADMIN);
    expect(partOut.status).toBe(200);
    expect((await q("select status, valid_until > now() + interval '6 days' as extended from app.packs where id = $1", [pPart]))[0]).toEqual({ status: "active", extended: true });
  });

  it("1.6: 8% комиссия қорғанысы, pruneUnusedPackRating және админ 10% сақтау", async () => {
    // Бастапқы тазалау
    await q("delete from app.complaints where venue_id = $1", [venueId]);
    await q("delete from app.ratings where venue_id = $1", [venueId]);
    await q("update app.venues set rating = 4.9, reviews_count = 20, fee_pct = null, auto_fee_pct = null where id = $1", [venueId]);

    // 1 клиент × 20 пакет бағасы → 8% берілмейді
    const spammer = await userIdOf(C1);
    const spamPacks: string[] = [];
    for (let i = 0; i < 20; i++) {
      const pid = (await q("insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status) values ($1, $2, 1, 0, 1000, 1000, now() + interval '30 days', 'used') returning id", [spammer, offerId]))[0].id as string;
      await q("insert into app.ratings (user_id, venue_id, pack_id, stars) values ($1, $2, $3, 5)", [spammer, venueId, pid]);
      spamPacks.push(pid);
    }
    await refreshVenueScores(dbh.db, cfg);
    expect((await q("select auto_fee_pct from app.venues where id = $1", [venueId]))[0].auto_fee_pct).toBeNull();
    expect((await (await get(`/v1/admin/venues/${venueId}`, ADMIN)).json()).venue.eligible8).toBe(false);
    await q("delete from app.ratings where venue_id = $1", [venueId]);
    await q("delete from app.packs where id = any($1::uuid[])", [spamPacks]);

    // 20 бірегей клиент ≥ 4.7★ → 8% беріледі
    const uIds: string[] = [];
    for (let i = 0; i < 20; i++) {
      const uid = (await q("insert into app.users (telegram_id, first_name) values ($1, $2) on conflict (telegram_id) do update set first_name = excluded.first_name returning id", [19000 + i, "R" + i]))[0].id as string;
      const pid = (await q("insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status) values ($1, $2, 1, 0, 1000, 1000, now() + interval '30 days', 'used') returning id", [uid, offerId]))[0].id as string;
      await q("insert into app.ratings (user_id, venue_id, pack_id, stars) values ($1, $2, $3, 5)", [uid, venueId, pid]);
      uIds.push(uid);
    }
    await q("update app.venues set rating = 5.0, reviews_count = 20 where id = $1", [venueId]);
    await refreshVenueScores(dbh.db, cfg);
    expect((await q("select auto_fee_pct from app.venues where id = $1", [venueId]))[0].auto_fee_pct).toBe(8);
    expect((await (await get(`/v1/admin/venues/${venueId}`, ADMIN)).json()).venue.eligible8).toBe(true);

    // Төленген шағым үлесі ≥ 2% → 8% жабылады, ал admin complaintShare venueScore-мен бірдей
    const cPack = (await buy(C1)).pack.id as string;
    await q("insert into app.complaints (user_id, venue_id, pack_id, reason, text, status) values ($1, $2, $3, 'quality', 'көп шағым', 'new')", [spammer, venueId, cPack]);
    await refreshVenueScores(dbh.db, cfg);
    expect((await q("select auto_fee_pct from app.venues where id = $1", [venueId]))[0].auto_fee_pct).toBeNull();
    const vStat = (await (await get(`/v1/admin/venues/${venueId}`, ADMIN)).json()).venue;
    expect(vStat.complaintShare).toBeGreaterThanOrEqual(2);
    expect(vStat.eligible8).toBe(false);

    // Қолдануды болдырмау (кассир cancel / admin refund-use) және толық қайтару бағаны алып тастайды
    const pCancel = (await buy(C1)).pack.id as string;
    await pj("/v1/redeem", { packId: pCancel, qr: makeDynamicQr(TOKEN, branchId, 1).payload, units: 1, idempotencyKey: key() }, C1);
    const rdCancel = (await q("select id from app.redemptions where pack_id = $1 and cancelled_at is null limit 1", [pCancel]))[0].id as string;
    await q("insert into app.ratings (user_id, venue_id, pack_id, stars) values ($1, $2, $3, 5)", [spammer, venueId, pCancel]);
    expect((await post(`/v1/venue/redemptions/${rdCancel}/cancel`, {}, OWNER)).status).toBe(200);
    expect((await q("select count(*)::int n from app.ratings where pack_id = $1", [pCancel]))[0].n).toBe(0);

    const pAdmRef = (await buy(C1)).pack.id as string;
    await pj("/v1/redeem", { packId: pAdmRef, qr: makeDynamicQr(TOKEN, branchId, 1).payload, units: 1, idempotencyKey: key() }, C1);
    await q("insert into app.ratings (user_id, venue_id, pack_id, stars) values ($1, $2, $3, 5)", [spammer, venueId, pAdmRef]);
    expect((await post(`/v1/admin/packs/${pAdmRef}/refund-use`, { reason: "Қате шегерілді", pin: ADMIN_PIN }, ADMIN)).status).toBe(200);
    expect((await q("select count(*)::int n from app.ratings where pack_id = $1", [pAdmRef]))[0].n).toBe(0);

    const pFullRef = (await buy(C1)).pack.id as string;
    await q("insert into app.ratings (user_id, venue_id, pack_id, stars) values ($1, $2, $3, 5)", [spammer, venueId, pFullRef]);
    expect((await post(`/v1/packs/${pFullRef}/refund`, {}, C1)).status).toBe(200);
    expect((await q("select count(*)::int n from app.ratings where pack_id = $1", [pFullRef]))[0].n).toBe(0);
    await pruneUnusedPackRating(dbh.db, pFullRef); // idempotent check

    // Админ 10% қолмен қойғанда null емес, 10 сақталады; null қойса автоматты режимге қайтады
    expect((await post(`/v1/admin/venues/${venueId}/fee`, { feePct: 10, pin: ADMIN_PIN }, ADMIN)).status).toBe(200);
    expect((await q("select fee_pct from app.venues where id = $1", [venueId]))[0].fee_pct).toBe(10);
    expect((await post(`/v1/admin/venues/${venueId}/fee`, { feePct: null, pin: ADMIN_PIN }, ADMIN)).status).toBe(200);
    expect((await q("select fee_pct from app.venues where id = $1", [venueId]))[0].fee_pct).toBeNull();
  });

  it("1.7: /search және /map city сүзгісі және өтінім мақұлдағанда қала сақталады", async () => {
    const ownerId = await userIdOf(OWNER);
    const [appRow] = await dbh.db.insert(venueApplications).values({
      userId: ownerId,
      status: "review",
      data: {
        kind: "coffee",
        name: "Astana Brew",
        city: "astana",
        legalName: "ЖШС Astana Brew",
        bin: "910412300518",
        iban: "KZ12722S000012345678",
        branches: [{ address: "Мәңгілік Ел 10", open: "08:00", close: "22:00" }],
      },
      submittedAt: new Date(),
    }).returning();
    const astanaVenueId = await approve(dbh.db, appRow);
    const vRow = (await q("select city from app.venues where id = $1", [astanaVenueId]))[0];
    expect(vRow.city).toBe("astana");

    await q("update app.branches set lat = 51.1694, lng = 71.4491 where venue_id = $1", [astanaVenueId]);
    await q("insert into app.offers (venue_id, slug, kind, title, price, regular_unit_price, units, unit_name, status) values ($1, 'astana-espresso', 'coffee', 'Эспрессо · 4 дана', 4000, 1300, 4, 'кесе', 'active')", [astanaVenueId]);

    const sAstana = await (await app.request("/v1/catalog/search?city=astana")).json();
    expect(sAstana.items.map((x: { slug: string }) => x.slug)).toEqual(["astana-espresso"]);
    const sKrg = await (await app.request("/v1/catalog/search?city=karaganda")).json();
    expect(sKrg.items.some((x: { slug: string }) => x.slug === "astana-espresso")).toBe(false);

    const mAstana = await (await app.request("/v1/catalog/map?city=astana&minLat=50&maxLat=52&minLng=70&maxLng=72")).json();
    expect(mAstana.pins).toHaveLength(1);
    const mKrg = await (await app.request("/v1/catalog/map?city=karaganda&minLat=50&maxLat=52&minLng=70&maxLng=72")).json();
    expect(mKrg.pins).toHaveLength(0);
  });
});
