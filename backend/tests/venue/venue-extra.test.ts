// Мекеме панелі (Figma 31–38, 2026-11-30): жүктеме торы, «Medeo кеңесі», тарихты CSV-ге жүктеу, мекемені уақытша тоқтату. TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { openSeedBranches } from "../helpers.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { insightTips } from "../../src/routes/venue/index.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;

describe("Medeo кеңесі (таза функция)", () => {
  it("бос терезе, үлкен көлем, аз сатылған ұсыныс — екі тілде; дерек аз болса кеңес жоқ", () => {
    const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, (_, h) => (h >= 12 && h <= 13 ? 10 : h >= 10 && h < 21 ? 3 : 0)));
    grid[1][15] = 0; grid[1][16] = 0; // сейсенбі 15:00–17:00 бос
    const tips = insightTips(grid, [{ title: "Тойымды · 4 донер", packs: 48, units_sold: 200, units_used: 170 }, { title: "Қой етінен донер · 4 дана", title_ru: "Донер из баранины", packs: 3, units_sold: 12, units_used: 4 }]);
    expect(tips.map((t) => t.kind)).toEqual(["offpeak", "bigger", "refresh"]);
    expect(tips[0].kk).toContain("Сейсенбі 15:00–17:00");
    expect(tips[0].ru).toContain("Вторник 15:00–17:00");
    expect(tips[1].kk).toContain("85%");
    expect(tips[2].ru).toContain("Донер из");
    expect(insightTips(Array.from({ length: 7 }, () => Array(24).fill(0)), [])).toEqual([]);
  });
});

d("Мекеме панелі: CSV, тоқтату, тор", () => {
  const OWNER = 901, CASHIER = 902;
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", MEDIA_DIR: "/tmp/medeo-media-test" });
  let dbh: ReturnType<typeof createDb>; let app: ReturnType<typeof createApp>;
  let venueId = ""; let branchId = ""; let donerId = "";
  const h = (id: number) => ({ Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "Адам" + id }) }, TOKEN), "Content-Type": "application/json" });
  const post = (path: string, body: object, id: number) => app.request(path, { method: "POST", headers: h(id), body: JSON.stringify(body) });
  const json = async (r: Response | Promise<Response>) => (await r).json();
  let n = 0; const key = () => "v-" + Date.now() + "-" + n++;

  beforeAll(async () => {
    const c = new pg.Client({ connectionString: URL }); await c.connect();
    await c.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await c.end();
    await runMigrations(URL!, "disable"); dbh = createDb(cfg); await seedCatalog(dbh.db); await openSeedBranches(dbh.pool); app = createApp(cfg, dbh.db);
    const r = (await dbh.pool.query("select v.id as v, b.id as b from app.venues v join app.branches b on b.venue_id = v.id where v.slug='damdi' limit 1")).rows[0];
    venueId = r.v; branchId = r.b;
    donerId = (await dbh.pool.query("select id from app.offers where slug='doner'")).rows[0].id;
    await post("/v1/venue/dev-join", { venueSlug: "damdi" }, OWNER);
    const inv = await json(post(`/v1/venue/${venueId}/invites`, {}, OWNER));
    await post("/v1/venue/join", { code: inv.code }, CASHIER);
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("талдауда 7×24 жүктеме торы және tips бар", async () => {
    const pack = (await json(post("/v1/purchases", { offerSlug: "doner", idempotencyKey: key() }, 911))).pack.id as string;
    const s = (await json(post("/v1/venue/qr", { branchId, offerId: donerId, units: 1 }, OWNER))).session;
    expect((await json(post("/v1/redeem", { packId: pack, qr: s.payload, units: 1, idempotencyKey: key() }, 911))).ok).toBe(true);
    const x = (await json(app.request(`/v1/venue/${venueId}/insights?period=week`, { headers: h(OWNER) }))).insights;
    expect(x.load.grid).toHaveLength(7);
    expect(x.load.grid[0]).toHaveLength(24);
    expect(x.load.grid.flat().reduce((a: number, b: number) => a + b, 0)).toBe(x.load.total);
    expect(Array.isArray(x.tips)).toBe(true);
  });

  it("CSV: иесіне — BOM, тақырып, жол; кассирге — 403", async () => {
    // Клиент аты формуладан басталса — Excel орындамауы үшін алдына ' қойылады (CSV injection)
    await dbh.pool.query("update app.users set first_name = '=HYPERLINK(1)' where telegram_id = 911");
    const r = await app.request(`/v1/venue/${venueId}/history.csv?days=7`, { headers: h(OWNER) });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/csv");
    expect(r.headers.get("content-disposition")).toContain("medeo-history-7d.csv");
    const bytes = new Uint8Array(await r.clone().arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM
    const t = await r.text();
    const lines = t.replace(/^\uFEFF/, "").split("\r\n");
    expect(lines[0]).toContain("Уақыты / Время");
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines[1]).toContain("QR");
    expect(t).toContain("'=HYPERLINK(1)");
    expect(t).not.toMatch(/(^|;)"?=HYPERLINK/m);
    expect((await app.request(`/v1/venue/${venueId}/history.csv`, { headers: h(CASHIER) })).status).toBe(403);
  });

  it("уақытша тоқтату: белсенді ұсыныстар тоқтайды, сатып алу жабық; қайта қосқанда тек солар оралады", async () => {
    // Мекеме өзі бұрын тоқтатқан ұсыныс тоқтаулы қалуы керек
    const other = (await dbh.pool.query("select id from app.offers where venue_id = $1 and status = 'active' and slug <> 'doner' limit 1", [venueId])).rows[0]?.id as string | undefined;
    if (other) await dbh.pool.query("update app.offers set status = 'paused' where id = $1", [other]);
    expect((await post(`/v1/venue/${venueId}/pause`, { on: true }, CASHIER)).status).toBe(403);
    const on = await json(post(`/v1/venue/${venueId}/pause`, { on: true }, OWNER));
    expect(on).toMatchObject({ ok: true, paused: true });
    expect(on.offers).toBeGreaterThanOrEqual(1);
    expect((await dbh.pool.query("select count(*)::int n from app.offers where venue_id = $1 and status = 'active'", [venueId])).rows[0].n).toBe(0);
    const buy = await json(post("/v1/purchases", { offerSlug: "doner", idempotencyKey: key() }, 912));
    expect(buy.ok).toBe(false);
    const off = await json(post(`/v1/venue/${venueId}/pause`, { on: false }, OWNER));
    expect(off.offers).toBe(on.offers);
    expect((await dbh.pool.query("select status from app.offers where id = $1", [donerId])).rows[0].status).toBe("active");
    if (other) expect((await dbh.pool.query("select status from app.offers where id = $1", [other])).rows[0].status).toBe("paused");
  });
});

d("Мекеме панелі: pulse (бүйір мәзір сандары, жаңа тапсырыс)", () => {
  const OWNER = 921;
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", MEDIA_DIR: "/tmp/medeo-media-test" });
  let dbh: ReturnType<typeof createDb>; let app: ReturnType<typeof createApp>; let venueId = ""; let branchId = "";
  const h = (id: number) => ({ Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "Адам" + id }) }, TOKEN), "Content-Type": "application/json" });
  beforeAll(async () => {
    const c = new pg.Client({ connectionString: URL }); await c.connect();
    await c.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await c.end();
    await runMigrations(URL!, "disable"); dbh = createDb(cfg); await seedCatalog(dbh.db); await openSeedBranches(dbh.pool); app = createApp(cfg, dbh.db);
    const r = (await dbh.pool.query("select v.id as v, b.id as b from app.venues v join app.branches b on b.venue_id = v.id where v.slug='damdi' limit 1")).rows[0];
    venueId = r.v; branchId = r.b;
    await app.request("/v1/venue/dev-join", { method: "POST", headers: h(OWNER), body: JSON.stringify({ venueSlug: "damdi" }) });
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("сандар және since-тен кейінгі жаңа тапсырыс; бөгдеге — 403", async () => {
    const p0 = await (await app.request(`/v1/venue/${venueId}/pulse`, { headers: h(OWNER) })).json();
    expect(p0.counts.offers).toBeGreaterThan(0);
    expect(p0.counts.staff).toBe(1);
    expect(p0.newOrders).toEqual([]);
    const since = p0.now as string;
    await new Promise((r) => setTimeout(r, 20));
    const pack = (await (await app.request("/v1/purchases", { method: "POST", headers: h(931), body: JSON.stringify({ offerSlug: "doner", idempotencyKey: "pulse-0001" }) })).json()).pack.id as string;
    const o = await app.request("/v1/orders", { method: "POST", headers: h(931), body: JSON.stringify({ packId: pack, branchId, type: "now", idempotencyKey: "pulse-o-0001" }) });
    expect(o.status).toBe(200);
    const p1 = await (await app.request(`/v1/venue/${venueId}/pulse?since=${encodeURIComponent(since)}`, { headers: h(OWNER) })).json();
    expect(p1.counts.ordersOpen).toBe(p0.counts.ordersOpen + 1);
    expect(p1.newOrders).toHaveLength(1);
    expect(p1.newOrders[0]).toHaveProperty("no");
    const p2 = await (await app.request(`/v1/venue/${venueId}/pulse?since=${encodeURIComponent(p1.now)}`, { headers: h(OWNER) })).json();
    expect(p2.newOrders).toHaveLength(0);
    expect((await app.request(`/v1/venue/${venueId}/pulse`, { headers: h(999) })).status).toBe(403);
  });
});
