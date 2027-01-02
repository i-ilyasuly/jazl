// Жоспарлау ережелері (Патша, 2026-12-25): орын саны, қайталанбайтын код, жабық уақыт, QR мен жоспар, өзі жабылу, еске салу (TEST_DATABASE_URL)
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { makeNotifier, type Msg } from "../../src/notify/index.js";
import { busySlots, closeStaleOrders, peak } from "../../src/services/orders.js";
import { makeDynamicQr } from "../../src/services/qr.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;
const H = 3600_000, M = 60_000;

describe("бос емес уақыт (есептеу)", () => {
  const t = (hm: string) => Date.parse(`2027-01-15T${hm}:00+05:00`); const b = (a: string, z: string) => ({ from: t(a), to: t(z) });
  const hm = (x: string[]) => x.map((i) => new Date(i).toLocaleTimeString("en-GB", { timeZone: "Asia/Almaty", hour: "2-digit", minute: "2-digit" }));
  it("30 минуттық қызмет: тек сол уақыт жабылады", () => { expect(hm(busySlots([b("18:00", "18:30")], 1, 30 * M, 0))).toEqual(["18:00"]); });
  it("60 минуттық қызмет: жартылай қабаттасатын уақыттар да жабылады", () => { expect(hm(busySlots([b("18:00", "19:00")], 1, 60 * M, 0))).toEqual(["17:30", "18:00", "18:30"]); });
  it("екі шебер: екі орын да алынған кезде ғана жабылады", () => {
    expect(busySlots([b("18:00", "19:00")], 2, 60 * M, 0)).toEqual([]);
    expect(hm(busySlots([b("18:00", "19:00"), b("18:30", "19:30")], 2, 60 * M, 0))).toEqual(["18:00", "18:30"]);
    expect(peak([b("18:00", "18:30"), b("18:30", "19:00")], t("18:00"), t("19:00"))).toBe(1); // бірінен соң бірі — қатар емес
  });
  it("шектеу жоқ болса — бәрі бос", () => { expect(busySlots([b("18:00", "19:00")], null, 60 * M, 0)).toEqual([]); });
});

d("жоспарлау", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test" });
  let dbh: ReturnType<typeof createDb>; let app: ReturnType<typeof createApp>; let sent: Msg[] = [];
  const send = async (m: Msg) => { sent.push(m); };
  const q = async (s: string, a: unknown[] = []) => (await dbh.pool.query(s, a)).rows;
  const h = (id: number) => ({ Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "Клиент" + id }) }, TOKEN), "Content-Type": "application/json" });
  const post = async (path: string, body: object, id: number, method = "POST") => { const r = await app.request(path, { method, headers: h(id), body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  const get = async (path: string, id: number) => (await app.request(path, { headers: h(id) })).json();
  let n = 0; const key = () => "pl-" + Date.now() + "-" + n++;
  const buy = async (slug: string, id: number) => (await post("/v1/purchases", { offerSlug: slug, idempotencyKey: key() }, id)).pack.id as string;
  const plan = (packId: string, at: Date, id: number, extra: object = {}) => post("/v1/orders", { packId, type: "plan", scheduledAt: at.toISOString(), idempotencyKey: key(), ...extra }, id);
  const pack = async (id: string) => (await q("select units_left, status, valid_until from app.packs where id = $1", [id]))[0];
  const ord = async (id: string) => (await q("select status from app.orders where id = $1", [id]))[0].status;
  /** Алматы бойынша d күннен кейінгі сағат */
  const at = (days: number, hm: string) => new Date(`${new Date(Date.now() + days * 24 * H).toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" })}T${hm}:00+05:00`);
  let hairV = "", hairB = "", foodV = "", foodB = "";
  const OWNER = 7001, FOOD = 7002;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL }); await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await admin.end();
    await runMigrations(URL!, "disable"); dbh = createDb(cfg); await seedCatalog(dbh.db); app = createApp(cfg, dbh.db, { send });
    const br = async (slug: string) => (await q("select b.id, b.venue_id from app.branches b join app.offers o on o.venue_id = b.venue_id where o.slug = $1 order by b.created_at limit 1", [slug]))[0];
    ({ id: hairB, venue_id: hairV } = await br("haircut")); ({ id: foodB, venue_id: foodV } = await br("doner"));
    await q("update app.branches set is_247 = true");
    for (const [who, v] of [[OWNER, hairV], [FOOD, foodV]] as const) { await app.request("/v1/me", { headers: h(who) }); await q("insert into app.venue_staff (venue_id, user_id, role) select $1, id, 'owner' from app.users where telegram_id = $2", [v, who]); }
  });
  afterAll(async () => { await dbh?.pool.end(); });
  beforeEach(async () => { sent = []; await q("update app.orders set status = 'cancelled' where status in ('sent','accepted','ready')"); await q("update app.branches set slot_capacity = null, closed_until = null, holidays = null, is_247 = true, active = true"); });

  it("шаштараз: бір уақытқа бір адам; екінші клиентке slot_full, бірлігі орнында; тізімде сол уақыт «бос емес»", async () => {
    const a = await buy("haircut", 1), b = await buy("haircut", 2); const t = at(3, "18:00");
    expect((await plan(a, t, 1)).status).toBe(200);
    expect(await plan(b, t, 2)).toMatchObject({ status: 409, error: "slot_full" });
    expect((await pack(b)).units_left).toBe(4);
    expect((await get(`/v1/packs/${b}/branches`, 2)).branches[0].busy).toContain(t.toISOString());
    expect((await plan(b, at(3, "19:00"), 2)).status).toBe(200);
  });
  it("қатар 5 сұрау, бір орын: дәл біреуі өтеді, қалғанының бірлігі орнында", async () => {
    const ids = [11, 12, 13, 14, 15]; const packs = await Promise.all(ids.map((i) => buy("haircut", i))); const t = at(4, "12:00");
    const res = await Promise.all(packs.map((p, i) => plan(p, t, ids[i])));
    expect(res.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409]);
    expect((await Promise.all(packs.map(pack))).reduce((s, p) => s + p.units_left, 0)).toBe(19);
  });
  it("мекеме екі шебер қойса — екі адам; қойған саны панельде қайтады; кілтсіз сұрау санды өшірмейді", async () => {
    const list = (await get(`/v1/venue/${hairV}/branches`, OWNER)).branches; const br = list.find((x: { id: string }) => x.id === hairB);
    const body = { address: br.address, is247: true, days: Array.from({ length: 7 }, () => ({ on: true, open: "09:00", close: "22:00" })), holidays: [] };
    expect((await post(`/v1/venue/${hairV}/branches/${hairB}`, { ...body, slotCapacity: 2 }, OWNER, "PUT")).status).toBe(200);
    expect((await post(`/v1/venue/${hairV}/branches/${hairB}`, body, OWNER, "PUT")).status).toBe(200);
    expect((await get(`/v1/venue/${hairV}/branches`, OWNER)).branches.find((x: { id: string }) => x.id === hairB).slotCapacity).toBe(2);
    expect((await post(`/v1/venue/${hairV}/branches/${hairB}`, { ...body, slotCapacity: 0 }, OWNER, "PUT")).status).toBe(400);
    const t = at(5, "15:00"); const res = []; for (const i of [21, 22, 23]) res.push((await plan(await buy("haircut", i), t, i)).status);
    expect(res).toEqual([200, 200, 409]);
  });
  it("тағамда әдепкі шектеу жоқ; ауыстырғанда өз орны кедергі болмайды", async () => {
    const t = at(3, "13:00"); for (const i of [31, 32, 33]) expect((await plan(await buy("doner", i), t, i)).status).toBe(200);
    const p = await buy("haircut", 34); const o = (await plan(p, at(6, "10:00"), 34)).order;
    expect((await get(`/v1/packs/${p}/branches?move=${o.id}`, 34)).branches[0].busy).toEqual([]);
    expect((await plan(p, at(6, "10:00"), 34, { moveFrom: o.id })).status).toBe(200);
  });
  it("код мекеменің ашық тапсырыстарында қайталанбайды; кассир тізімінде клиент таңдауы бар", async () => {
    const p = await buy("doner", 41); const uid = (await q("select id from app.users where telegram_id = 41"))[0].id;
    // 1000–9999 ішінен 4321-ден басқасының бәрі бос емес: жаңа тапсырысқа тек сол қалады
    await q("insert into app.orders (type, pack_id, user_id, branch_id, scheduled_at, code) select 'plan', $1, $2, $3, now() + interval '5 days', g::text from generate_series(1000, 9999) g where g <> 4321", [p, uid, foodB]);
    const o = await plan(p, at(2, "13:00"), 41, { choice: (await q("select details->'choices' as c from app.offers where slug = 'doner'"))[0].c?.length ? { [(await q("select details->'choices'->0->>'key' as k from app.offers where slug = 'doner'"))[0].k]: (await q("select details->'choices'->0->'items'->>0 as v from app.offers where slug = 'doner'"))[0].v } : undefined });
    expect(o.order.code).toBe("4321");
    const mine = (await get("/v1/venue/orders", FOOD)).orders.find((x: { id: string }) => x.id === o.order.id);
    expect(mine.choice).toEqual(o.order.choice);
    await q("delete from app.orders where pack_id = $1 and id <> $2", [p, o.order.id]);
  });
  it("мекеме ұсыныста «Алдын ала тапсырысты» өшірсе — жаңа пакетте жоспар да, «қазір» де жабық; ескі пакет snapshot шартымен жұмыс істейді (47-құжат №13)", async () => {
    const pOld = await buy("doner", 51);
    const o = (await plan(pOld, at(3, "13:00"), 51)).order;
    await q(`update app.offers set rules = coalesce(rules, '{}'::jsonb) || '{"preorder": false}' where slug = 'doner'`);
    try {
      const pNew = await buy("doner", 52);
      expect((await plan(pNew, at(4, "13:00"), 52)).error).toBe("no_preorder");
      expect((await post("/v1/orders", { packId: pNew, type: "now", idempotencyKey: key() }, 52)).error).toBe("no_preorder");
      expect((await plan(pOld, at(4, "13:00"), 51, { moveFrom: o.id })).status).toBe(200);
      expect((await get("/v1/catalog", 51)).offers.find((x: { slug: string }) => x.slug === "doner").rules).toMatchObject({ preorder: false });
    } finally {
      await q(`update app.offers set rules = rules - 'preorder' where slug = 'doner'`);
    }
  });
  it("жоспармен келіп QR сканерлесе — бір-ақ бірлік кетеді; ертеңгі жоспарға тимейді", async () => {
    const p = await buy("doner", 61); const now = (await plan(p, new Date(Date.now() + 20 * M), 61)).order; const next = (await plan(p, at(2, "13:00"), 61)).order;
    expect((await pack(p)).units_left).toBe(2);
    const r = await post("/v1/redeem", { packId: p, qr: makeDynamicQr(TOKEN, foodB, 1).payload, units: 1, idempotencyKey: key() }, 61);
    expect(r).toMatchObject({ ok: true, left: 2 }); expect(r.settled).toBeUndefined();
    expect([await ord(now.id), await ord(next.id)]).toEqual(["cancelled", "sent"]);
    // Соңғы бірлігі жоспарда тұрса да сканерлей алады
    const p2 = await buy("doner", 62); await q("update app.packs set units_left = 1 where id = $1", [p2]);
    await plan(p2, new Date(Date.now() + 20 * M), 62); expect((await pack(p2)).status).toBe("used");
    expect((await post("/v1/redeem", { packId: p2, qr: makeDynamicQr(TOKEN, foodB, 1).payload, units: 1, idempotencyKey: key() }, 62))).toMatchObject({ ok: true, left: 0 });
  });
  it("бас тарту мен ауыстыру мекемеге хабарланады", async () => {
    const p = await buy("haircut", 71); const o = (await plan(p, at(3, "11:00"), 71)).order; sent = [];
    const m = (await plan(p, at(3, "12:00"), 71, { moveFrom: o.id })).order;
    expect(sent.filter((x) => x.chatId === OWNER).map((x) => x.text)).toEqual([expect.stringMatching(/^🔁 Жазылу ауыстырылды: .*12:00 \(бұрын: .*11:00\)/)]);
    sent = []; await post(`/v1/orders/${m.id}/cancel`, {}, 71);
    expect(sent.filter((x) => x.chatId === OWNER).map((x) => x.text)).toEqual([expect.stringMatching(/^↩️ Клиент жазылудан бас тартты: .*12:00.*Бұл уақыт босады/)]);
  });
  it("мекеме уақытты жауып тастаса: клиентке бір рет хабар, 2 сағат ережесінсіз тегін бас тартады", async () => {
    const p = await buy("doner", 81); const o = (await plan(p, new Date(Date.now() + 40 * M), 81)).order; const later = (await plan(p, at(3, "13:00"), 81)).order; sent = [];
    expect((await post(`/v1/orders/${o.id}/cancel`, {}, 81)).error).toBe("too_late");
    expect(await post(`/v1/venue/${foodV}/branches/${foodB}/close`, { for: "3h", reason: "Жарық жоқ" }, FOOD)).toMatchObject({ ok: true, plans: 1 });
    expect(sent.filter((x) => x.chatId === 81)).toHaveLength(1); expect(sent.find((x) => x.chatId === 81)!.text).toMatch(/жабық болады/);
    expect((await post(`/v1/venue/${foodV}/branches/${foodB}/close`, { for: "3h", reason: "" }, FOOD)).plans).toBe(0);
    const list = (await get("/v1/orders", 81)).orders; expect(list.find((x: { id: string }) => x.id === o.id).closed).toBe(true); expect(list.find((x: { id: string }) => x.id === later.id).closed).toBe(false);
    expect((await get(`/v1/packs/${p}/branches`, 81)).branches[0].closedUntil).toBeTruthy();
    expect((await post(`/v1/orders/${o.id}/cancel`, {}, 81)).status).toBe(200);
  });
  it("мереке қойылса — сол күнгі жоспар иесіне хабар барады", async () => {
    const p = await buy("haircut", 82); const t = at(5, "15:00"); await plan(p, t, 82); sent = [];
    const day = t.toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
    const r = await post(`/v1/venue/${hairV}/branches/${hairB}`, { address: "Абай 1", is247: true, days: Array.from({ length: 7 }, () => ({ on: true, open: "09:00", close: "22:00" })), holidays: [{ name: "Мереке", from: day, to: day, closed: true }] }, OWNER, "PUT");
    expect(r).toMatchObject({ ok: true, plans: 1 }); expect(sent.some((x) => x.chatId === 82)).toBe(true);
  });
  it("бір тәулік жабылмаған тапсырыс өзі жабылады: мекеме қабылдамаса не жабық болса — бірлік қайтады, әйтпесе «келмеді»", async () => {
    const notify = makeNotifier(dbh.db, send); const p = await buy("doner", 91);
    const mk = async (type: "now" | "plan") => (type === "now" ? await post("/v1/orders", { packId: p, type, idempotencyKey: key() }, 91) : await plan(p, at(2, "13:00"), 91)).order.id as string;
    const ignored = await mk("now"), accepted = await mk("now"), planned = await mk("plan"), closed = await mk("plan");
    await q("update app.orders set status = 'accepted' where id = $1", [accepted]); await q("insert into app.notify_log (key) values ($1)", ["pclosed:" + closed]);
    await closeStaleOrders(dbh.db, cfg, notify); expect(await ord(ignored)).toBe("sent"); // уақыты өтпей тиілмейді
    await q("update app.orders set created_at = now() - interval '26 hours', scheduled_at = case when scheduled_at is null then null else now() - interval '25 hours' end where pack_id = $1", [p]);
    await q("update app.packs set valid_until = now() - interval '1 hour' where id = $1", [p]); sent = [];
    expect(await closeStaleOrders(dbh.db, cfg, notify)).toEqual({ failed: 2, missed: 2 });
    expect([await ord(ignored), await ord(accepted), await ord(planned), await ord(closed)]).toEqual(["failed", "missed", "missed", "failed"]);
    const x = await pack(p); expect(x).toMatchObject({ units_left: 2, status: "active" }); expect(new Date(x.valid_until).getTime()).toBeGreaterThan(Date.now() + 6 * 24 * H); // мекеме кінәсі — пайдалануға уақыт бар
    expect(sent.filter((m) => m.chatId === 91)).toHaveLength(4); // 2 failed + 2 missed (4-кезең #27)
    expect(await closeStaleOrders(dbh.db, cfg, notify)).toEqual({ failed: 0, missed: 0 }); expect((await pack(p)).units_left).toBe(2);
    // 7 күннен ескі ашық тапсырысқа тимейді: жабық пакет қайта ашылмайды, өткен есеп өзгермейді
    const p2 = await buy("doner", 92); const old = (await post("/v1/orders", { packId: p2, type: "now", idempotencyKey: key() }, 92)).order.id as string;
    await q("update app.orders set created_at = now() - interval '8 days' where id = $1", [old]); await q("update app.packs set status = 'expired', units_left = 0, valid_until = now() - interval '5 days' where id = $1", [p2]);
    expect(await closeStaleOrders(dbh.db, cfg, notify)).toEqual({ failed: 0, missed: 0 }); expect(await ord(old)).toBe("sent"); expect(await pack(p2)).toMatchObject({ status: "expired", units_left: 0 });
  });
  it("еске салу: 3 сағат бұрын және шығар алдында, әрқайсысы бір рет; таңғысына — кеше 20:00-де; жаңа жоспарға бірден жазбайды", async () => {
    const notify = makeNotifier(dbh.db, send); const p = await buy("haircut", 95);
    const day = at(3, "18:00"), morning = at(4, "09:30"); const a = (await plan(p, day, 95)).order, b = (await plan(p, morning, 95)).order;
    await q("update app.orders set created_at = now() - interval '1 day' where id = any($1)", [[a.id, b.id]]);
    const run = async (t: Date) => { sent = []; await notify.tick(t); return sent.filter((m) => m.chatId === 95 && m.text.startsWith("🗓")).map((m) => m.text); };
    expect(await run(new Date(day.getTime() - 4 * H))).toEqual([]);
    const first = await run(new Date(day.getTime() - 3 * H + 5 * M)); expect(first).toEqual([expect.stringMatching(/^🗓 Жазылуыңыз бүгін 18:00: .*2 сағат қалғанша тегін ауыстыра аласыз/)]);
    expect(await run(new Date(day.getTime() - 3 * H + 20 * M))).toEqual([]);
    expect(await run(new Date(day.getTime() - 40 * M))).toEqual([expect.stringMatching(/^🗓 Жазылуыңыз бүгін 18:00: .*Мекенжайы: /)]);
    expect(await run(at(3, "20:10"))).toEqual([expect.stringMatching(/^🗓 Жазылуыңыз ертең 09:30/)]);
    const fresh = await buy("doner", 96); await plan(fresh, new Date(Date.now() + 2.5 * H), 96); sent = []; await notify.tick(new Date());
    expect(sent.filter((m) => m.chatId === 96 && m.text.startsWith("🗓"))).toEqual([]);
  });
});
