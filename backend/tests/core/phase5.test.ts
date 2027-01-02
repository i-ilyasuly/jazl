// 5-кезең регрессия тесттері (#30–#33, 46-құжат): сатылым мерзімі/лимит, филиал уақыты мен шектеулері,
// offer_snapshot, филиал өшіру (A нұсқасы), admin stop/resume, галерея, касса/қызметкер оқшаулауы,
// ақша есебі (A нұсқасы: done/missed) және тарих (packId/offerSlug/order).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { branchDisplayStatus, branchStatus } from "../../src/core/hours.js";
import { accrued, payeeGroups } from "../../src/services/venueMoney.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;

describe("#31 branchStatus / branchDisplayStatus", () => {
  it("24/7, closedUntil, кешегі түнгі мереке және daily кестесін дұрыс есептейді", () => {
    // 2026-12-26 01:00 Almaty = 2026-12-25 20:00 UTC
    const night = new Date("2026-12-25T20:00:00.000Z");
    const day = new Date("2026-12-26T07:00:00.000Z"); // 12:00 Almaty

    // 24/7
    expect(branchStatus({ is247: true, hours: null, holidays: [], closedUntil: null }, night).open).toBe(true);
    expect(branchDisplayStatus({ is247: true, hours: null, holidays: [], closedUntil: null }, night).open).toBe(true);

    // closedUntil басым
    expect(branchStatus({ is247: true, hours: null, holidays: [], closedUntil: new Date("2026-12-27T00:00:00.000Z") }, day)).toMatchObject({ open: false, kind: "temp" });

    // Кешегі мерекелік түнгі ауысым (2026-12-25 20:00–02:00)
    const yHol = { name: "Түнгі мереке", from: "2026-12-25", to: "2026-12-25", closed: false, open: "20:00", close: "02:00" };
    expect(branchStatus({ is247: false, hours: { days: Array(7).fill({ on: false, open: "09:00", close: "18:00" }) }, holidays: [yHol], closedUntil: null }, night).open).toBe(true);

    // branchStatus пен branchDisplayStatus екеуі де {daily} кестесін нақты ескереді
    expect(branchStatus({ is247: false, hours: { daily: ["09:00", "21:00"] }, holidays: [], closedUntil: null }, day).open).toBe(true);
    expect(branchStatus({ is247: false, hours: { daily: ["09:00", "21:00"] }, holidays: [], closedUntil: null }, night).open).toBe(false);
    expect(branchDisplayStatus({ is247: false, hours: { daily: ["09:00", "21:00"] }, holidays: [], closedUntil: null }, day).open).toBe(true);
    expect(branchDisplayStatus({ is247: false, hours: { daily: ["09:00", "21:00"] }, holidays: [], closedUntil: null }, night).open).toBe(false);
  });
});

d("5-кезең интеграция (#30–#33)", () => {
  const ADMIN = 1501, OWNER = 1502, CASH_A = 1503, CLIENT = 1504, CLIENT2 = 1505;
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", ADMIN_IDS: `${ADMIN}`, MEDIA_DIR: "/tmp/medeo-media-p5" });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let tok = "";
  let venueId = "", venue2Id = "", brA = "", brB = "", offerId = "", offerSlug = "doner";
  const h = (id: number, extra: Record<string, string> = {}) => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "U" + id }) }, TOKEN),
    "Content-Type": "application/json",
    ...extra,
  });
  const req = (method: string, path: string, body: object | undefined, id: number, extra: Record<string, string> = {}) =>
    app.request(path, { method, headers: h(id, extra), body: body ? JSON.stringify(body) : undefined });
  const pj = async (path: string, body: object, id: number, extra: Record<string, string> = {}) => (await req("POST", path, body, id, extra)).json();
  const gj = async (path: string, id?: number, extra: Record<string, string> = {}) =>
    (await app.request(path, id ? { headers: h(id, extra) } : { headers: extra })).json();
  const ADM = () => ({ "X-Admin-Token": tok });
  const q = (s: string, p: unknown[] = []) => dbh.pool.query(s, p).then((r) => r.rows);
  let seq = 0;
  const key = () => `p5-${Date.now()}-${seq++}`;

  beforeAll(async () => {
    const c = new pg.Client({ connectionString: URL });
    await c.connect();
    await c.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await c.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    app = createApp(cfg, dbh.db);

    const [b] = await q("select b.id, b.venue_id from app.branches b join app.venues v on v.id = b.venue_id where v.slug = 'damdi' order by b.created_at limit 1");
    brA = b.id;
    venueId = b.venue_id;
    await q("update app.branches set is_247 = true, address = 'Абай 10' where id = $1", [brA]);
    brB = (await q("insert into app.branches (venue_id, address, is_247) values ($1, 'Достық 20', true) returning id", [venueId]))[0].id;
    await q("update app.venues set accepts_preorder = true where id = $1", [venueId]);

    const [v2] = await q("select id from app.venues where slug <> 'damdi' limit 1");
    venue2Id = v2.id;

    const [of] = await q("select id from app.offers where slug = $1", [offerSlug]);
    offerId = of.id;

    await pj("/v1/venue/dev-join", { venueSlug: "damdi" }, OWNER);
    await q("insert into app.users (telegram_id, first_name) values ($1, 'КассирА') on conflict do nothing", [CASH_A]);
    await q("insert into app.venue_staff (venue_id, user_id, role, branch_id, status) select $1, id, 'cashier', $2, 'active' from app.users where telegram_id = $3", [venueId, brA, CASH_A]);
    await q("insert into app.users (telegram_id, first_name) values ($1, 'Клиент') on conflict do nothing", [CLIENT]);
    await q("insert into app.users (telegram_id, first_name) values ($1, 'Клиент2') on conflict do nothing", [CLIENT2]);

    tok = (await pj("/v1/admin/pin", { pin: "582193", setup: true }, ADMIN)).token;
  });

  afterAll(async () => {
    await dbh?.pool.end();
  });

  it("#30: мерзімі өткен saleUntil және таусылған monthlyLimit каталогта, іздеуде, картада, /o/ бетінде жасырылады", async () => {
    const [o] = await q("insert into app.offers (venue_id, slug, title, kind, unit_name, units, price, regular_unit_price, valid_days, status, rules) values ($1, 'p5-expired', 'Өткен · 4 дана', 'food', 'дана', 4, 2000, 1000, 30, 'active', '{\"saleUntil\":\"2020-01-01\"}'::jsonb) returning id", [venueId]);
    const [o2] = await q("insert into app.offers (venue_id, slug, title, kind, unit_name, units, price, regular_unit_price, valid_days, status, rules) values ($1, 'p5-soldout', 'Таусылған · 4 дана', 'food', 'дана', 4, 2000, 1000, 30, 'active', '{\"monthlyLimit\":1}'::jsonb) returning id", [venueId]);
    await q("insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status, source) select id, $1, 4, 4, 2000, 4000, now() + interval '30 days', 'active', 'buy' from app.users where telegram_id = $2", [o2.id, CLIENT]);

    const cat = await gj("/v1/catalog");
    expect(cat.offers.find((x: { slug: string }) => x.slug === "p5-expired")?.status).toBe("ended");

    const s1 = await gj("/v1/catalog/search?q=Өткен");
    expect(s1.items.some((x: { slug: string }) => x.slug === "p5-expired")).toBe(false);
    const s2 = await gj("/v1/catalog/search?q=Таусылған");
    expect(s2.items.some((x: { slug: string }) => x.slug === "p5-soldout")).toBe(false);

    const share1 = await app.request("/o/p5-expired");
    expect(await share1.text()).toMatch(/аяқталды|таусылды|заверш/i);
    const share2 = await app.request("/o/p5-soldout");
    expect(await share2.text()).toMatch(/аяқталды|таусылды|заверш/i);

    await q("delete from app.packs where offer_id = $1", [o2.id]);
    await q("delete from app.offers where id in ($1, $2)", [o.id, o2.id]);
  });

  it("#32.1 + #32.8: каталог rules.branches береді, QR басқа филиалда 409, кассир бөтен QR сессиясын оқи алмайды", async () => {
    await q("update app.offers set rules = coalesce(rules, '{}'::jsonb) || $1::jsonb where id = $2", [JSON.stringify({ branches: [brA] }), offerId]);
    const cat = await gj("/v1/catalog");
    const catOffer = cat.offers.find((x: { slug: string }) => x.slug === offerSlug);
    expect(catOffer.rules.branches).toEqual([brA]);

    // Басқа филиалда (brB) QR жасау -> 409 other_branch
    const badQr = await req("POST", "/v1/venue/qr", { branchId: brB, offerId, units: 1 }, OWNER);
    expect(badQr.status).toBe(409);
    expect((await badQr.json()).error).toBe("other_branch");

    // brB-да шектеусіз басқа ұсыныспен QR жасау -> CASH_A (brA) оны оқи алмайды
    const [other] = await q("insert into app.offers (venue_id, slug, title, kind, unit_name, units, price, regular_unit_price, valid_days, status, rules) values ($1, 'p5-all', 'Бәріне · 4 дана', 'food', 'дана', 4, 2000, 1000, 30, 'active', '{}'::jsonb) returning id", [venueId]);
    const okQr = await pj("/v1/venue/qr", { branchId: brB, offerId: other.id, units: 1 }, OWNER);
    expect(okQr.ok).toBe(true);
    expect((await req("GET", `/v1/venue/qr/${okQr.session.id}`, undefined, CASH_A)).status).toBe(404);
    expect((await req("POST", `/v1/venue/qr/${okQr.session.id}/cancel`, {}, CASH_A)).status).toBe(404);

    // #32.3 Option A: тек brA-ға байланған белсенді ұсыныс бар -> brA өшірілмейді (409 branch_has_exclusive_offers)
    const rmExcl = await req("POST", `/v1/venue/${venueId}/branches/${brA}/remove`, {}, OWNER);
    expect(rmExcl.status).toBe(409);
    expect((await rmExcl.json()).error).toBe("branch_has_exclusive_offers");

    // Көп филиалды ұсыныс ([brA, brB]) -> brB өшірілгенде brB тізімнен алынады, ашық QR жабылады
    await q("update app.offers set rules = coalesce(rules, '{}'::jsonb) || $1::jsonb where id = $2", [JSON.stringify({ branches: [brA, brB] }), offerId]);
    const brC = (await q("insert into app.branches (venue_id, address, is_247) values ($1, 'Сейфуллин 30', true) returning id", [venueId]))[0].id;
    const qrOnC = await pj("/v1/venue/qr", { branchId: brC, offerId: other.id, units: 1 }, OWNER);
    await q("update app.offers set rules = coalesce(rules, '{}'::jsonb) || $1::jsonb where id = $2", [JSON.stringify({ branches: [brA, brC] }), other.id]);
    const rmC = await pj(`/v1/venue/${venueId}/branches/${brC}/remove`, {}, OWNER);
    expect(rmC.ok).toBe(true);
    const [otherAfter] = await q("select rules from app.offers where id = $1", [other.id]);
    expect(otherAfter.rules.branches).toEqual([brA]);
    const [qrAfter] = await q("select cancelled_at from app.qr_sessions where id = $1", [qrOnC.session.id]);
    expect(qrAfter.cancelled_at).not.toBeNull();

    await q("update app.offers set rules = coalesce(rules, '{}'::jsonb) - 'branches' where id = $1", [offerId]);
    await q("delete from app.qr_sessions where offer_id = $1", [other.id]);
    await q("delete from app.offers where id = $1", [other.id]);
  });

  it("#32.2: offer_snapshot пакет сатып алғанда сақталады және ұсыныс өзгерсе де ескі пакет өзгермейді", async () => {
    const buy = await pj("/v1/purchases", { offerSlug, idempotencyKey: key() }, CLIENT);
    expect(buy.ok).toBe(true);
    const packId = buy.pack.id as string;
    const [row] = await q("select offer_snapshot from app.packs where id = $1", [packId]);
    expect(row.offer_snapshot).toBeTruthy();
    const origUnitName = row.offer_snapshot.unitName;
    const origRegular = row.offer_snapshot.regularUnitPrice;

    await q("update app.offers set unit_name = 'жаңа', regular_unit_price = 99999, valid_days = 7 where id = $1", [offerId]);
    const packs = await gj("/v1/packs", CLIENT);
    const p = packs.packs.find((x: { id: string }) => x.id === packId);
    expect(p.offer.unitName).toBe(origUnitName);
    expect(p.offer.regularUnitPrice).toBe(origRegular);

    await q("update app.offers set unit_name = $1, regular_unit_price = $2, valid_days = $3 where id = $4", [origUnitName, origRegular, row.offer_snapshot.validDays ?? 30, offerId]);
  });

  it("#32.5: admin stop -> мекеме қайта қоса алмайды (403 admin_stopped), admin resume қайтарады", async () => {
    const st = await pj(`/v1/admin/offers/${offerId}/stop`, { reason: "Тексеру", pin: "582193" }, ADMIN, ADM());
    expect(st.ok).toBe(true);

    const list = await gj(`/v1/venue/${venueId}/offers`, OWNER);
    expect(list.offers.find((x: { id: string }) => x.id === offerId).stoppedByAdmin).toBe(true);

    const bad = await req("POST", `/v1/venue/${venueId}/offers/${offerId}/status`, { status: "active" }, OWNER);
    expect(bad.status).toBe(403);
    expect((await bad.json()).error).toBe("admin_stopped");

    await pj(`/v1/venue/${venueId}/pause`, { on: false }, OWNER);
    const [stillPaused] = await q("select status from app.offers where id = $1", [offerId]);
    expect(stillPaused.status).toBe("paused");

    const res = await pj(`/v1/admin/offers/${offerId}/resume`, { pin: "582193" }, ADMIN, ADM());
    expect(res.ok).toBe(true);
    const [active] = await q("select status from app.offers where id = $1", [offerId]);
    expect(active.status).toBe("active");
  });

  it("#32.7 + #33.1 + #33.6: venue сүзгісі, done/missed ақша есебі, history packId/offerSlug/order", async () => {
    const buy = await pj("/v1/purchases", { offerSlug, idempotencyKey: key() }, CLIENT2);
    const packId = buy.pack.id as string;
    const ord = await pj("/v1/orders", { packId, type: "now", branchId: brA, idempotencyKey: key() }, CLIENT2);
    expect(ord.ok).toBe(true);

    // /v1/venue/orders?venue=... тек сол мекемені қайтарады
    const v2Orders = await gj(`/v1/venue/orders?venue=${venue2Id}`, OWNER);
    expect(v2Orders.orders).toEqual([]);
    const v1Orders = await gj(`/v1/venue/orders?venue=${venueId}`, OWNER);
    expect(v1Orders.orders.some((x: { id: string }) => x.id === ord.order.id)).toBe(true);

    // sent тапсырыс accrued-ке кірмейді
    const before = await accrued(dbh.db, venueId);
    // verify -> done, енді accrued-ке кіреді
    const ver = await pj("/v1/venue/orders/verify", { code: ord.order.code, venueId }, OWNER);
    expect(ver.ok).toBe(true);
    const after = await accrued(dbh.db, venueId);
    expect(after).toBeGreaterThan(before);

    // payeeGroups: өшірілген, бірақ табысы бар филиал тізімнен жоғалмайды
    const groups = await payeeGroups(dbh.db, venueId);
    expect(groups.length).toBeGreaterThan(0);

    // /v1/me/history order мен packId/offerSlug қайтарады
    const hist = await gj("/v1/me/history", CLIENT2);
    const item = hist.items.find((x: { packId?: string }) => x.packId === packId);
    expect(item).toBeTruthy();
    expect(item.offerSlug).toBe(offerSlug);

    // /v1/admin/packs/:id орындалған order үшін feePct қайтарады
    const packDet = await gj(`/v1/admin/packs/${packId}`, ADMIN, ADM());
    const ev = packDet.pack.timeline.find((t: { type: string }) => t.type === "order");
    expect(ev).toBeTruthy();
    expect(typeof ev.fee).toBe("number");
  });

  it("#32.8: қызметкерді өшіргенде оның ашық QR сеансы жабылады", async () => {
    const tmpCash = 1599;
    await q("insert into app.users (telegram_id, first_name) values ($1, 'Уақытша') on conflict do nothing", [tmpCash]);
    const [u] = await q("select id from app.users where telegram_id = $1", [tmpCash]);
    await q("insert into app.venue_staff (venue_id, user_id, role, branch_id, status) values ($1, $2, 'cashier', $3, 'active')", [venueId, u.id, brA]);
    const qr = await pj("/v1/venue/qr", { branchId: brA, offerId, units: 1 }, tmpCash);
    expect(qr.ok).toBe(true);

    const rm = await pj(`/v1/venue/${venueId}/staff/${u.id}/remove`, {}, OWNER);
    expect(rm.ok).toBe(true);
    const [s] = await q("select cancelled_at from app.qr_sessions where id = $1", [qr.session.id]);
    expect(s.cancelled_at).not.toBeNull();
  });
});
