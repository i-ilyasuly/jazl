// Нативті қосымшаның кіру жолдары (0044): телефон (SMS-код), Apple, Google, Telegram Login, сессия (refresh ауысуы), кіру жолдарын байлау.
// Жергілікті PostgreSQL-ға қарсы: TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createSign, generateKeyPairSync } from "node:crypto";
import { createApp } from "../src/app.js";
import { createDb } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";
import { signInitData } from "../src/auth/telegram.js";
import { tgAttach, tgSignIn } from "./tg.js";
import { loadConfig } from "../src/config.js";
import { normalizePhone, testSms } from "../src/auth/native.js";
import type { Jwk } from "../src/auth/oidc.js";
import { Hono } from "hono";
import { botRoutes } from "../src/bot/handler.js";
import { webhookSecret } from "../src/bot/api.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;

// Жасанды Apple/Google кілттері: тест өз JWKS-ін береді, желіге шықпайды
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...(publicKey.export({ format: "jwk" }) as Jwk), kid: "k1", alg: "RS256", use: "sig" };
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function idToken(claims: Record<string, unknown>, kid = "k1") {
  const head = b64u({ alg: "RS256", kid, typ: "JWT" }), body = b64u(claims);
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(privateKey).toString("base64url");
  return `${head}.${body}.${sig}`;
}
const now = () => Math.floor(Date.now() / 1000);
const client = { platform: "ios", device: "iPhone 15", appVersion: "1.0.0" } as const;
const json = (body: unknown, headers: Record<string, string> = {}) => ({ method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

d("Нативті кіру", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", SMS_PROVIDER: "test",
    APPLE_CLIENT_IDS: "medeo.app", GOOGLE_CLIENT_IDS: "google-ios.apps.googleusercontent.com,google-android.apps.googleusercontent.com",
    TELEGRAM_LOGIN_CLIENT_ID: "7700112233", TELEGRAM_LOGIN_REDIRECT: "https://app77-login.tg.dev/tglogin", AUTH_REVIEW_PHONE: "+77000000001", AUTH_REVIEW_CODE: "246810" });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  const sms = testSms();
  const jwksCalls: string[] = [];
  const q = (s: string, p: unknown[] = []) => dbh.pool.query(s, p);

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(cfg);
    app = createApp(cfg, dbh.db, { auth: { sms: sms.send, jwks: async (u) => { jwksCalls.push(u); return { keys: [jwk] }; } } });
  });
  afterAll(async () => { await dbh?.pool.end(); });

  const startPhone = async (phone: string) => app.request("/v1/auth/phone/start", json({ phone }));
  const verifyPhone = async (phone: string, code: string) => app.request("/v1/auth/phone/verify", json({ phone, code, client }));
  const bearer = (t: string) => ({ Authorization: "Bearer " + t });
  async function phoneLogin(phone: string) {
    const s = await (await startPhone(phone)).json();
    const v = await verifyPhone(phone, s.devCode);
    expect(v.status).toBe(200);
    return v.json();
  }

  it("нөмірді қалыпқа келтіру: тек Қазақстан ұялы нөмірі", () => {
    expect(normalizePhone("+7 701 234 45 12")).toBe("+77012344512");
    expect(normalizePhone("87012344512")).toBe("+77012344512");
    expect(normalizePhone("7012344512")).toBe("+77012344512");
    expect(normalizePhone("+7 912 345 67 89")).toBeNull(); // Ресей
    expect(normalizePhone("+1 202 555 0100")).toBeNull();
  });

  it("SMS өшірулі болса — 503 phone_disabled", async () => {
    const cfgOff = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test" });
    const res = await createApp(cfgOff, dbh.db).request("/v1/auth/phone/start", json({ phone: "+77010000000" }));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("phone_disabled");
  });

  it("телефон: код → қате код (әрекет саны) → дұрыс код → сессия → /v1/me", async () => {
    const phone = "+77011112233";
    const s = await (await startPhone("8 701 111 22 33")).json();
    expect(s.ok).toBe(true);
    expect(s.devCode).toMatch(/^\d{6}$/);
    expect(s.phone).toBe("+7 701 ••• •• 33");
    expect(sms.sent.at(-1)?.phone).toBe(phone);
    expect(sms.sent.at(-1)?.text).toContain(s.devCode);
    // Дерекқорда кодтың өзі жоқ
    const raw = (await q("select code_hash from app.otp_codes where phone = $1", [phone])).rows[0].code_hash as string;
    expect(raw).not.toContain(s.devCode);
    const wrong = s.devCode === "000000" ? "111111" : "000000";
    const bad = await verifyPhone(phone, wrong);
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: "bad_code", left: 4 });
    const ok = await (await verifyPhone(phone, s.devCode)).json();
    expect(ok.isNew).toBe(true);
    expect(ok.session.accessToken).toMatch(/^m1\./);
    const me = await app.request("/v1/me", { headers: bearer(ok.session.accessToken) });
    expect(me.status).toBe(200);
    expect((await me.json()).user.id).toBe(ok.user.id);
    // Код бір рет қана
    expect((await verifyPhone(phone, s.devCode)).status).toBe(400);
    // Қайта кіру — сол аккаунт
    await q("update app.otp_codes set created_at = created_at - interval '2 minutes' where phone = $1", [phone]);
    const again = await phoneLogin(phone);
    expect(again.isNew).toBe(false);
    expect(again.user.id).toBe(ok.user.id);
    const u = (await q("select telegram_id, phone, first_platform from app.users where id = $1", [ok.user.id])).rows[0];
    expect(u).toMatchObject({ telegram_id: null, phone, first_platform: "ios" });
  });

  it("телефон: 60 с ішінде қайта сұрау — too_soon; 5 қате әрекеттен кейін код жабылады", async () => {
    const phone = "+77019998877";
    const s = await (await startPhone(phone)).json();
    const again = await startPhone(phone);
    expect(again.status).toBe(429);
    expect((await again.json()).error).toBe("too_soon");
    const wrong = s.devCode === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) expect((await verifyPhone(phone, wrong)).status).toBe(400);
    expect((await verifyPhone(phone, wrong)).status).toBe(429);
    expect((await verifyPhone(phone, s.devCode)).status).toBe(429); // дұрыс код та енді өтпейді
  });

  it("сағатына 5 кодтан артық жіберілмейді", async () => {
    const phone = "+77015554433";
    for (let i = 0; i < 5; i++) {
      expect((await startPhone(phone)).status).toBe(200);
      await q("update app.otp_codes set created_at = created_at - interval '61 seconds' where phone = $1", [phone]);
    }
    const r = await startPhone(phone);
    expect(r.status).toBe(429);
    expect((await r.json()).error).toBe("too_many");
  });

  it("production ортасында код жауапта қайтпайды", async () => {
    const cfgProd = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "production", SMS_PROVIDER: "test" });
    const box = testSms();
    const res = await (await createApp(cfgProd, dbh.db, { auth: { sms: box.send } }).request("/v1/auth/phone/start", json({ phone: "+77017770011" }))).json();
    expect(res.ok).toBe(true);
    expect(res.devCode).toBeUndefined();
    expect(box.sent).toHaveLength(1);
  });

  it("дүкен тексерушісінің демо-нөмірі: SMS-сіз, тек белгіленген кодпен", async () => {
    const before = sms.sent.length;
    expect((await startPhone("+77000000001")).status).toBe(200);
    expect(sms.sent.length).toBe(before);
    expect((await verifyPhone("+77000000001", "111111")).status).toBe(400);
    expect((await verifyPhone("+77000000001", "246810")).status).toBe(200);
  });

  it("refresh: жаңа жұп, ескісі қайта келсе — сессия жабылады; logout", async () => {
    const l = await phoneLogin("+77012223344");
    const r1 = await app.request("/v1/auth/refresh", json({ refreshToken: l.session.refreshToken }));
    expect(r1.status).toBe(200);
    const s1 = (await r1.json()).session;
    expect(s1.refreshToken).not.toBe(l.session.refreshToken);
    expect((await app.request("/v1/me", { headers: bearer(s1.accessToken) })).status).toBe(200);
    // Бірден қайта келсе — бәсекелес сұрау деп есептеледі (жабылмайды)
    expect((await app.request("/v1/auth/refresh", json({ refreshToken: l.session.refreshToken }))).status).toBe(409);
    // 30 с өткен соң ескі refresh — ұрлық: сессия жабылады, жаңа access та жарамсыз
    await q("update app.auth_sessions set last_used_at = now() - interval '1 minute' where user_id = $1", [l.user.id]);
    const reuse = await app.request("/v1/auth/refresh", json({ refreshToken: l.session.refreshToken }));
    expect(reuse.status).toBe(401);
    expect((await reuse.json()).error).toBe("refresh_reused");
    expect((await app.request("/v1/me", { headers: bearer(s1.accessToken) })).status).toBe(401);
    // logout
    const l2 = await phoneLogin("+77013334455");
    expect((await app.request("/v1/auth/logout", json({ refreshToken: l2.session.refreshToken }))).status).toBe(200);
    expect((await app.request("/v1/me", { headers: bearer(l2.session.accessToken) })).status).toBe(401);
    expect((await app.request("/v1/auth/refresh", json({ refreshToken: l2.session.refreshToken }))).status).toBe(401);
  });

  it("қолдан жасалған / мерзімі өткен access токені өтпейді; Bearer-мен Басқаруға кіруге болмайды", async () => {
    const l = await phoneLogin("+77014445566");
    const [v, sid, exp] = l.session.accessToken.split(".");
    expect((await app.request("/v1/me", { headers: bearer(`${v}.${sid}.${Number(exp) + 3600}.AAAA`) })).status).toBe(401);
    expect((await app.request("/v1/me", { headers: bearer(`m1.${sid}.${now() - 10}.x`) })).status).toBe(401);
    expect((await app.request("/v1/admin/me", { headers: bearer(l.session.accessToken) })).status).toBe(401);
  });

  it("Apple: дұрыс токен → сессия; басқа aud / мерзімі өткен / қате nonce / бөтен кілт — 401", async () => {
    const base = { iss: "https://appleid.apple.com", aud: "medeo.app", sub: "001234.apple.user", iat: now(), exp: now() + 600, email: "x@privaterelay.appleid.com", email_verified: "true" };
    const ok = await app.request("/v1/auth/apple", json({ idToken: idToken({ ...base, nonce: "abcdefgh12345678" }), nonce: "abcdefgh12345678", firstName: "Айгерім", client }));
    expect(ok.status).toBe(200);
    const j = await ok.json();
    expect(j.user.firstName).toBe("Айгерім");
    expect(jwksCalls[0]).toBe("https://appleid.apple.com/auth/keys");
    // Екінші кіру: аты берілмесе де аккаунт сол
    const again = await (await app.request("/v1/auth/apple", json({ idToken: idToken(base), client }))).json();
    expect(again.user.id).toBe(j.user.id);
    expect(again.isNew).toBe(false);
    const cases: [Record<string, unknown>, string, string?][] = [
      [{ ...base, aud: "com.other.app" }, "audience"],
      [{ ...base, exp: now() - 3600 }, "expired"],
      [{ ...base, iss: "https://evil.example" }, "issuer"],
      [{ ...base, nonce: "zzzzzzzzzzzzzzzz" }, "nonce", "abcdefgh12345678"],
    ];
    for (const [cl, reason, nonce] of cases) {
      const r = await app.request("/v1/auth/apple", json({ idToken: idToken(cl), ...(nonce ? { nonce } : {}), client }));
      expect(r.status).toBe(401);
      expect((await r.json()).reason).toBe(reason);
    }
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    const head = b64u({ alg: "RS256", kid: "k1" }), body = b64u(base);
    const forged = `${head}.${body}.${createSign("RSA-SHA256").update(`${head}.${body}`).sign(other).toString("base64url")}`;
    expect((await (await app.request("/v1/auth/apple", json({ idToken: forged, client }))).json()).reason).toBe("signature");
    const noneAlg = `${b64u({ alg: "none", kid: "k1" })}.${body}.x`;
    expect((await (await app.request("/v1/auth/apple", json({ idToken: noneAlg, client }))).json()).reason).toBe("alg");
  });

  it("Google: Android клиент ID-сімен кіру, Apple баптаусыз болса — 503", async () => {
    const t = idToken({ iss: "https://accounts.google.com", aud: "google-android.apps.googleusercontent.com", sub: "1098765", iat: now(), exp: now() + 600, email: "a@gmail.com", email_verified: true, given_name: "Ерлан" });
    const r = await (await app.request("/v1/auth/google", json({ idToken: t, client: { platform: "android" } }))).json();
    expect(r.ok).toBe(true);
    expect(r.user.firstName).toBe("Ерлан");
    const cfgNo = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test" });
    expect((await createApp(cfgNo, dbh.db).request("/v1/auth/apple", json({ idToken: t, client }))).status).toBe(503);
  });

  it("Telegram-ның ресми кіруі (OIDC): мини апптағы сол аккаунт ашылады; id жоқ, бөтен бот не ескі токен — кірмейді", async () => {
    const tg = (x: Record<string, unknown> = {}) => idToken({ iss: "https://oauth.telegram.org", aud: "7700112233", sub: "1234123412341234123", iat: now(), exp: now() + 600, id: 900777, name: "Айгерім С", given_name: "Айгерім", family_name: "С", preferred_username: "aika", picture: "https://t.me/i/x.jpg", ...x });
    const go = (t: string) => app.request("/v1/auth/telegram/oidc", json({ idToken: t, client: { platform: "android" } }));
    // Бұрын мини апптан кірген адам
    const tma = "tma " + signInitData({ auth_date: String(now()), user: JSON.stringify({ id: 900777, first_name: "Айгерім" }) }, TOKEN);
    const mini = (await (await app.request("/v1/me", { headers: { Authorization: tma } })).json()).user;
    const r = await (await go(tg())).json();
    expect(r).toMatchObject({ ok: true, isNew: false, user: { id: mini.id, telegram: true } });
    // Алғаш келген адам: аты-жөні толады, екінші рет сол аккаунт
    const a = await (await go(tg({ id: "900778", given_name: undefined, name: "Нұрлан" }))).json(), b = await (await go(tg({ id: 900778 }))).json();
    expect(a).toMatchObject({ isNew: true, user: { firstName: "Нұрлан", username: "aika" } }); expect(b).toMatchObject({ isNew: false, user: { id: a.user.id } });
    for (const [bad, reason] of [[tg({ id: undefined }), "no_id"], [tg({ aud: "999" }), "audience"], [tg({ iss: "https://accounts.google.com" }), "issuer"], [tg({ exp: now() - 3600 }), "expired"]] as const) {
      const x = await go(bad); expect(x.status).toBe(401); expect((await x.json()).reason).toBe(reason);
    }
    // Google-мен кірген аккаунтқа байлау: бос Telegram байланады, басқа аккаунттағысы — 409
    const g = await (await app.request("/v1/auth/google", json({ idToken: idToken({ iss: "https://accounts.google.com", aud: "google-android.apps.googleusercontent.com", sub: "g-tg-1", iat: now(), exp: now() + 600 }), client: { platform: "android" } }))).json();
    const link = (t: string) => app.request("/v1/me/identities/telegram/oidc", json({ idToken: t }, { Authorization: `Bearer ${g.session.accessToken}` }));
    expect((await link(tg()))?.status).toBe(409);
    expect(await (await link(tg({ id: 900779 }))).json()).toMatchObject({ ok: true });
    expect(await (await go(tg({ id: 900779 }))).json()).toMatchObject({ isNew: false, user: { id: g.user.id } });
    const off = createApp(loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test" }), dbh.db);
    expect((await off.request("/v1/auth/telegram/oidc", json({ idToken: tg(), client }))).status).toBe(503);
    const conf = async (x: typeof app, p: string) => (await (await x.request(`/v1/app/config?platform=${p}`)).json()).auth.telegramLogin;
    expect(await conf(app, "android")).toEqual({ clientId: "7700112233", redirectUri: "https://app77-login.tg.dev/tglogin" });
    expect(await conf(app, "ios")).toBeNull(); expect(await conf(off, "android")).toBeNull();
  });

  it("Telegram арқылы кіру — бот арқылы: кілт → /start login_… → «Иә, кіремін» → poll сессия береді (бір рет); «Бұл мен емес» — жабылады", async () => {
    const sentBot: { method: string; body: Record<string, unknown> }[] = [];
    const bot = new Hono(); bot.route("/bot", botRoutes(cfg, dbh.db, async (method, body) => { sentBot.push({ method, body: (body ?? {}) as Record<string, unknown> }); return { ok: true, result: true }; }));
    const upd = (u: object) => bot.request("/bot/webhook", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": webhookSecret(cfg) }, body: JSON.stringify(u) });
    const from = { id: 5551234, first_name: "Ерлан", last_name: "Б", username: "erlan_b", language_code: "kk" };
    const st = await (await app.request("/v1/auth/telegram/link", json({}))).json();
    expect(st.url).toBe(`https://t.me/Mmedeo_bot?start=login_${st.token}`);
    const poll = () => app.request("/v1/auth/telegram/link/poll", json({ token: st.token, client }));
    expect((await poll()).status).toBe(202);
    expect((await q("select count(*)::int n from app.tg_logins where token_hash = $1", [st.token])).rows[0].n).toBe(0); // кілт ашық сақталмайды
    await upd({ update_id: 1, message: { message_id: 1, chat: { id: from.id, type: "private" }, from, text: `/start login_${st.token}` } });
    const ask = sentBot.filter((x) => x.method === "sendMessage").at(-1)!.body;
    const btns = (ask.reply_markup as { inline_keyboard: { callback_data: string }[][] }).inline_keyboard.flat();
    expect(btns[0].callback_data).toMatch(/^tl:/);
    await upd({ update_id: 2, callback_query: { id: "c1", from, message: { message_id: 5, chat: { id: from.id } }, data: btns[0].callback_data } });
    const ok = await poll();
    expect(ok.status).toBe(200);
    const j = await ok.json();
    expect(j.session.accessToken).toBeTruthy();
    expect((await q("select telegram_id::text t from app.users where id = $1", [j.user.id])).rows[0].t).toBe("5551234");
    expect((await poll()).status).toBe(410); // бір рет
    // «Бұл мен емес»
    const st2 = await (await app.request("/v1/auth/telegram/link", json({}))).json();
    await upd({ update_id: 3, message: { message_id: 3, chat: { id: from.id, type: "private" }, from, text: `/start login_${st2.token}` } });
    const b2 = ((sentBot.filter((x) => x.method === "sendMessage").at(-1)!.body.reply_markup as { inline_keyboard: { callback_data: string }[][] }).inline_keyboard.flat());
    await upd({ update_id: 4, callback_query: { id: "c2", from, message: { message_id: 6, chat: { id: from.id } }, data: b2[1].callback_data } });
    expect((await app.request("/v1/auth/telegram/link/poll", json({ token: st2.token, client }))).status).toBe(410);
    // Жарамсыз кілт
    expect((await app.request("/v1/auth/telegram/link/poll", json({ token: "x", client }))).status).toBe(400);
  });

  it("бұрынғы мини апп клиенті (Telegram ID бар, телефоны жоқ) қосымшаға Telegram арқылы кірсе — сол аккаунты, пакеттері орнында", async () => {
    // Мини апп заманында ашылған аккаунт: users жолы ғана бар, кіру жолы (user_identities) жазылмаған
    const old = (await q("insert into app.users (telegram_id, first_name, lang) values (5550001, 'Дана', 'kk') returning id")).rows[0].id as string;
    const venue = (await q("insert into app.venues (slug, name, kind, city, status) values ('mini-old', 'Ескі', 'coffee', 'almaty', 'active') returning id")).rows[0].id;
    const offer = (await q("insert into app.offers (venue_id, slug, title, unit_name, kind, units, price, regular_unit_price, valid_days, status) values ($1, 'mini-old-latte', 'Латте', 'латте', 'coffee', 4, 4000, 1300, 30, 'active') returning id", [venue])).rows[0].id;
    await q("insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) values ($1, $2, 4, 3, 4000, 4000, now() + interval '10 days', 'active', 'purchase')", [old, offer]);
    const r = await (await tgSignIn(app, dbh.pool, { id: 5550001, first_name: "Дана" }, client)).json();
    expect(r).toMatchObject({ ok: true, isNew: false, user: { id: old } });
    const packs = (await (await app.request("/v1/packs", { headers: bearer(r.session.accessToken) })).json()).packs;
    expect(packs).toHaveLength(1);
    expect(packs[0]).toMatchObject({ unitsLeft: 3, unitsTotal: 4 });
  });

  it("кіру жолдарын байлау: Apple қосу, бөтен Telegram — 409, тізім, соңғы жол алынбайды", async () => {
    const l = await phoneLogin("+77016667788");
    const h = { ...bearer(l.session.accessToken) };
    const t = idToken({ iss: "https://appleid.apple.com", aud: "medeo.app", sub: "apple-link-1", iat: now(), exp: now() + 600 });
    expect((await app.request("/v1/me/identities/apple", json({ idToken: t }, h))).status).toBe(200);
    // Сол Apple-мен кіру → сол аккаунт
    expect((await (await app.request("/v1/auth/apple", json({ idToken: t, client }))).json()).user.id).toBe(l.user.id);
    // Басқа адамның Telegram-ы — 409
    const busy = await tgAttach(app, dbh.pool, { id: 5550001, first_name: "Дана" }, h);
    expect(busy.status).toBe(409);
    expect((await busy.json()).error).toBe("identity_in_use");
    // Өз Telegram-ын байлау — telegram_id жазылады, Telegram арқылы кірсе де сол аккаунт
    expect((await tgAttach(app, dbh.pool, { id: 5550002, first_name: "Әсем", username: "asem_t" }, h)).status).toBe(200);
    const tma = { Authorization: "tma " + signInitData({ auth_date: String(now()), user: JSON.stringify({ id: 5550002, first_name: "Әсем" }) }, TOKEN) };
    expect((await (await app.request("/v1/me", { headers: tma })).json()).user.id).toBe(l.user.id);
    const list = (await (await app.request("/v1/me/identities", { headers: h })).json()).identities.map((x: { provider: string }) => x.provider);
    expect(list.sort()).toEqual(["apple", "phone", "telegram"]);
    expect((await app.request("/v1/me/identities/telegram", { method: "DELETE", headers: h })).status).toBe(400);
    expect((await app.request("/v1/me/identities/apple", { method: "DELETE", headers: h })).status).toBe(200);
    // Тек телефон қалған аккаунт: соңғы жол алынбайды
    const solo = await phoneLogin("+77018889900");
    const del = await app.request("/v1/me/identities/phone", { method: "DELETE", headers: bearer(solo.session.accessToken) });
    expect(del.status).toBe(409);
    expect((await del.json()).error).toBe("last_method");
  });

  it("сессиялар тізімі, басқа құрылғыны шығару; push токені; атын өзгерту", async () => {
    const a = await phoneLogin("+77019990011");
    await q("update app.otp_codes set created_at = created_at - interval '2 minutes' where phone = '+77019990011'");
    const b = await phoneLogin("+77019990011");
    const ha = bearer(a.session.accessToken);
    const list = (await (await app.request("/v1/me/sessions", { headers: ha })).json()).sessions;
    expect(list).toHaveLength(2);
    expect(list.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
    const other = list.find((s: { current: boolean }) => !s.current).id;
    expect((await app.request("/v1/me/push-token", json({ token: "ExponentPushToken[abcdefghij]", platform: "ios" }, bearer(b.session.accessToken)))).status).toBe(200);
    expect((await q("select count(*)::int as n from app.push_tokens where user_id = $1", [a.user.id])).rows[0].n).toBe(1);
    expect((await app.request(`/v1/me/sessions/${other}`, { method: "DELETE", headers: ha })).status).toBe(200);
    expect((await app.request("/v1/me", { headers: bearer(b.session.accessToken) })).status).toBe(401);
    expect((await q("select count(*)::int as n from app.push_tokens where user_id = $1", [a.user.id])).rows[0].n).toBe(0);
    const p = await (await app.request("/v1/me", { method: "PATCH", headers: { ...ha, "Content-Type": "application/json" }, body: JSON.stringify({ firstName: "Айгерім", lastName: "Нұрланова" }) })).json();
    expect(p.user).toMatchObject({ firstName: "Айгерім", lastName: "Нұрланова" });
  });

  it("H5 · A2: басқа құрылғылардың бәрінен шығу — осы құрылғы қалады", async () => {
    const ph = "+77019990022";
    const a = await phoneLogin(ph);
    for (let i = 0; i < 2; i++) { await q(`update app.otp_codes set created_at = created_at - interval '2 minutes' where phone = '${ph}'`); await phoneLogin(ph); }
    const ha = bearer(a.session.accessToken);
    expect((await (await app.request("/v1/me/sessions", { headers: ha })).json()).sessions).toHaveLength(3);
    const r = await (await app.request("/v1/me/sessions/revoke-others", { method: "POST", headers: ha })).json();
    expect(r).toMatchObject({ ok: true, revoked: 2 });
    const left = (await (await app.request("/v1/me/sessions", { headers: ha })).json()).sessions;
    expect(left).toHaveLength(1);
    expect(left[0].current).toBe(true);
  });

  it("Telegram ID-сі жоқ клиент: каталог пен пакеттер жұмыс істейді, Telegram хабары жіберілмейді", async () => {
    const l = await phoneLogin("+77011230000");
    const h = bearer(l.session.accessToken);
    expect((await app.request("/v1/packs", { headers: h })).status).toBe(200);
    const sent: number[] = [];
    // Басқарудан клиентке хат (toUser): Telegram ID жоқ болса — ештеңе жіберілмейді, қате де жоқ
    const { makeNotifier } = await import("../src/notify.js");
    const n = makeNotifier(dbh.db, async (m) => { sent.push(m.chatId); });
    await n.toUser(l.user.id, "сынақ");
    expect(sent).toHaveLength(0);
    // Telegram ID бар клиентке — жіберіледі (салыстыру)
    const tg = (await q("select id from app.users where telegram_id = 5550001")).rows[0].id as string;
    await n.toUser(tg, "сынақ");
    expect(sent).toEqual([5550001]);
  });

  it("H7: Telegram-мен кірген клиент телефонды байлайды; басқа аккаунттың нөмірі — 409 (біріктірусіз)", async () => {
    const tma = { Authorization: "tma " + signInitData({ auth_date: String(now()), user: JSON.stringify({ id: 5550777, first_name: "Байлау" }) }, TOKEN) };
    const me = (await (await app.request("/v1/me", { headers: tma })).json()).user;
    const s1 = await (await app.request("/v1/me/identities/phone/start", json({ phone: "+77015550777" }, tma))).json();
    expect(s1.devCode).toMatch(/^\d{6}$/);
    expect((await app.request("/v1/me/identities/phone", json({ phone: "+77015550777", code: s1.devCode }, tma))).status).toBe(200);
    const after = (await (await app.request("/v1/me", { headers: tma })).json()).user;
    expect(after.id).toBe(me.id); expect(after.phone).toBeTruthy();
    const list = (await (await app.request("/v1/me/identities", { headers: tma })).json()).identities.map((x: { provider: string }) => x.provider);
    expect(list).toContain("phone");
    // Нөмір басқа аккаунтта — 409 identity_in_use, ешнәрсе біріктірілмейді
    await phoneLogin("+77015550888");
    await q("update app.otp_codes set created_at = created_at - interval '2 minutes' where phone = $1", ["+77015550888"]); // 60 с күтудің орнына
    const s2 = await (await app.request("/v1/me/identities/phone/start", json({ phone: "+77015550888" }, tma))).json();
    const r2 = await app.request("/v1/me/identities/phone", json({ phone: "+77015550888", code: s2.devCode }, tma));
    expect(r2.status).toBe(409); expect((await r2.json()).error).toBe("identity_in_use");
  });

  it("H4: телефонмен кірген клиент Telegram-ды бот арқылы байлайды; бөтен Telegram — 409 (біріктірусіз)", async () => {
    const a = await phoneLogin("+77015550901");
    const H = bearer(a.session.accessToken);
    const st = await (await app.request("/v1/auth/telegram/link", json({}))).json();
    const poll = () => app.request("/v1/me/identities/telegram/poll", json({ token: st.token }, H));
    expect((await poll()).status).toBe(202); // әлі расталмаған
    // Бот растауы (кірумен бірдей кілт): tg_user жазылады
    await q("update app.tg_logins set tg_user = $1::jsonb, confirmed_at = now() where token_hash = encode(sha256($2::bytea), 'hex')", [JSON.stringify({ id: 5550901, first_name: "Байлау", username: "bailau" }), st.token]);
    expect((await poll()).status).toBe(200);
    const me = (await (await app.request("/v1/me", { headers: H })).json()).user;
    expect(me.id).toBe(a.user.id); expect(me.telegram).toBeTruthy();
    expect((await poll()).status).toBe(410); // бір рет қана
    // Кіруге арналған poll бұл кілтпен енді сессия бермейді
    expect((await app.request("/v1/auth/telegram/link/poll", json({ token: st.token, client: { platform: "ios", device: "t", appVersion: "1.0.0" } }))).status).toBe(410);
    // Сол Telegram басқа аккаунтқа байланбайды
    const b = await phoneLogin("+77015550902");
    const st2 = await (await app.request("/v1/auth/telegram/link", json({}))).json();
    await q("update app.tg_logins set tg_user = $1::jsonb, confirmed_at = now() where token_hash = encode(sha256($2::bytea), 'hex')", [JSON.stringify({ id: 5550901, first_name: "Байлау" }), st2.token]);
    const r2 = await app.request("/v1/me/identities/telegram/poll", json({ token: st2.token }, bearer(b.session.accessToken)));
    expect(r2.status).toBe(409); expect((await r2.json()).error).toBe("identity_in_use");
    // Кірусіз — 401
    expect((await app.request("/v1/me/identities/telegram/poll", json({ token: st2.token }))).status).toBe(401);
  });
});
