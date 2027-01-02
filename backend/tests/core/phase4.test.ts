// 4-кезең (46-құжат): кіру/біріктіру (#24), биометрия (#25), аккаунт жою (#26), хабарламалар (#27–#28), сілтемелер (#29).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { createSign, generateKeyPairSync } from "node:crypto";
import { loadConfig } from "../../src/core/config.js";
import { signInitData } from "../../src/auth/telegram.js";
import type { Jwk } from "../../src/auth/oidc.js";
import { makeNotifier, type Msg } from "../../src/notify/index.js";
import { memoryPush } from "../../src/notify/push.js";
import { panelPath, startUrl } from "../../src/core/links.js";
import { tgAttach } from "../tg.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...(publicKey.export({ format: "jwk" }) as Jwk), kid: "p4", alg: "RS256", use: "sig" };
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const googleJwt = (sub: string) => {
  const head = b64u({ alg: "RS256", kid: "p4", typ: "JWT" });
  const body = b64u({ iss: "https://accounts.google.com", aud: "g-web.apps", sub, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600, email: `${sub}@gmail.com`, email_verified: true });
  return `${head}.${body}.${createSign("RSA-SHA256").update(`${head}.${body}`).sign(privateKey).toString("base64url")}`;
};

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;
const now = () => Math.floor(Date.now() / 1000);
const json = (body: unknown, headers: Record<string, string> = {}, method = "POST") => ({ method, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

d("4-кезең: #24–#29 толық тексеру", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", GOOGLE_CLIENT_IDS: "g-web.apps", PANEL_URL: "https://panel.medeo.test" });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  const sent: Msg[] = [];
  const q = (s: string, p: unknown[] = []) => dbh.pool.query(s, p);
  const tma = (id: number, name = "Клиент") => ({ Authorization: "tma " + signInitData({ auth_date: String(now()), user: JSON.stringify({ id, first_name: name }) }, TOKEN) });
  const bearer = (t: string) => ({ Authorization: "Bearer " + t });
  const googleLogin = async (sub: string) => {
    const v = await app.request("/v1/auth/google", json({ idToken: googleJwt(sub), client: { platform: "android" } }));
    expect(v.status).toBe(200);
    return v.json();
  };

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL });
    await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await admin.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    app = createApp(cfg, dbh.db, { send: async (m) => { sent.push(m); }, auth: { jwks: async () => ({ keys: [jwk] }) } });
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("#24: applinks hides apple stub on android and ios without APPLE_CLIENT_IDS", async () => {
    const androidCfg = await (await app.request("/v1/app/config?platform=android&version=1.0.0")).json();
    const iosCfg = await (await app.request("/v1/app/config?platform=ios&version=1.0.0")).json();
    expect(androidCfg.auth.apple).toBe(false);
    expect(iosCfg.auth.apple).toBe(false);
    expect(iosCfg.support.telegram).toContain("?start=support");
  });

  it("#24: mergeEmptyInto moves Google identity and profile fields into existing account", async () => {
    const old = await (await app.request("/v1/me", { headers: tma(9401, "Айдос") })).json();
    await app.request("/v1/purchases", json({ offerSlug: "doner", idempotencyKey: "p4-merge-001" }, tma(9401, "Айдос")));
    const fresh = await googleLogin("g-p4-merge-1");
    await q("update app.users set phone = '+77080009401' where id = $1", [fresh.user.id]);
    const attach = await tgAttach(app, dbh.pool, { id: 9401, first_name: "Айдос" }, bearer(fresh.session.accessToken));
    expect(attach.status).toBe(409);
    const aj = await attach.json();
    expect(aj.mergeable).toBe(true);
    const merged = await (await app.request("/v1/me/merge", json({ ticket: aj.ticket, client: { platform: "android" } }, bearer(fresh.session.accessToken)))).json();
    expect(merged.ok).toBe(true);
    expect(merged.user.id).toBe(old.user.id);
    const u = (await q("select phone from app.users where id = $1", [old.user.id])).rows[0];
    expect(u.phone).toBe("+77080009401");
  });

  it("#25: locked bio returns 423 locked instead of 403 bio_off and DELETE /me/pin/bio clears bio_hash", async () => {
    const h = tma(9402, "Дина");
    expect((await app.request("/v1/me/pin", json({ pin: "2580" }, h))).status).toBe(200);
    const pv = await (await app.request("/v1/me/pin/verify", json({ pin: "2580" }, h))).json();
    const bioRes = await (await app.request("/v1/me/pin/bio", json({}, { ...h, "X-Pin-Token": pv.pinToken }))).json();
    expect(bioRes.bio).toBeTruthy();
    // Lock account via 5 wrong PIN attempts
    for (let i = 0; i < 5; i++) await app.request("/v1/me/pin/verify", json({ pin: "9999" }, h));
    const bioLocked = await app.request("/v1/me/pin/verify", json({ bio: bioRes.bio }, h));
    expect(bioLocked.status).toBe(423);
    const blj = await bioLocked.json();
    expect(blj.error).toBe("locked");
    expect(blj.until).toBeTruthy();
    // Clear lock and test DELETE /me/pin/bio
    await q("update app.users set pin_failed = 0, pin_locked_until = null where telegram_id = 9402");
    expect((await app.request("/v1/me/pin/bio", json({}, h, "DELETE"))).status).toBe(200);
    const row = (await q("select bio_hash from app.users where telegram_id = 9402")).rows[0];
    expect(row.bio_hash).toBeNull();
  });

  it("#26: delete-preview, blockers (active_orders, pending_refunds, sole owner), auto-cancel sent orders, and transfer-owner", async () => {
    const h = tma(9403, "Нұрлан");
    const u = (await (await app.request("/v1/me", { headers: h })).json()).user;
    const buy = await (await app.request("/v1/purchases", json({ offerSlug: "doner", idempotencyKey: "p4-del-001" }, h))).json();
    const br = (await q("select id from app.branches where venue_id = (select venue_id from app.offers where slug = 'doner') limit 1")).rows[0].id;
    // Create accepted order -> blocker active_orders
    const ord = (await q("insert into app.orders (pack_id, user_id, branch_id, type, status, code, amount, fee_pct) values ($1, $2, $3, 'now', 'accepted', '4321', 1500, 10) returning id", [buy.pack.id, u.id, br])).rows[0].id;
    const prev1 = await (await app.request("/v1/me/delete-preview", { headers: h })).json();
    expect(prev1.blockers).toContain("active_orders");
    const del1 = await app.request("/v1/me", json({ confirm: "DELETE" }, h, "DELETE"));
    expect(del1.status).toBe(409);
    expect((await del1.json()).error).toBe("active_orders");
    // Move order back to 'sent' -> NOT a blocker, auto-cancelled on delete
    await q("update app.orders set status = 'sent' where id = $1", [ord]);
    const prev2 = await (await app.request("/v1/me/delete-preview", { headers: h })).json();
    expect(prev2.blockers).not.toContain("active_orders");
    expect(prev2.activePacks.count).toBe(1);
    const del2 = await app.request("/v1/me", json({ confirm: "DELETE" }, h, "DELETE"));
    expect(del2.status).toBe(200);
    expect((await q("select status from app.orders where id = $1", [ord])).rows[0].status).toBe("cancelled");

    // Sole owner of open venue -> blocked; transfer-owner -> allowed
    const o1 = (await (await app.request("/v1/me", { headers: tma(9404, "Ие1") })).json()).user;
    const o2 = (await (await app.request("/v1/me", { headers: tma(9405, "Ие2") })).json()).user;
    const v = (await q("insert into app.venues (slug, name, kind, city, status) values ('p4-venue', 'P4 Cafe', 'coffee', 'Қарағанды', 'active') returning id")).rows[0].id;
    await q("insert into app.venue_staff (venue_id, user_id, role, status) values ($1, $2, 'owner', 'active'), ($1, $3, 'manager', 'active')", [v, o1.id, o2.id]);
    expect((await app.request("/v1/me", json({ confirm: "DELETE" }, tma(9404), "DELETE"))).status).toBe(409);
    // Manager can delete freely
    const tr = await app.request(`/v1/venue/${v}/transfer-owner`, json({ userId: o2.id, leave: true }, tma(9404)));
    expect(tr.status).toBe(200);
    expect((await app.request("/v1/me", json({ confirm: "DELETE" }, tma(9404), "DELETE"))).status).toBe(200);
  });

  it("#27: audience separation between client and venue inbox + non-telegram staff included", async () => {
    const sess = await googleLogin("p4-staff-no-tg");
    const u = sess.user;
    const v = (await q("select id from app.venues where slug = 'p4-venue'")).rows[0].id;
    await q("insert into app.venue_staff (venue_id, user_id, role, status) values ($1, $2, 'cashier', 'active')", [v, u.id]);
    const mem = memoryPush(dbh.db);
    await q("insert into app.push_tokens (token, user_id, platform) values ('ExponentPushToken[p4staff0001]', $1, 'android')", [u.id]);
    const n = makeNotifier(dbh.db, async () => {}, { panelUrl: "https://panel.medeo.test", push: mem.push });
    await n.toVenue(v, "Жаңа хабар");
    await q("insert into app.user_inbox (user_id, audience, venue_id, text_kk, text_ru, start) values ($1, 'venue', $2, 'Мекеме хабары', 'Сообщение заведения', 'v_home')", [u.id, v]);
    await q("insert into app.user_inbox (user_id, audience, text_kk, text_ru, start) values ($1, 'client', 'Клиент хабары', 'Сообщение клиента', 'p_packs')", [u.id]);
    const clientInbox = await (await app.request("/v1/me/inbox", { headers: tma(9406, "X") })).json();
    const ci = await (await app.request("/v1/me/inbox", { headers: bearer(sess.session.accessToken) })).json();
    expect(ci.items.every((x: { text: string }) => x.text.includes("Клиент"))).toBe(true);
    const vi = await (await app.request(`/v1/venue/${v}/inbox`, { headers: bearer(sess.session.accessToken) })).json();
    expect(vi.unread).toBe(1);
    expect(vi.items[0].kk).toBe("Мекеме хабары");
    expect((await app.request(`/v1/venue/${v}/inbox/read`, json({ id: vi.items[0].id }, bearer(sess.session.accessToken)))).status).toBe(200);
    const vi2 = await (await app.request(`/v1/venue/${v}/inbox`, { headers: bearer(sess.session.accessToken) })).json();
    expect(vi2.unread).toBe(0);
    void clientInbox;
  });

  it("#28: push returning 0 falls back to Telegram and #29 panelPath/startUrl include ?v=", async () => {
    await app.request("/v1/me", { headers: tma(9407, "Алия") });
    const uid = (await q("select id from app.users where telegram_id = 9407")).rows[0].id as string;
    await q("insert into app.push_tokens (token, user_id, platform) values ('ExponentPushToken[p4fail00001]', $1, 'ios')", [uid]);
    const tg: number[] = [];
    const zeroPush = { has: async () => true, send: async () => 0 };
    const n = makeNotifier(dbh.db, async (m) => { tg.push(m.chatId); }, { push: zeroPush });
    await n.toUser(uid, "fallback тест", "p_packs");
    expect(tg).toEqual([9407]);

    expect(panelPath("vo_123", "venue-uuid")).toBe("/orders?o=123&v=venue-uuid");
    expect(startUrl(cfg, "v_reviews", "venue-uuid")).toBe("https://panel.medeo.test/reviews?v=venue-uuid");
  });
});
