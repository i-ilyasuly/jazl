// Іздеу, карта аймағы, дербес деректерді жүктеу (2026-11-30). TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;

d("Іздеу, карта, деректерді жүктеу", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test" });
  let dbh: ReturnType<typeof createDb>; let app: ReturnType<typeof createApp>;
  const q = (s: string, p: unknown[] = []) => dbh.pool.query(s, p);
  const tma = (id: number) => ({ Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "Айгерім" }) }, TOKEN), "Content-Type": "application/json" });

  beforeAll(async () => {
    const c = new pg.Client({ connectionString: URL }); await c.connect();
    await c.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await c.end();
    await runMigrations(URL!, "disable"); dbh = createDb(cfg); await seedCatalog(dbh.db); app = createApp(cfg, dbh.db);
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("кірусіз: бәрі, санат сүзгісі, мәтін (регистрсіз), беттеу", async () => {
    const all = await (await app.request("/v1/catalog/search?limit=50")).json();
    const active = (await q("select count(*)::int n from app.offers f join app.venues v on v.id = f.venue_id where f.status = 'active' and v.status = 'active'")).rows[0].n;
    expect(all.total).toBe(active);
    const coffee = await (await app.request("/v1/catalog/search?kind=coffee&limit=50")).json();
    expect(coffee.items.every((x: { kind: string }) => x.kind === "coffee")).toBe(true);
    const one = (await q("select f.title from app.offers f where f.status = 'active' limit 1")).rows[0].title as string;
    const word = one.split(" ")[0].toUpperCase();
    const t = await (await app.request(`/v1/catalog/search?q=${encodeURIComponent(word)}`)).json();
    expect(t.items.length).toBeGreaterThan(0);
    const p1 = await (await app.request("/v1/catalog/search?limit=2")).json();
    expect(p1.items).toHaveLength(Math.min(2, active));
    if (active > 2) expect(p1.next).toBe(2);
    const none = await (await app.request("/v1/catalog/search?q=" + encodeURIComponent("жоқ_сөз%"))).json();
    expect(none.total).toBe(0);
  });

  it("қашықтық бойынша сұрыптау (координатамен) және баға бойынша", async () => {
    const b = (await q("select lat, lng from app.branches where active and lat is not null limit 1")).rows[0];
    const r = await (await app.request(`/v1/catalog/search?lat=${b.lat}&lng=${b.lng}&limit=50`)).json();
    expect(r.sort).toBe("distance");
    const ds = r.items.map((x: { distanceKm: number | null }) => x.distanceKm).filter((x: number | null) => x !== null);
    expect(ds[0]).toBe(0);
    expect([...ds].sort((a: number, c: number) => a - c)).toEqual(ds);
    const pr = await (await app.request("/v1/catalog/search?sort=price&limit=50")).json();
    const ps = pr.items.map((x: { price: number }) => x.price);
    expect([...ps].sort((a: number, c: number) => a - c)).toEqual(ps);
    // Координатсыз «distance» сұралса — popular
    expect((await (await app.request("/v1/catalog/search?sort=distance")).json()).sort).toBe("popular");
  });

  it("карта: аймақтағы белгілер; аймақ тым үлкен не қате — 400", async () => {
    const b = (await q("select lat, lng from app.branches where active and lat is not null limit 1")).rows[0];
    const m = await (await app.request(`/v1/catalog/map?minLat=${b.lat - 0.1}&maxLat=${b.lat + 0.1}&minLng=${b.lng - 0.1}&maxLng=${b.lng + 0.1}`)).json();
    expect(m.pins.length).toBeGreaterThan(0);
    expect(m.pins[0]).toHaveProperty("venue.slug");
    expect(m.pins[0].offers).toBeGreaterThan(0);
    expect((await app.request("/v1/catalog/map?minLat=40&maxLat=50&minLng=60&maxLng=80")).status).toBe(400);
    expect((await app.request("/v1/catalog/map?minLat=a")).status).toBe(400);
  });

  it("деректерді жүктеу: JSON файл, өз деректері, құпиясыз; кірусіз — 401", async () => {
    await app.request("/v1/me", { headers: tma(9401) });
    const buy = await app.request("/v1/purchases", { method: "POST", headers: tma(9401), body: JSON.stringify({ offerSlug: "doner", idempotencyKey: "export-0001" }) });
    expect(buy.status).toBe(200);
    const r = await app.request("/v1/me/export", { headers: tma(9401) });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-disposition")).toContain("medeo-data.json");
    const j = await r.json();
    expect(j.profile.first_name).toBe("Айгерім");
    expect(j.packs).toHaveLength(1);
    const txt = JSON.stringify(j);
    for (const bad of ["refresh_hash", "pin_hash", "token", "\"ip\""]) expect(txt).not.toContain(bad);
    expect((await app.request("/v1/me/export")).status).toBe(401);
  });
});
