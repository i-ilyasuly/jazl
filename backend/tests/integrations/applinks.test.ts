// Нативті қосымша сілтемелері мен нұсқа бақылауы (N3). TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { appLinkRoutes, cmpVersion, payReturnUrl } from "../../src/core/applinks.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;
const ID = "0b9c1d7e-1111-4222-8333-944455556666";

describe("applinks: таза функциялар", () => {
  it("нұсқаны салыстыру", () => {
    expect(cmpVersion("1.2.0", "1.10.0")).toBe(-1);
    expect(cmpVersion("2.0", "1.9.9")).toBe(1);
    expect(cmpVersion("1.0.0", "1.0")).toBe(0);
  });
  it("төлемнен қайту: біздің бұру беті", () => {
    const cfg = loadConfig({ DATABASE_URL: "x", BOT_TOKEN: TOKEN, NODE_ENV: "test" });
    expect(payReturnUrl(cfg, ID, "https://api.example")).toBe(`https://api.example/r/pay/${ID}`);
    const cfg2 = loadConfig({ DATABASE_URL: "x", BOT_TOKEN: TOKEN, NODE_ENV: "test", PUBLIC_URL: "https://api.medeo.kz/" });
    expect(payReturnUrl(cfg2, ID, "https://other")).toBe(`https://api.medeo.kz/r/pay/${ID}`);
  });
  it("iOS Telegram OIDC: TELEGRAM_LOGIN_IOS=1 қойылғанда ғана қосылады", async () => {
    const fakeDb = {} as ReturnType<typeof createDb>["db"];
    const baseEnv = { DATABASE_URL: "x", BOT_TOKEN: TOKEN, NODE_ENV: "test", TELEGRAM_LOGIN_CLIENT_ID: "2029949726", TELEGRAM_LOGIN_REDIRECT: "https://app2029949726-login.tg.dev/tglogin" };
    const off = appLinkRoutes(loadConfig(baseEnv), fakeDb);
    const offIos = await (await off.request("/v1/app/config?platform=ios")).json();
    const offAnd = await (await off.request("/v1/app/config?platform=android")).json();
    expect(offIos.auth.telegramLogin).toBeNull();
    expect(offAnd.auth.telegramLogin).toEqual({ clientId: "2029949726", redirectUri: "https://app2029949726-login.tg.dev/tglogin" });
    const on = appLinkRoutes(loadConfig({ ...baseEnv, TELEGRAM_LOGIN_IOS: "1" }), fakeDb);
    const onIos = await (await on.request("/v1/app/config?platform=ios")).json();
    expect(onIos.auth.telegramLogin).toEqual({ clientId: "2029949726", redirectUri: "https://app2029949726-login.tg.dev/tglogin" });
  });
  it("iOS Google Sign-In: GOOGLE_IOS_CLIENT_ID берілгенде ғана iOS-та қосылады", async () => {
    const fakeDb = {} as ReturnType<typeof createDb>["db"];
    const webOnly = appLinkRoutes(loadConfig({ DATABASE_URL: "x", BOT_TOKEN: TOKEN, NODE_ENV: "test", GOOGLE_CLIENT_IDS: "web.apps.googleusercontent.com" }), fakeDb);
    const iosOff = await (await webOnly.request("/v1/app/config?platform=ios")).json();
    const andOn = await (await webOnly.request("/v1/app/config?platform=android")).json();
    expect(iosOff.auth).toMatchObject({ google: false, googleIosClientId: null });
    expect(andOn.auth).toMatchObject({ google: true, googleClientId: "web.apps.googleusercontent.com" });
    const withIos = appLinkRoutes(loadConfig({ DATABASE_URL: "x", BOT_TOKEN: TOKEN, NODE_ENV: "test", GOOGLE_CLIENT_IDS: "web.apps.googleusercontent.com", GOOGLE_IOS_CLIENT_ID: "123-ios.apps.googleusercontent.com" }), fakeDb);
    const iosOn = await (await withIos.request("/v1/app/config?platform=ios")).json();
    expect(iosOn.auth).toMatchObject({ google: true, googleIosClientId: "123-ios.apps.googleusercontent.com" });
  });
});

d("applinks: маршруттар", () => {
  const base = { DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test" };
  let dbh: ReturnType<typeof createDb>;
  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(loadConfig(base));
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("/r/pay/:id → medeo://pay/:id; қате ID — 404", async () => {
    const app = createApp(loadConfig(base), dbh.db);
    const r = await app.request(`/r/pay/${ID}`);
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe(`medeo://pay/${ID}`);
    expect(await r.text()).toContain(`medeo://pay/${ID}`);
    expect((await app.request("/r/pay/../../x")).status).toBe(404);
    expect((await app.request("/r/pay/not-a-uuid")).status).toBe(404);
  });

  it("Universal Links / App Links: баптаусыз — 404, баптаумен — дұрыс JSON", async () => {
    const off = createApp(loadConfig(base), dbh.db);
    expect((await off.request("/.well-known/apple-app-site-association")).status).toBe(404);
    expect((await off.request("/.well-known/assetlinks.json")).status).toBe(404);
    const on = createApp(loadConfig({ ...base, APPLE_TEAM_ID: "ABCDE12345", APPLE_BUNDLE_ID: "medeo.app", ANDROID_PACKAGE: "medeo.app", ANDROID_CERT_SHA256: "AA:BB:CC" }), dbh.db);
    const aasa = await (await on.request("/.well-known/apple-app-site-association")).json();
    expect(aasa.applinks.details[0].appIDs).toEqual(["ABCDE12345.medeo.app"]);
    expect(aasa.applinks.details[0].components).toContainEqual({ "/": "/b/*" });
    const al = await (await on.request("/.well-known/assetlinks.json")).json();
    expect(al[0].target).toMatchObject({ namespace: "android_app", package_name: "medeo.app", sha256_cert_fingerprints: ["AA:BB:CC"] });
  });

  it("GET /v1/app/config — кірусіз; ескі нұсқа: updateRequired және API 426; веб тексерілмейді", async () => {
    const cfg = loadConfig({ ...base, APP_MIN_VERSION_IOS: "1.2.0", APP_STORE_URL: "https://apps.apple.com/app/id1" });
    const app = createApp(cfg, dbh.db);
    const conf = await (await app.request("/v1/app/config?platform=ios&version=1.1.9")).json();
    expect(conf).toMatchObject({ ok: true, updateRequired: true, minVersion: { ios: "1.2.0", android: null }, auth: { phone: false, apple: false, google: false, telegram: true } });
    expect((await (await app.request("/v1/app/config?platform=ios&version=1.2.0")).json()).updateRequired).toBe(false);
    const old = await app.request("/v1/me", { headers: { "X-App-Platform": "ios", "X-App-Version": "1.0.0", Authorization: "Bearer x" } });
    expect(old.status).toBe(426);
    expect(await old.json()).toMatchObject({ error: "update_required", minVersion: "1.2.0", storeUrl: "https://apps.apple.com/app/id1" });
    // Google: бірінші ID (Web клиенті) қосымшаға беріледі; бапталмаса — null
    expect(conf.auth.googleClientId).toBeNull();
    const g = createApp(loadConfig({ ...base, GOOGLE_CLIENT_IDS: "web.apps.googleusercontent.com, ios.apps.googleusercontent.com" }), dbh.db);
    expect((await (await g.request("/v1/app/config")).json()).auth).toMatchObject({ google: true, googleClientId: "web.apps.googleusercontent.com" });
    // Жаңа нұсқа әрі қарай өтеді (бұл жерде — жарамсыз сессия, 401)
    expect((await app.request("/v1/me", { headers: { "X-App-Platform": "ios", "X-App-Version": "1.3.0", Authorization: "Bearer x" } })).status).toBe(401);
    // Панель, Басқару: X-App-Platform жоқ — нұсқа тексерілмейді
    const tma = "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 8801, first_name: "Мини" }) }, TOKEN);
    expect((await app.request("/v1/me", { headers: { Authorization: tma, "X-App-Version": "0.0.1" } })).status).toBe(200);
  });
});
