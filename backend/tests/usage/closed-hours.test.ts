// Жабық филиал, түнгі уақыт, { daily } кестесі, кестесіз (null) филиал, жабылған мекеме және сессия ортасында жабылу регрессия тестілері.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { branchDisplayStatus, branchOpenFor, branchStatus } from "../../src/core/hours.js";
import { makeDynamicQr, makeSessionQr } from "../../src/services/qr.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;

const pad = (n: number) => String(n).padStart(2, "0");
const hm = (min: number) => `${pad(Math.floor(((min % 1440) + 1440) % 1440 / 60))}:${pad(((min % 1440) + 1440) % 1440 % 60)}`;
/** Қазіргі Алматы уақытында кепілді түрде ЖАБЫҚ болатын { daily: [open, close] } терезесі (+4с..+6с) */
function closedDailyNow(): [string, string] {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const nowMin = Number(f.find((x) => x.type === "hour")!.value) * 60 + Number(f.find((x) => x.type === "minute")!.value);
  return [hm(nowMin + 240), hm(nowMin + 360)];
}

describe("hours.ts — { daily }, түн ортасы, мереке және fail-closed тестілері", () => {
  it("{ daily } кестесін branchStatus те, branchDisplayStatus те бірдей тексереді", () => {
    const b = { is247: false, hours: { daily: ["09:00", "22:00"] }, holidays: [], closedUntil: null };
    const t0300 = new Date("2026-12-27T22:00:00.000Z"); // Алматы 03:00
    const t1200 = new Date("2026-12-28T07:00:00.000Z"); // Алматы 12:00
    const t2300 = new Date("2026-12-28T18:00:00.000Z"); // Алматы 23:00
    expect(branchStatus(b, t0300)).toMatchObject({ open: false, kind: "closed", until: "09:00" });
    expect(branchDisplayStatus(b, t0300)).toMatchObject({ open: false, kind: "closed", until: "09:00" });
    expect(branchStatus(b, t1200)).toMatchObject({ open: true, kind: "open", until: "22:00" });
    expect(branchStatus(b, t2300)).toMatchObject({ open: false, kind: "closed", until: null });
  });

  it("түнгі { daily: [20:00, 02:00] } — кешегі жабық мереке болса түнгі бөлігі жабық", () => {
    const b = { is247: false, hours: { daily: ["20:00", "02:00"] }, holidays: [], closedUntil: null };
    const t0100 = new Date("2026-12-27T20:00:00.000Z"); // 2026-12-28 01:00 Almaty
    expect(branchStatus(b, t0100)).toMatchObject({ open: true, kind: "open", until: "02:00" });
    const withHol = { ...b, holidays: [{ name: "Демалыс", from: "2026-12-27", to: "2026-12-27", closed: true }] };
    expect(branchStatus(withHol, t0100)).toMatchObject({ open: false, kind: "closed", until: "20:00" });
  });

  it("09:00–00:00 және 00:00–00:00 шекаралары", () => {
    const tillMidnight = { is247: false, hours: { daily: ["09:00", "00:00"] }, holidays: [], closedUntil: null };
    expect(branchStatus(tillMidnight, new Date("2026-12-28T18:30:00.000Z"))).toMatchObject({ open: true, kind: "open", until: "00:00" }); // 23:30
    expect(branchStatus(tillMidnight, new Date("2026-12-28T19:00:00.000Z"))).toMatchObject({ open: false, kind: "closed", until: "09:00" }); // 00:00
    const round = { is247: false, hours: { daily: ["00:00", "00:00"] }, holidays: [], closedUntil: null };
    expect(branchStatus(round, new Date("2026-12-27T22:00:00.000Z"))).toMatchObject({ open: true, kind: "open" });
  });

  it("кестесіз немесе қате hours (is247: false) → fail-closed", () => {
    const now = new Date("2026-12-28T07:00:00.000Z");
    for (const hours of [null, {}, { daily: ["bad", "time"] }, { daily: ["25:00", "10:00"] }]) {
      expect(branchStatus({ is247: false, hours, holidays: [], closedUntil: null }, now)).toMatchObject({ open: false, kind: "unknown", until: null });
    }
  });

  it("branchOpenFor { daily } кестесінде қызмет/дайындау ұзақтығын тексереді", () => {
    const b = { is247: false, hours: { daily: ["09:00", "22:00"] }, holidays: [], closedUntil: null };
    expect(branchOpenFor(b, new Date("2026-12-28T16:45:00.000Z"), 15 * 60_000)).toBe(true); // 21:45 + 15m = 22:00
    expect(branchOpenFor(b, new Date("2026-12-28T16:50:00.000Z"), 15 * 60_000)).toBe(false); // 21:50 + 15m = 22:05
  });
});

d("Жабық филиал мен мекеме — интеграциялық тестілер", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", PAYMENTS_MODE: "test" });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let damdiVenue = ""; let damdiBranch = ""; let damdiOffer = ""; let damdiSticker = "";
  let kebabVenue = ""; let kebabBranch = "";
  let seq = 0; const key = () => `ch-${Date.now()}-${seq++}`;
  const h = (id = 7701) => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "U" + id }) }, TOKEN),
    "Content-Type": "application/json",
  });
  const post = (path: string, body: object, id = 7701) => app.request(path, { method: "POST", headers: h(id), body: JSON.stringify(body) });
  const get = (path: string, id = 7701) => app.request(path, { headers: h(id) });
  const buy = async (slug = "doner", id = 7701) => (await (await post("/v1/purchases", { offerSlug: slug, idempotencyKey: key() }, id)).json()).pack.id as string;
  const unitsLeft = async (packId: string) => (await dbh.pool.query("select units_left from app.packs where id = $1", [packId])).rows[0].units_left as number;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL }); await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await admin.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    app = createApp(cfg, dbh.db);
    const dv = (await dbh.pool.query("select v.id as vid, b.id as bid, b.sticker_code, o.id as oid from app.venues v join app.branches b on b.venue_id = v.id join app.offers o on o.venue_id = v.id where v.slug = 'damdi' limit 1")).rows[0];
    damdiVenue = dv.vid; damdiBranch = dv.bid; damdiOffer = dv.oid; damdiSticker = dv.sticker_code ?? "DMST1";
    await dbh.pool.query("update app.branches set sticker_code = $1 where id = $2", [damdiSticker, damdiBranch]);
    await dbh.pool.query("update app.venues set sticker_enabled = true where id = $1", [damdiVenue]);
    const kv = (await dbh.pool.query("select v.id as vid, b.id as bid from app.venues v join app.branches b on b.venue_id = v.id where v.slug = 'kebab' limit 1")).rows[0];
    kebabVenue = kv.vid; kebabBranch = kv.bid;
    await get("/v1/me", 7799);
    await dbh.pool.query("insert into app.venue_staff (venue_id, user_id, role, status) select $1, id, 'cashier', 'active' from app.users where telegram_id = 7799", [damdiVenue]);
    await dbh.pool.query("insert into app.venue_staff (venue_id, user_id, role, status) select $1, id, 'cashier', 'active' from app.users where telegram_id = 7799", [kebabVenue]);
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("жабық { daily } және hours=null филиал: resolve, redeem, orders(now), branches, venue/qr түгел бұғатталады", async () => {
    const p = await buy("doner");
    const before = await unitsLeft(p);
    const daily = closedDailyNow();
    for (const hours of [JSON.stringify({ daily }), null]) {
      await dbh.pool.query("update app.branches set is_247 = false, closed_until = null, hours = $1::jsonb where id = $2", [hours, damdiBranch]);
      const qrs = [
        `https://t.me/Mmedeo_bot?startapp=b_${damdiSticker}`,
        makeDynamicQr(TOKEN, damdiBranch, 1).payload,
        `MDB1:${damdiBranch}?amount=1500`,
      ];
      for (const qr of qrs) {
        const res = await post("/v1/qr/resolve", { qr });
        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ ok: false, error: "branch_closed", venue: "Dämdi Doner", kind: hours ? "closed" : "unknown" });
        const rd = await post("/v1/redeem", { packId: p, qr, units: 1, idempotencyKey: key() });
        expect(rd.status).toBe(409);
        expect((await rd.json()).error).toBe("branch_closed");
      }
      // static QR да жабық
      const stRd = await post("/v1/redeem", { packId: p, qr: `MDB1:${damdiBranch}`, units: 1, idempotencyKey: key() });
      expect(stRd.status).toBe(409);
      expect((await stRd.json()).error).toBe("branch_closed");
      // «Қазір» тапсырысы да жабық
      const ord = await post("/v1/orders", { packId: p, type: "now", branchId: damdiBranch, idempotencyKey: key() });
      expect(ord.status).toBe(409);
      expect((await ord.json()).error).toBe("branch_closed");
      // GET /packs/:id/branches
      const brs = await (await get(`/v1/packs/${p}/branches`)).json();
      expect(brs.branches[0]).toMatchObject({ open: false, orderOpen: false });
      // POST /venue/qr
      const vqr = await post("/v1/venue/qr", { branchId: damdiBranch, offerId: damdiOffer, units: 1, extra: 0 }, 7799);
      expect(vqr.status).toBe(409);
      expect((await vqr.json()).error).toBe("branch_closed");
    }
    expect(await unitsLeft(p)).toBe(before);
  });

  it("сессия ортасында жабылу: GET /venue/qr/:id expired(branch_closed), код ауыспайды, /qr/code және /redeem бұғатталады; идемпотентті қайталау 200", async () => {
    await dbh.pool.query("update app.branches set is_247 = true, closed_until = null where id = $1", [damdiBranch]);
    const p = await buy("doner");
    // Ашық кезде өткен төлем
    const okKey = key();
    const first = await post("/v1/redeem", { packId: p, qr: makeDynamicQr(TOKEN, damdiBranch, 1).payload, units: 1, idempotencyKey: okKey });
    expect(first.status).toBe(200);
    // Кассир QR сессиясын ашады
    const mk = await post("/v1/venue/qr", { branchId: damdiBranch, offerId: damdiOffer, units: 1, extra: 0 }, 7799);
    expect(mk.status).toBe(200);
    const { session } = await mk.json();
    // Енді кодтың мерзімі бітіп қалғандай етейік, сосын филиалды уақытша жабамыз
    await dbh.pool.query("update app.qr_sessions set code_exp = now() - interval '2 seconds' where id = $1", [session.id]);
    await dbh.pool.query("update app.branches set closed_until = now() + interval '2 hours' where id = $1", [damdiBranch]);
    const poll = await (await get(`/v1/venue/qr/${session.id}`, 7799)).json();
    expect(poll).toMatchObject({ ok: true, status: "expired", reason: "branch_closed" });
    const row = (await dbh.pool.query("select code from app.qr_sessions where id = $1", [session.id])).rows[0];
    expect(row.code).toBe(session.code); // жабық кезде код жаңармайды
    // /qr/code да 409 branch_closed
    const byCode = await post("/v1/qr/code", { code: session.code });
    expect(byCode.status).toBe(409);
    expect((await byCode.json()).error).toBe("branch_closed");
    // Бұрын жасалған session QR-мен төлеу де 409 branch_closed
    const rdSess = await post("/v1/redeem", { packId: p, qr: makeSessionQr(TOKEN, session.id).payload, units: 1, idempotencyKey: key() });
    expect(rdSess.status).toBe(409);
    expect((await rdSess.json()).error).toBe("branch_closed");
    // Ал бұрын өтіп қойған okKey қайталауы — 200 repeated: true
    const retry = await post("/v1/redeem", { packId: p, qr: makeDynamicQr(TOKEN, damdiBranch, 1).payload, units: 1, idempotencyKey: okKey });
    expect(retry.status).toBe(200);
    expect((await retry.json()).repeated).toBe(true);
    await dbh.pool.query("update app.branches set closed_until = null where id = $1", [damdiBranch]);
  });

  it("жабылған мекеме (venues.status = closed): orders(now+plan) 404, venue/qr 404, branches жабық, бар тапсырыс closed:true", async () => {
    await dbh.pool.query("update app.branches set is_247 = true, closed_until = null where id = $1", [kebabBranch]);
    const kOffer = (await dbh.pool.query("select id, slug from app.offers where venue_id = $1 limit 1", [kebabVenue])).rows[0];
    const p = await buy(kOffer.slug);
    const liveOrd = await (await post("/v1/orders", { packId: p, type: "now", branchId: kebabBranch, idempotencyKey: key() })).json();
    expect(liveOrd.ok).toBe(true);
    const before = await unitsLeft(p);
    await dbh.pool.query("update app.venues set status = 'closed' where id = $1", [kebabVenue]);

    const nOrd = await post("/v1/orders", { packId: p, type: "now", branchId: kebabBranch, idempotencyKey: key() });
    expect(nOrd.status).toBe(404);
    expect((await nOrd.json()).error).toBe("branch_not_found");
    const pOrd = await post("/v1/orders", { packId: p, type: "plan", branchId: kebabBranch, scheduledAt: new Date(Date.now() + 26 * 3600_000).toISOString(), idempotencyKey: key() });
    expect(pOrd.status).toBe(404);
    expect((await pOrd.json()).error).toBe("branch_not_found");
    expect(await unitsLeft(p)).toBe(before);

    const vqr = await post("/v1/venue/qr", { branchId: kebabBranch, offerId: kOffer.id, units: 1, extra: 0 }, 7799);
    expect(vqr.status).toBe(404);

    const brs = await (await get(`/v1/packs/${p}/branches`)).json();
    expect(brs.branches[0]).toMatchObject({ open: false, orderOpen: false, hours: null });

    const orders = await (await get("/v1/orders")).json();
    const found = orders.orders.find((o: { id: string }) => o.id === liveOrd.order.id);
    expect(found.closed).toBe(true);
  });
});
