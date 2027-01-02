// H10 · тапсырыстағы таңдау (соус, сусын): ұсыныс details.choices бойынша тексеріледі, KK мәні сақталады (TEST_DATABASE_URL)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { openSeedBranches } from "../helpers.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;

d("H10 таңдау", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test" });
  let dbh: ReturnType<typeof createDb>; let app: ReturnType<typeof createApp>;
  const h = (id = 7101) => ({ Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "Клиент" + id }) }, TOKEN), "Content-Type": "application/json" });
  const post = (path: string, body: object) => app.request(path, { method: "POST", headers: h(), body: JSON.stringify(body) });
  let n = 0; const key = () => "c-" + Date.now() + "-" + n++;
  const buy = async (slug: string) => { const r = await (await post("/v1/purchases", { offerSlug: slug, idempotencyKey: key() })).json(); if (!r.pack) throw new Error(JSON.stringify(r)); return r.pack.id as string; };

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL }); await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await admin.end();
    await runMigrations(URL!, "disable"); dbh = createDb(cfg); await seedCatalog(dbh.db); await openSeedBranches(dbh.pool); app = createApp(cfg, dbh.db);
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("дұрыс таңдау сақталады; орысша мән KK-ға айналады", async () => {
    const p = await buy("doner-drink");
    const o = await (await post("/v1/orders", { packId: p, type: "now", idempotencyKey: key(), choice: { drink: "Сок" } })).json();
    expect(o.order.choice).toEqual({ drink: "Шырын" });
    const row = (await dbh.pool.query("select choice from app.orders where id = $1", [o.order.id])).rows[0];
    expect(row.choice).toEqual({ drink: "Шырын" });
  });
  it("тізімде жоқ мән не бөтен кілт — 400 bad_choice, бірлік шегерілмейді", async () => {
    const p = await buy("doner-drink");
    const bad = await post("/v1/orders", { packId: p, type: "now", idempotencyKey: key(), choice: { drink: "Пиво" } });
    expect(bad.status).toBe(400); expect((await bad.json()).error).toBe("bad_choice");
    const other = await post("/v1/orders", { packId: p, type: "now", idempotencyKey: key(), choice: { sauce: "Сырлы" } });
    expect(other.status).toBe(400);
    expect((await dbh.pool.query("select units_left, units_total from app.packs where id = $1", [p])).rows[0].units_left).toBe((await dbh.pool.query("select units_total from app.packs where id = $1", [p])).rows[0].units_total);
  });
  it("таңдаусыз тапсырыс та өтеді (таңдау міндетті емес)", async () => {
    const p = await buy("doner-drink");
    expect((await post("/v1/orders", { packId: p, type: "now", idempotencyKey: key() })).status).toBe(200);
  });
});
