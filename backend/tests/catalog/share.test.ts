// Бөлісу беттері (OG алдын ала көрінісі), аккаунтты жою беті (Google Play), веб-сессия, push badge (2026-11-30). TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { featuresOn } from "../on.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { makeNotifier } from "../../src/notify/index.js";
import { makePush } from "../../src/notify/push.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;
const json = (body: unknown, headers: Record<string, string> = {}, method = "POST") => ({ method, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

d("Бөлісу беттері және аккаунтты жою беті", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", PUBLIC_URL: "https://api.medeo.test", PLAY_STORE_URL: "https://play.google.com/store/apps/details?id=medeo.app" });
  let dbh: ReturnType<typeof createDb>; let app: ReturnType<typeof createApp>;
  const q = (s: string, p: unknown[] = []) => dbh.pool.query(s, p);
  const tma = (id: number) => ({ Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "Адам" }) }, TOKEN) });

  beforeAll(async () => {
    const c = new pg.Client({ connectionString: URL }); await c.connect();
    await c.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await c.end();
    await runMigrations(URL!, "disable"); dbh = createDb(cfg); await seedCatalog(dbh.db); await featuresOn(dbh.db); app = createApp(cfg, dbh.db);
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("ұсыныс беті: OG тегтері, баға, қосымшаны ашатын және Google Play батырмасы; кірусіз ашылады; жоқ — 404", async () => {
    const o = (await q("select f.slug, f.title, v.name from app.offers f join app.venues v on v.id = f.venue_id where f.status = 'active' limit 1")).rows[0];
    const r = await app.request(`/o/${o.slug}`);
    expect(r.status).toBe(200);
    const h = await r.text();
    expect(h).toContain(`<meta property="og:title" content="${o.title.replace(/&/g, "&amp;")} — ${o.name.replace(/&/g, "&amp;")}"`);
    expect(h).toContain("og:description");
    expect(h).toContain(`medeo://open?start=offer_${o.slug}`);
    expect(h).toContain("play.google.com");
    expect(r.headers.get("cache-control")).toContain("max-age=300");
    expect((await app.request("/o/none-such")).status).toBe(404);
    expect((await app.request("/o/<script>")).status).toBe(404);
  });

  it("мекеме беті және сыйлық беті (хабарламасыз, noindex)", async () => {
    const v = (await q("select slug, name from app.venues where status = 'active' limit 1")).rows[0];
    const vh = await (await app.request(`/v/${v.slug}`)).text();
    expect(vh).toContain(`medeo://open?start=venue_${v.slug}`);
    const from = tma(9301);
    const b = await (await app.request("/v1/purchases", json({ offerSlug: "doner", idempotencyKey: "share-gift-0001", gift: { message: "ҚҰПИЯ ХАБАР" } }, from))).json();
    const g = await app.request(`/gift/${b.gift.code}`);
    const gh = await g.text();
    expect(g.status).toBe(200);
    expect(gh).toContain("Сізге сыйлық");
    expect(gh).toContain(`medeo://open?start=gift_${b.gift.code}`);
    expect(gh).not.toContain("ҚҰПИЯ ХАБАР");
    expect(gh).toContain('name="robots" content="noindex"');
  });

  it("/app/<кілт>: қызметкер — панельге, ұсыныс/мекеме/сыйлық — өз бетіне, пакет/чек/жапсырма — «Қосымшада ашу»; Telegram мини аппына сілтеме жоқ", async () => {
    const id = "0b9c1d7e-1111-4222-8333-944455556666";
    const to = async (k: string) => (await app.request(`/app/${k}`)).headers.get("location");
    const P = "https://medeo-panel.vercel.app";
    expect(await to("staff_482913")).toBe(`${P}/join/482913`);
    expect(await to(`vo_${id}`)).toBe(`${P}/orders?o=${id}`);
    expect(await to(`vc_${id}`)).toBe(`${P}/complaints?c=${id}`);
    for (const [k, path] of [["v_home", "/"], ["v_report", "/money"], ["v_team", "/staff"], ["v_reviews", "/reviews"], ["v_offers", "/offers"], ["v_new", "/apply"], ["v_apply", "/apply"]]) expect(await to(k)).toBe(P + path);
    expect(await to("offer_doner")).toBe("/o/doner"); expect(await to("venue_damdi")).toBe("/v/damdi"); expect(await to("gift_ab12cd34")).toBe("/gift/ab12cd34");
    expect((await app.request("/app")).headers.get("location")).toBe("/app/home");
    for (const [k, title] of [[`pk_${id}`, "Пакетіңіз"], [`or_${id}`, "Тапсырысыңыз"], ["rc_100001", "Medeo чегі"], ["b_A1B2C3", "Пакетпен төлеу"], ["p_bonus", "Medeo қосымшасы"], [`pay_${id}`, "Төлеміңіз"]]) {
      const r = await app.request(`/app/${k}`); const h = await r.text();
      expect(r.status).toBe(200); expect(h).toContain(`<h1>${title}</h1>`); expect(h).toContain(`href="medeo://open?start=${k}"`); expect(h).toContain("play.google.com"); expect(h).not.toContain("t.me/");
    }
    const bad = await (await app.request(`/app/${encodeURIComponent('"><script>x')}`)).text();
    expect(bad).toContain('href="medeo://open?start=home"'); expect(bad).not.toContain("<script>x");
    // Дүкен сілтемелері әлі жоқ болса — «жақында шығады» және сайт
    const none = await (await createApp(loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test" }), dbh.db).request("/app/home")).text();
    expect(none).toContain("жақында шығады"); expect(none).toContain("medeo-site.vercel.app"); expect(none).toContain('href="medeo://open?start=home"');
  });

  it("жою беті ашылады; телефон өрісі жоқ, Telegram арқылы кіріп, аккаунт жойылады", async () => {
    const page = await (await app.request("/account/delete")).text();
    expect(page).toContain("Аккаунтты жою");
    expect(page).toContain('platform:"web"');
    expect(page).toContain('maxlength="4"');
    expect(page).toContain("/v1/auth/logout");
    expect(page).toContain("locked:");
    expect(page).toContain("too_many_requests:");
    expect(page).not.toContain("/v1/auth/phone");
    const st = await (await app.request("/v1/auth/telegram/link", json({}))).json();
    await q("update app.tg_logins set tg_user = $2::jsonb, confirmed_at = now() where token_hash = encode(sha256($1::bytea), 'hex')", [st.token, JSON.stringify({ id: 939901, first_name: "Жойылатын" })]);
    const v = await app.request("/v1/auth/telegram/link/poll", json({ token: st.token, client: { platform: "web", device: "account-delete" } }));
    expect(v.status).toBe(200);
    const tok = (await v.json()).session.accessToken as string;
    expect((await q("select platform from app.auth_sessions order by created_at desc limit 1")).rows[0].platform).toBe("web");
    const del = await app.request("/v1/me", json({ confirm: "DELETE" }, { Authorization: "Bearer " + tok }, "DELETE"));
    expect(del.status).toBe(200);
  });

  it("жою беті: Telegram-ға аккаунт жоқ болса — жаңасы ашылмайды, 404 account_not_found", async () => {
    const page = await (await app.request("/account/delete")).text();
    expect(page).toContain("existingOnly:true");
    expect(page).toContain("account_not_found");
    const before = (await q("select count(*)::int as n from app.users")).rows[0].n;
    const st = await (await app.request("/v1/auth/telegram/link", json({}))).json();
    // Расталмағанша аккаунт бар-жоғы ашылмайды
    const pend = await app.request("/v1/auth/telegram/link/poll", json({ token: st.token, existingOnly: true, client: { platform: "web" } }));
    expect(pend.status).toBe(202);
    await q("update app.tg_logins set tg_user = $2::jsonb, confirmed_at = now() where token_hash = encode(sha256($1::bytea), 'hex')", [st.token, JSON.stringify({ id: 939902, first_name: "Жоқ" })]);
    const v = await app.request("/v1/auth/telegram/link/poll", json({ token: st.token, existingOnly: true, client: { platform: "web", device: "account-delete" } }));
    expect(v.status).toBe(404);
    expect((await v.json()).error).toBe("account_not_found");
    expect((await q("select count(*)::int as n from app.users")).rows[0].n).toBe(before);
    // Бар аккаунт — кіреді
    await q("insert into app.users (first_name, telegram_id, source) values ('Бар', 939903, 'app')");
    const st2 = await (await app.request("/v1/auth/telegram/link", json({}))).json();
    await q("update app.tg_logins set tg_user = $2::jsonb, confirmed_at = now() where token_hash = encode(sha256($1::bytea), 'hex')", [st2.token, JSON.stringify({ id: 939903, first_name: "Бар" })]);
    const v2 = await app.request("/v1/auth/telegram/link/poll", json({ token: st2.token, existingOnly: true, client: { platform: "web" } }));
    expect(v2.status).toBe(200);
    expect((await v2.json()).isNew).toBe(false);
  });

  it("push badge: оқылмаған хабарлар саны", async () => {
    await app.request("/v1/me", { headers: tma(9302) });
    const uid = (await q("select id from app.users where telegram_id = 9302")).rows[0].id as string;
    await q("insert into app.push_tokens (token, user_id, platform) values ('ExponentPushToken[badge]', $1, 'ios')", [uid]);
    const sent: { badge?: number }[][] = [];
    const push = makePush(dbh.db, async (msgs) => { sent.push(msgs as { badge?: number }[]); return { data: (msgs as unknown[]).map(() => ({ status: "ok" as const })) }; });
    const n = makeNotifier(dbh.db, async () => {}, { push });
    await n.toUser(uid, "бір"); await n.toUser(uid, "екі");
    expect(sent.map((x) => x[0].badge)).toEqual([1, 2]);
  });
});
