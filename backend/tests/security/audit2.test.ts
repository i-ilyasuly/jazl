// 48-құжат, Санат 2 (Қауіпсіздік және қорғаныстар: AUD-008–AUD-018, AUD-Q02) регрессиялық тесттері
import { createHash, createSign, generateKeyPairSync, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { deleteAccount } from "../../src/services/account.js";
import { createSession, refreshSession } from "../../src/auth/native.js";
import type { Jwk } from "../../src/auth/oidc.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { localMediaRoutes } from "../../src/services/media.js";
import { adminSig } from "../../src/routes/admin/index.js";
import { setFeature } from "../../src/core/settings.js";
import { isAllowedMediaUrl } from "../../src/core/validate.js";

const DB_URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const ADMIN_TG = 992001;
const CLIENT_TG = 992002;
const d = DB_URL ? describe : describe.skip;

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...(publicKey.export({ format: "jwk" }) as Jwk), kid: "tg1", alg: "RS256", use: "sig" };
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function signJwt(claims: Record<string, unknown>) {
  const h = b64u({ alg: "RS256", kid: "tg1", typ: "JWT" });
  const p = b64u(claims);
  const s = createSign("RSA-SHA256").update(`${h}.${p}`).sign(privateKey).toString("base64url");
  return `${h}.${p}.${s}`;
}

describe("AUD-015 & AUD-018b · таза тексерулер", () => {
  it("isAllowedMediaUrl: http/javascript/data және бөтен GCS/traversal жолдарын бұғаттайды", () => {
    const prod = { NODE_ENV: "production" as const, MEDIA_BUCKET: "medeo-media", PUBLIC_URL: "https://api.medeo.kz" };
    expect(isAllowedMediaUrl(prod, "http://evil.com/a.png")).toBe(false);
    expect(isAllowedMediaUrl(prod, "javascript:alert(1)")).toBe(false);
    expect(isAllowedMediaUrl(prod, "data:image/png;base64,AAAA")).toBe(false);
    expect(isAllowedMediaUrl(prod, "https://evil.com/x.webp")).toBe(false);
    expect(isAllowedMediaUrl(prod, "https://storage.googleapis.com/other/x.webp")).toBe(false);
    expect(isAllowedMediaUrl(prod, "https://storage.googleapis.com/medeo-media/../other/x.webp")).toBe(false);
    expect(isAllowedMediaUrl(prod, "https://storage.googleapis.com/medeo-media/%2e%2e/other/x.webp")).toBe(false);
    expect(isAllowedMediaUrl(prod, "https://storage.googleapis.com/medeo-media/v1/offer.webp")).toBe(true);
    expect(isAllowedMediaUrl(prod, "https://api.medeo.kz/media/v1/offer.webp")).toBe(true);

    const dev = { NODE_ENV: "test" as const, MEDIA_BUCKET: undefined, PUBLIC_URL: undefined };
    expect(isAllowedMediaUrl(dev, "http://localhost/media/v1/a.webp")).toBe(true);
    expect(isAllowedMediaUrl(dev, "http://evil.com/a.webp")).toBe(false);
    expect(isAllowedMediaUrl(dev, "https://example.com/a.webp")).toBe(true);
  });

  it("localMediaRoutes: жолды айналып өтуді (../ және %2F) бұғаттайды", async () => {
    const dir = mkdtempSync(join(tmpdir(), "medeo-media-"));
    try {
      writeFileSync(join(dir, "ok.webp"), Buffer.from("ok"));
      const app = localMediaRoutes(loadConfig({ DATABASE_URL: "postgres://x/y", BOT_TOKEN: TOKEN, MEDIA_DIR: dir, NODE_ENV: "test" }));
      expect((await app.request("/media/ok.webp")).status).toBe(200);
      expect((await app.request("/ok.webp")).status).toBe(404);
      expect((await app.request("/media/../../etc/passwd")).status).toBe(404);
      expect((await app.request("/media/..%2F..%2Fetc%2Fpasswd")).status).toBe(404);
      expect((await app.request("/../../etc/passwd")).status).toBe(404);
      expect((await app.request("/..%2F..%2Fetc%2Fpasswd")).status).toBe(404);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

d("AUD-008–AUD-018, AUD-Q02 · интеграциялық қауіпсіздік тесттері", () => {
  const cfg = loadConfig({
    DATABASE_URL: DB_URL,
    BOT_TOKEN: TOKEN,
    DB_SSL: "disable",
    NODE_ENV: "test",
    ADMIN_IDS: String(ADMIN_TG),
    TELEGRAM_LOGIN_CLIENT_ID: "7700112233",
    TELEGRAM_LOGIN_REDIRECT: "https://app77-login.tg.dev/tglogin",
  });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;

  const tma = (tgId: number, firstName = "Тест") => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: tgId, first_name: firstName }) }, TOKEN),
    "Content-Type": "application/json",
  });
  const req = (method: string, path: string, tgId: number, body?: unknown, extra: Record<string, string> = {}) =>
    app.request(path, { method, headers: { ...tma(tgId), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: DB_URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(DB_URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    app = createApp(cfg, dbh.db, { auth: { jwks: async () => ({ keys: [jwk] }) } });
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("AUD-008: 6 таңбалы админ PIN-ін ескі PIN-сіз ауыстыруға болмайды, ауысқанда ескі токен өшеді", async () => {
    const setup = await req("POST", "/v1/admin/pin", ADMIN_TG, { pin: "482913", setup: true });
    expect(setup.status).toBe(200);
    const { token: oldTok } = await setup.json() as { token: string };
    const { rows: [admUser] } = await dbh.pool.query<{ id: string }>(`select id from app.users where telegram_id = $1`, [ADMIN_TG]);
    const oldExp = Number(oldTok.split(".")[0]);
    const oldWebTok = `${admUser.id}.${oldExp}.${adminSig(cfg, admUser.id, oldExp, 1)}`;

    // oldPin жоқ → 403 old_pin_required
    const noOld = await req("POST", "/v1/admin/pin/change", ADMIN_TG, { pin: "739154" }, { "X-Admin-Token": oldTok });
    expect(noOld.status).toBe(403);
    expect((await noOld.json()).error).toBe("old_pin_required");

    // Қате oldPin → 403 bad_pin
    const badOld = await req("POST", "/v1/admin/pin/change", ADMIN_TG, { pin: "739154", oldPin: "000000" }, { "X-Admin-Token": oldTok });
    expect(badOld.status).toBe(403);
    expect((await badOld.json()).error).toBe("bad_pin");

    // Дұрыс oldPin → 200 + жаңа токен
    const ok = await req("POST", "/v1/admin/pin/change", ADMIN_TG, { pin: "739154", oldPin: "482913" }, { "X-Admin-Token": oldTok });
    expect(ok.status).toBe(200);
    const { token: newTok, webToken: newWebTok } = await ok.json() as { token: string; webToken: string };
    expect(newTok).toBeTruthy();

    // Ескі X-Admin-Token және ескі adm webToken бірден жарамсыз
    expect((await req("GET", "/v1/admin/settings", ADMIN_TG, undefined, { "X-Admin-Token": oldTok })).status).toBe(401);
    const [oldE, oldS] = oldTok.split(".");
    const webOldRes = await app.request("/v1/admin/settings", { headers: { Authorization: `adm ${oldWebTok}`, "X-Admin-Token": `${oldE}.${oldS}` } });
    expect(webOldRes.status).toBe(401);

    // Жаңа webToken жұмыс істейді
    const [newE, newS] = newTok.split(".");
    const webNewRes = await app.request("/v1/admin/settings", { headers: { Authorization: `adm ${newWebTok}`, "X-Admin-Token": `${newE}.${newS}` } });
    expect(webNewRes.status).toBe(200);
  });

  it("AUD-009: параллель қате PIN сұраныстары бұғат шегін айналып өте алмайды", async () => {
    const U = 992010;
    expect((await req("POST", "/v1/me/pin", U, { pin: "6294" })).status).toBe(200);
    const res = await Promise.all(Array.from({ length: 5 }, () => req("POST", "/v1/me/pin/verify", U, { pin: "1111" })));
    const statuses = res.map((r) => r.status);
    expect(statuses.filter((s) => s === 423).length).toBeGreaterThanOrEqual(1);
    expect((await req("POST", "/v1/me/pin/verify", U, { pin: "6294" })).status).toBe(423);

    const A = 992011;
    const cfg2 = loadConfig({ DATABASE_URL: DB_URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", ADMIN_IDS: `${ADMIN_TG},${A}` });
    const app2 = createApp(cfg2, dbh.db);
    expect((await app2.request("/v1/admin/pin", { method: "POST", headers: tma(A), body: JSON.stringify({ pin: "842619", setup: true }) })).status).toBe(200);
    const ares = await Promise.all(Array.from({ length: 3 }, () => app2.request("/v1/admin/pin", { method: "POST", headers: tma(A), body: JSON.stringify({ pin: "111111" }) })));
    expect(ares.map((r) => r.status).filter((s) => s === 423).length).toBeGreaterThanOrEqual(1);
  });

  it("AUD-010: нативті сессия ескі users.bio_hash-пен PIN-ді айналып өте алмайды", async () => {
    const U = 992020;
    const pinSet = await (await req("POST", "/v1/me/pin", U, { pin: "4917" })).json() as { pinToken: string };
    const { bio } = await (await req("POST", "/v1/me/pin/bio", U, {}, { "X-Pin-Token": pinSet.pinToken })).json() as { bio: string };
    const { rows: [u] } = await dbh.pool.query<{ id: string }>(`select id from app.users where telegram_id = $1`, [U]);
    // Миграцияға дейінгі users.bio_hash қалдығын имитациялаймыз
    await dbh.pool.query(`update app.users set bio_hash = $1 where id = $2`, [createHash("sha256").update(bio).digest("hex"), u.id]);
    const session = await createSession(dbh.db, cfg, u.id, "telegram", { platform: "android" }, null);

    // auth_sessions.bio_hash бос → users.bio_hash fallback жоқ
    const r1 = await app.request("/v1/me/pin/verify", { method: "POST", headers: { Authorization: `Bearer ${session.accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ bio }) });
    expect(r1.status).toBe(403);
    expect((await r1.json()).error).toBe("bio_off");

    // DELETE /me/pin/bio нативті сессияда users.bio_hash-ты да тазалайды
    const del = await app.request("/v1/me/pin/bio", { method: "DELETE", headers: { Authorization: `Bearer ${session.accessToken}` } });
    expect(del.status).toBe(200);
    const { rows: [after] } = await dbh.pool.query<{ bio_hash: string | null }>(`select bio_hash from app.users where id = $1`, [u.id]);
    expect(after.bio_hash).toBeNull();
  });

  it("AUD-011: өтінім құжаты magic bytes тексереді, /files/admin-doc nosniff және sandbox береді", async () => {
    const U = 992030;
    await req("PUT", "/v1/venue/application", U, { data: { kind: "coffee", name: "Қауіпсіз Кофе" } });
    const fakePng = await app.request("/v1/venue/application/docs?kind=bin", {
      method: "POST",
      headers: { ...tma(U), "Content-Type": "image/png", "X-File-Name": "evil.png" },
      body: new TextEncoder().encode("<html><script>alert(1)</script></html>"),
    });
    expect(fakePng.status).toBe(415);

    const okPdf = await app.request("/v1/venue/application/docs?kind=bin", {
      method: "POST",
      headers: { ...tma(U), "Content-Type": "application/pdf", "X-File-Name": "bin.pdf" },
      body: new TextEncoder().encode("%PDF-1.4 safe"),
    });
    expect(okPdf.status).toBe(200);

    const { rows: [doc] } = await dbh.pool.query<{ id: string }>(`select id from app.venue_docs limit 1`);
    const admTok = (await (await req("POST", "/v1/admin/pin", ADMIN_TG, { pin: "739154" })).json() as { token: string }).token;
    const linkRes = await req("GET", `/v1/admin/docs/${doc.id}/link`, ADMIN_TG, undefined, { "X-Admin-Token": admTok });
    expect(linkRes.status).toBe(200);
    const { url } = await linkRes.json() as { url: string };
    const fileRes = await app.request(url);
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(fileRes.headers.get("Content-Security-Policy")).toBe("sandbox");
  });

  it("AUD-012: refresh reuse терезесі rotated_at-пен есептеледі, reused кезінде bio_hash өшеді", async () => {
    const U = 992040;
    await req("GET", "/v1/me", U);
    const { rows: [u] } = await dbh.pool.query<{ id: string }>(`select id from app.users where telegram_id = $1`, [U]);
    const s1 = await createSession(dbh.db, cfg, u.id, "telegram", { platform: "ios" }, null);
    const sid = s1.refreshToken.split(".")[0];
    await dbh.pool.query(`update app.auth_sessions set bio_hash = 'abc' where id = $1`, [sid]);
    const s2 = await refreshSession(dbh.db, cfg, s1.refreshToken);
    expect(s2.ok).toBe(true);
    // rotated_at 60 с бұрын, бірақ last_used_at жаңа (дәл қазір)
    await dbh.pool.query(`update app.auth_sessions set rotated_at = now() - interval '60 seconds', last_used_at = now() where id = $1`, [sid]);
    const reused = await refreshSession(dbh.db, cfg, s1.refreshToken);
    expect(reused).toEqual({ ok: false, error: "reused" });
    const { rows: [row] } = await dbh.pool.query<{ revoked_at: Date | null; bio_hash: string | null }>(`select revoked_at, bio_hash from app.auth_sessions where id = $1`, [sid]);
    expect(row.revoked_at).not.toBeNull();
    expect(row.bio_hash).toBeNull();
  });

  it("AUD-013: параллель refused шағымы 1 рет қана ашылып, +7 күн 1 рет қосады", async () => {
    const { rows: [offer] } = await dbh.pool.query<{ id: string; price: number; units: number }>(`select id, price, units from app.offers limit 1`);
    await req("GET", "/v1/me", CLIENT_TG);
    const { rows: [u] } = await dbh.pool.query<{ id: string }>(`select id from app.users where telegram_id = $1`, [CLIENT_TG]);
    const { rows: [pack] } = await dbh.pool.query<{ id: string }>(
      `insert into app.packs (user_id, offer_id, status, units_total, units_left, price_paid, value_total, valid_until) values ($1, $2, 'active', $3, $3, $4, $4, now() + interval '10 days') returning id`,
      [u.id, offer.id, offer.units, offer.price],
    );
    const rs = await Promise.all([
      req("POST", "/v1/complaints", CLIENT_TG, { packId: pack.id, reason: "refused", text: "Мекеме жабық болды 1" }),
      req("POST", "/v1/complaints", CLIENT_TG, { packId: pack.id, reason: "refused", text: "Мекеме жабық болды 2" }),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const { rows: [cnt] } = await dbh.pool.query<{ c: number; e: number }>(
      `select (select count(*)::int from app.complaints where pack_id = $1) as c, (select count(*)::int from app.pack_events where pack_id = $1 and type = 'refused_extend') as e`,
      [pack.id],
    );
    expect(cnt).toEqual({ c: 1, e: 1 });
  });

  it("AUD-014: Telegram OIDC nonce тексеріледі, берілмесе ескі APK үшін өтеді", async () => {
    const now = Math.floor(Date.now() / 1000);
    const tok = signJwt({ iss: "https://oauth.telegram.org", aud: "7700112233", sub: "tg:992050", id: 992050, given_name: "Нұрлан", nonce: "good-nonce-1234", iat: now, exp: now + 600 });
    const bad = await app.request("/v1/auth/telegram/oidc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: tok, nonce: "wrong-nonce-9999", client: { platform: "android" } }) });
    expect(bad.status).toBe(401);
    expect((await bad.json()).reason).toBe("nonce");

    const ok = await app.request("/v1/auth/telegram/oidc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: tok, nonce: "good-nonce-1234", client: { platform: "android" } }) });
    expect(ok.status).toBe(200);

    // Токенде nonce бар кезде body-ден nonce алып тастау — 401 reason: nonce (replay қорғанысы)
    const stripped = await app.request("/v1/auth/telegram/oidc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: tok, client: { platform: "android" } }) });
    expect(stripped.status).toBe(401);
    expect((await stripped.json()).reason).toBe("nonce");

    // Ескі APK (nonce жібермейді, токенде де nonce жоқ) — өтеді
    const compatTok = signJwt({ iss: "https://oauth.telegram.org", aud: "7700112233", sub: "tg:992050", id: 992050, given_name: "Нұрлан", iat: now, exp: now + 600 });
    const compat = await app.request("/v1/auth/telegram/oidc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: compatTok, client: { platform: "android" } }) });
    expect(compat.status).toBe(200);

    // PIN reset telegram_oidc nonce
    const { session } = await ok.json() as { session: { accessToken: string } };
    const prBad = await app.request("/v1/me/pin/reset", { method: "POST", headers: { Authorization: `Bearer ${session.accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ method: "telegram_oidc", idToken: tok, nonce: "wrong-nonce-9999" }) });
    expect(prBad.status).toBe(401);
    const prOk = await app.request("/v1/me/pin/reset", { method: "POST", headers: { Authorization: `Bearer ${session.accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ method: "telegram_oidc", idToken: tok, nonce: "good-nonce-1234" }) });
    expect(prOk.status).toBe(200);
  });

  it("AUD-016: GET /v1/me/export шегі авторизациядан кейін пайдаланушы бойынша істейді", async () => {
    const prev = process.env.RATE_LIMIT;
    process.env.RATE_LIMIT = "1";
    try {
      const rlApp = createApp(cfg, dbh.db);
      const ip = { "x-forwarded-for": "10.0.0.77" };
      for (let i = 0; i < 3; i++) {
        expect((await rlApp.request("/v1/me/export", { headers: { ...tma(992060), ...ip } })).status).toBe(200);
      }
      expect((await rlApp.request("/v1/me/export", { headers: { ...tma(992060), ...ip } })).status).toBe(429);
      // Сол IP-дегі басқа клиент бұғатталмайды
      expect((await rlApp.request("/v1/me/export", { headers: { ...tma(992061), ...ip } })).status).toBe(200);
    } finally {
      if (prev === undefined) delete process.env.RATE_LIMIT; else process.env.RATE_LIMIT = prev;
    }
  });

  it("AUD-017: жарамсыз UUID және жоқ doc ID 404 қайтарады (500 емес)", async () => {
    const admTok = (await (await req("POST", "/v1/admin/pin", ADMIN_TG, { pin: "739154" })).json() as { token: string }).token;
    expect((await req("GET", "/v1/admin/complaints/abc", ADMIN_TG, undefined, { "X-Admin-Token": admTok })).status).toBe(404);
    expect((await req("GET", "/v1/admin/docs/abc/link", ADMIN_TG, undefined, { "X-Admin-Token": admTok })).status).toBe(404);
    expect((await req("GET", `/v1/admin/docs/${randomUUID()}/link`, ADMIN_TG, undefined, { "X-Admin-Token": admTok })).status).toBe(404);
    expect((await req("GET", "/v1/payments/abc", CLIENT_TG)).status).toBe(404);
    expect((await req("GET", "/v1/venue/abc/complaints", CLIENT_TG)).status).toBe(404);
    expect((await req("GET", "/v1/venue/qr/abc", CLIENT_TG)).status).toBe(404);
  });

  it("AUD-018e: аккаунтты жойғанда ашық өтінімдегі bin, iban, regDate, legalName тазаланады", async () => {
    const U = 992070;
    await req("PUT", "/v1/venue/application", U, {
      data: { kind: "food", name: "Жабылатын", legalName: "ЖШС Тест", bin: "123456789012", iban: "KZ12601A861000123456", regDate: "2020-01-01", phone: "+77010000000", email: "a@b.kz", contactName: "Асан", director: "Асан" },
    });
    const { rows: [u] } = await dbh.pool.query<{ id: string }>(`select id from app.users where telegram_id = $1`, [U]);
    const res = await deleteAccount(dbh.db, u.id, { cfg });
    expect(res.ok).toBe(true);
    const { rows: [appRow] } = await dbh.pool.query<{ data: Record<string, unknown> }>(`select data from app.venue_applications where user_id = $1`, [u.id]);
    for (const k of ["phone", "email", "contactName", "director", "bin", "iban", "regDate", "legalName"]) {
      expect(appRow.data[k]).toBeUndefined();
    }
  });

  it("AUD-Q02: параллель gifts/lookup сұраныстары тәуліктік 30 шегінен аспайды", async () => {
    await setFeature(dbh.db, "gifts", true);
    const U = 992080;
    await req("GET", "/v1/me", U);
    const { rows: [u] } = await dbh.pool.query<{ id: string }>(`select id from app.users where telegram_id = $1`, [U]);
    for (let i = 0; i < 28; i++) {
      await dbh.pool.query(`insert into app.gift_lookups (user_id) values ($1)`, [u.id]);
    }
    const rs = await Promise.all(Array.from({ length: 5 }, (_, i) => req("POST", "/v1/gifts/lookup", U, { phone: `+7701000000${i}` })));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(2);
    expect(rs.filter((r) => r.status === 429)).toHaveLength(3);
    const { rows: [cnt] } = await dbh.pool.query<{ n: number }>(`select count(*)::int as n from app.gift_lookups where user_id = $1`, [u.id]);
    expect(cnt.n).toBe(30);
  });
});
