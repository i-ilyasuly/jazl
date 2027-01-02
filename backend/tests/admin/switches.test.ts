// Қосымша мүмкіндіктер өшірулі күйі (әдепкі), мерзімі өткен қалдықтың күюі және міндетті көшіру (TEST_DATABASE_URL).
// Қосулы күйі — бұрынғы тесттер (b4, bonus, money …): олар tests/on.ts арқылы қосқыштарды қосып, өзгеріссіз жүреді.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { openSeedBranches } from "../helpers.js";
import { featuresOn } from "../on.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { creditBreakage, keepHiddenBonus } from "../../src/services/bonus.js";
import { returnPendingGifts } from "../../src/routes/pack-actions/index.js";
import { makeNotifier, type Msg } from "../../src/notify/index.js";
import { makeDynamicQr } from "../../src/services/qr.js";
import { FEATURES, featuresOf, getSettings, setFeature } from "../../src/core/settings.js";
import { TXT } from "../../src/bot/texts.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;
/** Өшірулі күйде клиентке көрінбейтін сөздер */
const HIDDEN = /сыйл|подар|gift|бонус|bonus|ұзарт|продл|exten|бөліп төле|рассроч|installment/i;

describe("features баптауы", () => {
  it("белгісіз, жарым не бұзылған мән — өшірулі; артық кілт еленбейді", () => {
    const off = { gifts: false, bonus: false, extendPaid: false, extendFree: false, installment: false };
    for (const v of [null, undefined, "x", 1, {}, { gifts: "true" }, { other: true }]) expect(featuresOf(v)).toEqual(off);
    expect(featuresOf({ bonus: true })).toEqual({ ...off, bonus: true });
  });
  it("бот: өшірулі күйде сыйлық, бонус, ұзарту туралы сөз жоқ; қосулы күйде бар", () => {
    for (const l of ["kk", "ru", "en"] as const) {
      expect(TXT.help(featuresOf(null))[l]).not.toMatch(HIDDEN);
      expect(TXT.help(featuresOf(Object.fromEntries(FEATURES.map((k) => [k, true]))))[l]).toMatch(HIDDEN);
    }
  });
});

d("Қосымша мүмкіндіктер, күю және көшіру", () => {
  const ADMIN = 6901, OWNER = 6902;
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", ADMIN_IDS: String(ADMIN), CRON_KEY: "k".repeat(32), HALYK_INSTALLMENT: "on" });
  let dbh: ReturnType<typeof createDb>; let app: ReturnType<typeof createApp>; let notify: ReturnType<typeof makeNotifier>;
  const sent: Msg[] = []; const noon = new Date(new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" }) + "T12:00:00+05:00");
  let tok = ""; let venueId = ""; let branchId = "";
  const h = (id: number, extra: Record<string, string> = {}) => ({ Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "Адам" + id }) }, TOKEN), "Content-Type": "application/json", ...extra });
  const hd = (id: number) => (id === ADMIN ? h(id, { "X-Admin-Token": tok }) : h(id));
  const get = async (p: string, id: number) => (await app.request(p, { headers: hd(id) })).json();
  const post = (p: string, body: object, id: number) => app.request(p, { method: "POST", headers: hd(id), body: JSON.stringify(body) });
  const pj = async (p: string, body: object, id: number) => (await post(p, body, id)).json();
  const q = (s: string, a: unknown[] = []) => dbh.pool.query(s, a).then((r) => r.rows);
  let n = 0; const key = () => "sw-" + Date.now() + "-" + n++;
  const buy = (id: number, extra: object = {}) => pj("/v1/purchases", { offerSlug: "doner", idempotencyKey: key(), ...extra }, id);
  const pack = async (packId: string) => (await q("select * from app.packs where id = $1", [packId]))[0];
  const burns = (packId: string) => q("select units_delta, meta from app.pack_events where pack_id = $1 and type = 'burn'", [packId]);
  /** Пакетте n бірлік қалдырып, мерзімін өткізу (сағат) */
  const age = (packId: string, left: number, hoursAgo: number) => q("update app.packs set units_left = $2, valid_until = now() - make_interval(hours => $3) where id = $1", [packId, left, hoursAgo]);
  const view = async (packId: string, id: number) => (await get("/v1/packs", id)).packs.find((x: { id: string }) => x.id === packId);
  const msgs = (id: number) => sent.filter((m) => m.chatId === id).map((m) => m.text);
  const allOff = async () => { for (const k of FEATURES) await setFeature(dbh.db, k, false); };

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL }); await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await admin.end();
    await runMigrations(URL!, "disable"); dbh = createDb(cfg); await seedCatalog(dbh.db); await openSeedBranches(dbh.pool);
    app = createApp(cfg, dbh.db, { send: async (m) => { sent.push(m); } });
    notify = makeNotifier(dbh.db, async (m) => { sent.push(m); });
    await post("/v1/venue/dev-join", { venueSlug: "damdi" }, OWNER);
    const [r] = await q("select v.id as v, b.id as b from app.venues v join app.branches b on b.venue_id = v.id where v.slug='damdi' limit 1");
    venueId = r.v; branchId = r.b;
    tok = (await pj("/v1/admin/pin", { pin: "582193", setup: true }, ADMIN)).token;
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("әдепкіде бесеуі де өшірулі: /v1/app/config береді; жарым мән сақталса — қалғаны өшірулі", async () => {
    expect((await (await app.request("/v1/app/config")).json()).features).toEqual({ gifts: false, bonus: false, extendPaid: false, extendFree: false, installment: false });
    await q(`insert into app.settings (key, value) values ('features', '{"gifts": true}'::jsonb) on conflict (key) do update set value = excluded.value`);
    expect((await getSettings(dbh.db, true)).features).toEqual({ gifts: true, bonus: false, extendPaid: false, extendFree: false, installment: false });
    await Promise.all([setFeature(dbh.db, "bonus", true), setFeature(dbh.db, "extendFree", true)]); // қатар екі өзгеріс бірін-бірі өшірмейді
    expect((await getSettings(dbh.db, true)).features).toEqual({ gifts: true, bonus: true, extendPaid: false, extendFree: true, installment: false });
    await allOff();
  });

  it("Басқару: PIN-сіз өзгермейді; PIN-мен қосылады, журналға жазылады, қосымша баптауы бірден өзгереді", async () => {
    expect((await post("/v1/admin/features", { key: "gifts", on: true }, ADMIN)).status).toBe(403);
    expect((await post("/v1/admin/features", { key: "gifts", on: true, pin: "000000" }, ADMIN)).status).toBe(403);
    expect((await post("/v1/admin/features", { key: "maintenance", on: true, pin: "582193" }, ADMIN)).status).toBe(400);
    expect((await post("/v1/admin/features", { key: "gifts", on: true, pin: "582193" }, OWNER)).status).toBe(403); // әкімші емес
    expect((await (await app.request("/v1/app/config")).json()).features.gifts).toBe(false);
    expect((await pj("/v1/admin/features", { key: "gifts", on: true, pin: "582193" }, ADMIN)).features.gifts).toBe(true);
    expect((await (await app.request("/v1/app/config")).json()).features).toMatchObject({ gifts: true, bonus: false });
    await pj("/v1/admin/features", { key: "gifts", on: false, pin: "582193" }, ADMIN);
    const log = (await get("/v1/admin/log", ADMIN)).log.map((x: { action: string; target: string }) => `${x.action} | ${x.target}`);
    expect(log).toContain("Сыйлау қосылды | Қосымша мүмкіндіктер · өшірулі → қосулы");
    expect(log).toContain("Сыйлау өшірілді | Қосымша мүмкіндіктер · қосулы → өшірулі");
  });

  it("бөліп төлеу: өшірулі кезде каталог айларды бермейді, дерекқордағы мекеме баптауы қалады; Басқарудан қосылса — бұрынғыдай шығады, басқа ережелерге әсері жоқ", async () => {
    const [was] = await q("select rules from app.offers where slug = 'doner'");
    await q(`update app.offers set rules = coalesce(rules, '{}'::jsonb) || '{"installment": [3, 6, 12], "planOnly": true}'::jsonb where slug = 'doner'`);
    const offers = async () => (await (await app.request("/v1/catalog")).json()).offers as { slug: string; rules: Record<string, unknown> | null }[];
    const rules = async () => (await offers()).find((x) => x.slug === "doner")!.rules;
    expect(await rules()).toEqual({ planOnly: true });
    expect(JSON.stringify(await offers())).not.toContain("installment");
    expect((await pj("/v1/admin/features", { key: "installment", on: true, pin: "582193" }, ADMIN)).features).toMatchObject({ installment: true, gifts: false, bonus: false });
    expect(await rules()).toEqual({ planOnly: true, installment: [3, 6, 12] });
    await pj("/v1/admin/features", { key: "installment", on: false, pin: "582193" }, ADMIN);
    expect(await rules()).toEqual({ planOnly: true });
    expect((await q("select rules->'installment' as i from app.offers where slug = 'doner'"))[0].i).toEqual([3, 6, 12]);
    expect((await get("/v1/admin/log", ADMIN)).log.map((x: { action: string }) => x.action)).toEqual(expect.arrayContaining(["Бөліп төлеу қосылды", "Бөліп төлеу өшірілді"]));
    await q("update app.offers set rules = $1 where slug = 'doner'", [was.rules]);
  });

  it("өшірулі кезде тікелей сұрау да өтпейді: сыйлау, бонус, ұзарту (7, 14, 30), Басқарудың бонусы — 409 feature_off", async () => {
    const id = 6001; const p = (await buy(id)).pack.id;
    const refused: [string, object | null, number][] = [
      ["/v1/gifts", null, id], ["/v1/gifts/abcdef1234", null, id], ["/v1/gifts/lookup", { phone: "+77010000000" }, id], ["/v1/gifts/abcdef1234/accept", {}, id],
      ["/v1/gifts/abcdef1234/thanks", {}, id], ["/v1/gifts/abcdef1234/cancel", {}, id], ["/v1/bonus", null, id], ["/v1/bonus?offer=doner", null, id],
      ["/v1/purchases", { offerSlug: "doner", idempotencyKey: key(), gift: { anonymous: false } }, id], ["/v1/purchases", { offerSlug: "doner", idempotencyKey: key(), useBonus: true }, id],
      ...[7, 14, 30].map((days) => [`/v1/packs/${p}/extend`, { days, idempotencyKey: key() }, id] as [string, object, number]),
      [`/v1/admin/packs/${p}/bonus`, { amount: 500, reason: "сынақ", pin: "582193" }, ADMIN]];
    for (const [path, body, who] of refused) {
      const r = await (body ? post(path, body, who) : app.request(path, { headers: hd(who) }));
      expect([path, r.status, await r.json()]).toEqual([path, 409, { ok: false, error: "feature_off" }]);
    }
    expect(await q("select count(*)::int as n from app.gifts")).toEqual([{ n: 0 }]);
    expect(await q("select count(*)::int as n from app.payments where user_id = (select id from app.users where telegram_id = 6001)")).toEqual([{ n: 1 }]); // бас тартылғандарға төлем жасалмайды
    expect(await pack(p)).toMatchObject({ bonus_scope: "none", free_extend_used: false });
    // Басқарудың қолмен ұзартуы жұмыс істейді (қолдау қызметіне)
    expect((await post(`/v1/admin/packs/${p}/extend`, { days: 7, pin: "582193" }, ADMIN)).status).toBe(200);
    // Тек тегіні қосылса — ақылысы жабық күйі қалады
    await setFeature(dbh.db, "extendFree", true);
    expect((await pj(`/v1/packs/${p}/extend`, { days: 14, idempotencyKey: key() }, id)).error).toBe("feature_off");
    expect((await pj(`/v1/packs/${p}/extend`, { days: 7, idempotencyKey: key() }, id)).ok).toBe(true);
    await allOff();
  });

  it("қосулы кезде сатылған пакет — бонус шартымен (venue), өшірулі кезде — күю шартымен (none)", async () => {
    await featuresOn(dbh.db);
    const on = (await buy(6002)).pack; expect((await pack(on.id)).bonus_scope).toBe("venue"); expect(on.bonusScope).toBe("venue");
    await allOff();
    const off = (await buy(6003)).pack; expect((await pack(off.id)).bonus_scope).toBe("none"); expect(off.bonusScope).toBe("none");
  });

  it("күю: 3 күн ішінде қайта алды → көшті; алмады → күйді, бонус жазылмады, оқиға бір рет (қатар екі тапсырмада да); хабар бір рет", async () => {
    const A = 6011, B = 6012;
    const a = (await buy(A)).pack.id, b = (await buy(B)).pack.id;
    await age(a, 2, 70); await age(b, 1, 70);
    await creditBreakage(dbh.db); // 3 күн толмады — тимейді
    expect((await pack(b)).units_left).toBe(1);
    const re = await buy(A, { fromPackId: a });
    expect(re).toMatchObject({ carried: 2, pack: { unitsLeft: 6, unitsTotal: 6 } });
    await age(b, 1, 73);
    await Promise.all([creditBreakage(dbh.db), creditBreakage(dbh.db)]); await creditBreakage(dbh.db);
    expect(await pack(b)).toMatchObject({ status: "expired", units_left: 0 });
    const [v] = await q("select coalesce(fee_pct, auto_fee_pct, 10)::int as fee from app.venues where slug = 'damdi'");
    const price = (await pack(b)).price_paid, total = (await pack(b)).units_total;
    expect(await burns(b)).toEqual([{ units_delta: -1, meta: { value: price - Math.floor((price * (total - 1)) / total), feePct: v.fee } }]);
    expect(await burns(a)).toEqual([]);
    expect(await q("select 1 from app.bonuses where pack_id = any($1)", [[a, b]])).toEqual([]);
    expect(await view(b, B)).toMatchObject({ status: "expired", unitsLeft: 0, burned: 1, bonusScope: "none" });
    expect((await get(`/v1/packs/${b}/events`, B)).events.map((e: { type: string }) => e.type)).toContain("burn");
    await notify.tick(noon); await notify.tick(noon);
    expect(msgs(B).filter((t) => t.includes("жабылды"))).toEqual([expect.stringMatching(/^🔒 «.+» пакеті жабылды\. Пайдаланылмаған 1 .+ күйді\.$/)]);
    expect(msgs(B).join("\n")).not.toMatch(HIDDEN);
    // Мекеме панелі: көшкен және күйген
    const ex = await get(`/v1/venue/${venueId}/expired`, OWNER);
    expect(ex.burned.find((x: { id: string }) => x.id === b)).toMatchObject({ state: "burned", units: 1 });
    expect(ex.items.map((x: { state: string }) => x.state)).not.toContain("burned"); // бұрынғы беттер танымайтын күй
    expect(ex.items.find((x: { id: string }) => x.id === a)).toMatchObject({ state: "carried" });
    expect(ex.summary.burnedUnits).toBeGreaterThanOrEqual(1); expect(ex.summary.bonusUnits).toBe(0);
    const ins = await get(`/v1/venue/${venueId}/insights?period=month`, OWNER);
    expect(ins.insights.money.expiredUnits).toBeGreaterThanOrEqual(1);
  });

  it("бұрын бонус шартымен сатылған пакет: бонусы дерекқорға жазылады, бірақ көрінбейді, хабар бармайды; қосқыш қосылса — шығады", async () => {
    const id = 6013; const p = (await buy(id)).pack.id;
    await q("update app.packs set bonus_scope = 'venue' where id = $1", [p]); await age(p, 2, 100); // tick «түсте» жүреді: кешке іске қосылса да 72 сағаттан асуы керек
    await notify.tick(noon);
    const [b] = await q(`select amount, "left", expires_at from app.bonuses where pack_id = $1`, [p]);
    expect(b.amount).toBeGreaterThan(0); expect(await burns(p)).toEqual([]);
    expect((await get("/v1/bonus", id)).error).toBe("feature_off");
    expect(await view(p, id)).toMatchObject({ burned: 0, bonusScope: "venue", unitsLeft: 0, status: "expired" });
    expect(msgs(id).join("\n")).not.toMatch(HIDDEN);
    expect((await get(`/v1/venue/${venueId}/expired`, OWNER)).burned.find((x: { id: string }) => x.id === p).state).toBe("burned");
    // Жасырын тұрғанда мерзімі бітіп кетпейді; ескерту де бармайды
    await q("update app.bonuses set expires_at = now() + interval '2 days' where pack_id = $1", [p]);
    expect((await notify.tick(noon)).bonusSoon).toBe(0);
    expect(await keepHiddenBonus(dbh.db)).toBe(1); expect(await keepHiddenBonus(dbh.db)).toBe(0);
    await setFeature(dbh.db, "bonus", true);
    expect(await keepHiddenBonus(dbh.db)).toBe(0);
    expect((await get("/v1/bonus", id)).balance).toBe(b.amount);
    expect((await get(`/v1/venue/${venueId}/expired`, OWNER)).items.find((x: { id: string }) => x.id === p).state).toBe("bonus");
    await allOff();
  });

  it("көшіру міндетті: rules.carry = false болса да, ұсыныс бетінен жай алса да (fromPackId-сіз), бірнеше пакет болса — бәрі; бір бірлік екі рет көшпейді", async () => {
    await q(`update app.offers set rules = coalesce(rules, '{}'::jsonb) || '{"carry": false}'::jsonb where slug = 'doner'`);
    const id = 6021;
    const a = (await buy(id)).pack, b = (await buy(id)).pack, old = (await buy(id)).pack, live = (await buy(id)).pack;
    await age(a.id, 2, 10); await age(b.id, 1, 50); await age(old.id, 1, 80); // old — 3 күннен асты
    const r = await buy(id);
    expect(r).toMatchObject({ carried: 3, pack: { unitsTotal: a.unitsTotal + 3, unitsLeft: a.unitsTotal + 3 } });
    expect(await pack(a.id)).toMatchObject({ units_left: 0, status: "used", renewed_to: r.pack.id });
    expect(await pack(b.id)).toMatchObject({ units_left: 0, status: "used" });
    expect(await pack(old.id)).toMatchObject({ units_left: 1, status: "active", renewed_to: null }); // кешіккені көшпейді — күйеді
    expect(await pack(live.id)).toMatchObject({ units_left: live.unitsTotal, status: "active" }); // мерзімі бітпеген пакет өзі көшпейді
    // Құн жоғалмайды: жаңа пакет бағасы + көшкен бірліктердің құны
    const np = await pack(r.pack.id); const [cv] = await q("select sum((meta->>'value')::int)::int as v from app.pack_events where pack_id = $1 and type = 'carry_in'", [r.pack.id]);
    expect(np.value_total).toBe(np.price_paid + cv.v);
    // Екінші рет алса — көшетіні қалмады
    expect((await buy(id)).carried).toBe(0);
    // Жаңа пакет қайтарылса — әр ескі пакетке өзінікі оралады
    const back = await pj(`/v1/packs/${r.pack.id}/refund`, {}, id);
    expect(back.carriedBack).toBe(3);
    expect((await pack(a.id)).units_left).toBe(2); expect((await pack(b.id)).units_left).toBe(1);
    // Оралған бірлік қайта көше алады, бірақ тағы да бір-ақ рет
    expect((await buy(id)).carried).toBe(3);
    await creditBreakage(dbh.db);
    expect(await burns(a.id)).toEqual([]); expect(await burns(b.id)).toEqual([]);
    expect(await burns(old.id)).toHaveLength(1);
  });

  it("қатар екі сатып алу: бірліктер тек біреуіне көшеді", async () => {
    const id = 6022; const a = (await buy(id)).pack; await age(a.id, 2, 5);
    const [x, y] = await Promise.all([buy(id), buy(id)]);
    expect([x.carried, y.carried].sort()).toEqual([0, 2]);
    expect(await q("select sum(units_delta)::int as n from app.pack_events where pack_id = $1 and type = 'carry_out'", [a.id])).toEqual([{ n: -2 }]);
  });

  it("«Тағы алу» (пакет әлі белсенді, fromPackId): қалғаны жаңа пакетке қосылады, мерзімі жаңарады; мерзімі өткен екіншісі де бірге көшеді", async () => {
    const id = 6023; const a = (await buy(id)).pack, b = (await buy(id)).pack;
    await q("update app.packs set units_left = 2, valid_until = now() + interval '6 days' where id = $1", [a.id]); await age(b.id, 1, 20);
    const r = await buy(id, { fromPackId: a.id });
    expect(r.carried).toBe(3);
    expect(new Date(r.pack.validUntil).getTime()).toBeGreaterThan(Date.now() + 20 * 86400_000);
    expect((await pack(a.id)).units_left).toBe(0);
  });

  it("басқа ұсыныс не басқа адам алса — көшпейді; кешіккен пакетті fromPackId-пен берсе де бірлігі үнсіз жоғалмайды", async () => {
    const id = 6024; const a = (await buy(id)).pack; await age(a.id, 2, 5);
    expect((await buy(id, { offerSlug: "latte" })).carried).toBe(0);
    expect((await buy(6025)).carried).toBe(0);
    expect((await pack(a.id)).units_left).toBe(2);
    await age(a.id, 2, 73);
    expect((await buy(id, { fromPackId: a.id })).carried).toBe(0);
    expect((await pack(a.id)).units_left).toBe(2);
    await creditBreakage(dbh.db);
    expect(await burns(a.id)).toHaveLength(1);
  });

  it("төлемі расталып жатқанда күйіп кетпейді: сол ұсынысқа ашық төлемі бар клиенттің пакетіне 2 сағатқа дейін тимейміз", async () => {
    const id = 6026; const a = (await buy(id)).pack; await age(a.id, 1, 73);
    const [p] = await q("insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status) select user_id, offer_id, 4, 4, 6000, now(), 'pending_payment' from app.packs where id = $1 returning id, user_id", [a.id]);
    await q("insert into app.payments (user_id, pack_id, provider, method, amount, status, idempotency_key) values ($1, $2, 'halyk', 'card', 6000, 'pending', $3)", [p.user_id, p.id, `sw-hold-${p.id}`]);
    await creditBreakage(dbh.db); expect((await pack(a.id)).units_left).toBe(1);
    await q("update app.packs set created_at = now() - interval '3 hours' where id = $1", [p.id]);
    await creditBreakage(dbh.db); expect(await burns(a.id)).toHaveLength(1);
  });

  it("ескертулер: 5, 3, 1 күн қалғанда және біткенде — бір реттен, үш тілде де бонуссыз", async () => {
    const ids = { 6031: "4 days 12 hours", 6032: "2 days 12 hours", 6034: "-10 hours" } as Record<number, string>;
    const until1 = new Date(noon.getTime() + 86400_000);
    const packs: Record<number, string> = {};
    for (const [u, t] of Object.entries(ids)) { packs[Number(u)] = (await buy(Number(u))).pack.id; await q("update app.packs set units_left = 2, valid_until = now() + $2::interval where id = $1", [packs[Number(u)], t]); }
    packs[6033] = (await buy(6033)).pack.id; await q("update app.packs set units_left = 2, valid_until = $2 where id = $1", [packs[6033], until1]);
    for (const lang of ["kk", "ru", "en"]) {
      await q("update app.users set lang = $1 where telegram_id = any($2)", [lang, [6031, 6032, 6033, 6034]]);
      await q("delete from app.notify_log where key like 'exp%'");
      const from = sent.length; const r = await notify.tick(noon);
      expect(r).toMatchObject({ expiry5: 1, expiry: 1, expiry1: 1, expired: 1 });
      const t = Object.fromEntries([6031, 6032, 6033, 6034].map((u) => [u, sent.slice(from).filter((m) => m.chatId === u).map((m) => m.text)]));
      for (const u of [6031, 6032, 6033, 6034]) { expect(t[u]).toHaveLength(1); expect(t[u][0]).not.toMatch(HIDDEN); expect(t[u][0]).toMatch(/\b2 /); }
      if (lang === "kk") { expect(t[6031][0]).toMatch(/мерзіміне 5 күн қалды\. 2 .+ бар\.$/); expect(t[6032][0]).toContain("Қайта алсаңыз, қалғаны жаңа пакетке көшеді."); expect(t[6033][0]).toMatch(/мерзімі ертең бітеді\. 2 .+ қалды\.$/); expect(t[6034][0]).toMatch(/мерзімі бітті\. 3 күн ішінде қайта алсаңыз, қалған 2 .+ жаңа пакетке көшеді\.$/); }
      if (lang === "ru") { expect(t[6031][0]).toContain("5 дней. Осталось 2 ед."); expect(t[6033][0]).toContain("заканчивается завтра"); expect(t[6034][0]).toContain("истёк. Если купите снова в течение 3 дней"); }
      if (lang === "en") { expect(t[6031][0]).toContain("expires in 5 days."); expect(t[6033][0]).toContain("expires tomorrow."); expect(t[6034][0]).toContain("Buy again within 3 days"); }
      expect(await notify.tick(noon)).toMatchObject({ expiry5: 0, expiry: 0, expiry1: 0, expired: 0 });
    }
  });

  it("уақытша тоқтатылған ұсыныс: «көшеді» деген уәде жоқ, жабылды деген хабар да бармайды; күйсе — cannot_rebuy; қайта ашылса — уәде қайтады", async () => {
    const id = 6041; const p = (await buy(id)).pack.id, e = (await buy(6042)).pack.id;
    await q("update app.packs set units_left = 2, valid_until = now() + interval '2 days 12 hours' where id = $1", [p]); await age(e, 1, 10);
    expect((await view(p, id)).rebuyClosed).toBe(false);
    await q("update app.offers set status = 'paused' where slug = 'doner'");
    expect((await view(p, id)).rebuyClosed).toBe(true);
    const from = sent.length; const r = await notify.tick(noon);
    expect(r).toMatchObject({ expiry: 1, expired: 1, offerClosed: 0 });
    const t = sent.slice(from).filter((m) => [id, 6042].includes(m.chatId)).map((m) => m.text);
    expect(t.join("\n")).not.toMatch(/көшеді/); expect(t[0]).toMatch(/Қайта алу жабық\. \d\d\.\d\d дейін пайдаланып үлгеріңіз\.$/); expect(t[1]).toContain("Қайта алу қазір жабық.");
    await age(e, 1, 73); await creditBreakage(dbh.db);
    expect((await burns(e))[0].meta.cannot_rebuy).toBe(true);
    await q("update app.offers set status = 'active' where slug = 'doner'");
    expect((await view(p, id)).rebuyClosed).toBe(false);
  });

  it("лимит толса да қайта алу жабық саналады (айлық лимит, бір адамға шек, сатылым соңы)", async () => {
    const id = 6043; const p = (await buy(id)).pack.id; const [cur] = await q("select rules from app.offers where slug = 'doner'");
    for (const rule of [{ monthlyLimit: 1 }, { perUserLimit: 1 }, { saleUntil: "2020-01-01" }]) {
      await q("update app.offers set rules = coalesce(rules, '{}'::jsonb) || $1::jsonb where slug = 'doner'", [JSON.stringify(rule)]);
      expect([rule, (await view(p, id)).rebuyClosed]).toEqual([rule, true]);
      await q("update app.offers set rules = $1 where slug = 'doner'", [cur.rules]);
    }
    expect((await view(p, id)).rebuyClosed).toBe(false);
  });

  it("ұсыныс біржола жабылса: сатылған пакет кассада жұмыс істейді, иесіне хабар бір рет, «көшеді» деген сөз жоқ", async () => {
    const body = { title: "Сынақ донері", titleRu: "Пробный донер", sizes: [{ units: 4, price: 6000 }], regularUnitPrice: 2000, validDays: 30, rules: { preorder: true, branches: null }, publish: true };
    const mk = await pj(`/v1/venue/${venueId}/offers`, body, OWNER); // панель carry мен extend-ті жібермейді — қабылданады
    expect(mk.ok).toBe(true);
    const oid = mk.offer.id; await q("update app.offers set status = 'active' where id = $1", [oid]);
    const [o] = await q("select slug, rules from app.offers where id = $1", [oid]); expect(o.rules).toMatchObject({ carry: true, extend: true });
    const id = 6051, done = 6052; const p = (await buy(id, { offerSlug: o.slug })).pack.id, u = (await buy(done, { offerSlug: o.slug })).pack.id;
    await q("update app.packs set units_left = 0, status = 'used' where id = $1", [u]); // біткен пакет иесіне хабар керек емес
    await q("update app.packs set valid_until = now() + interval '2 days 12 hours' where id = $1", [p]);
    expect((await pj(`/v1/venue/${venueId}/offers/${oid}/remove`, {}, OWNER)).ok).toBe(true);
    const from = sent.length; expect((await notify.tick(noon)).offerClosed).toBe(1); expect((await notify.tick(noon)).offerClosed).toBe(0);
    const t = sent.slice(from).filter((m) => m.chatId === id).map((m) => m.text);
    expect(t.filter((x) => x.includes("ұсынысы жабылды"))).toEqual([expect.stringMatching(/^🚪 «Сынақ донері» ұсынысы жабылды, қайта алу болмайды\. Қалған 4 дана бар, \d\d\.\d\d дейін пайдаланып үлгеріңіз\.$/)]);
    expect(t.join("\n")).not.toMatch(/көшеді/); expect(sent.slice(from).some((m) => m.chatId === done)).toBe(false);
    expect((await view(p, id)).rebuyClosed).toBe(true);
    const use = await pj("/v1/redeem", { packId: p, qr: makeDynamicQr(TOKEN, branchId, 1).payload, units: 1, idempotencyKey: key() }, id);
    expect(use.ok).toBe(true); expect((await pack(p)).units_left).toBe(3);
    expect((await buy(id, { offerSlug: o.slug })).error).toBe("offer_unavailable");
    // Бұрын жабылған ұсыныс (ended_at жоқ не ескі) — хабар жоқ
    await q("update app.offers set ended_at = null where id = $1", [oid]); await q("delete from app.notify_log where key like 'oend:%'");
    expect((await notify.tick(noon)).offerClosed).toBe(0);
  });

  it("мекеме панелі: carry/extend жіберілмесе — сақталған мәні қалады; ескі панель жіберсе — қабылданады", async () => {
    const [o] = await q("select id, title, title_ru, regular_unit_price, valid_days, photos, details from app.offers where slug = 'doner'");
    await q(`update app.offers set rules = '{"carry": false, "extend": false, "preorder": true, "branches": null}'::jsonb where id = $1`, [o.id]);
    const put = (rules: object) => app.request(`/v1/venue/${venueId}/offers/${o.id}`, { method: "PUT", headers: h(OWNER), body: JSON.stringify({ title: o.title.split(" · ")[0], titleRu: o.title_ru ?? "Донер", sizes: [{ units: 4, price: 6000 }], regularUnitPrice: o.regular_unit_price, validDays: o.valid_days, rules, photos: [] }) });
    const rules = async () => (await q("select rules from app.offers where id = $1", [o.id]))[0].rules;
    expect((await put({ preorder: true, branches: null })).status).toBe(200); expect(await rules()).toMatchObject({ carry: false, extend: false });
    expect((await put({ carry: true, extend: true, preorder: true, branches: null })).status).toBe(200); expect(await rules()).toMatchObject({ carry: true, extend: true });
  });

  it("жолдағы сыйлық жоғалмайды: сыйлау өшірілсе, қабылданбаған пакет жіберушіге қайтады; қосулы болса — тимейді", async () => {
    await featuresOn(dbh.db);
    const id = 6061; const g = await buy(id, { gift: { anonymous: false } }); const pid = g.pack.id;
    expect(await returnPendingGifts(dbh.db)).toBe(0); expect((await pack(pid)).status).toBe("gifted");
    expect((await app.request(`/gift/${g.gift.code}`)).status).toBe(200);
    await allOff();
    const page = await app.request(`/gift/${g.gift.code}`); const html = await page.text();
    expect(page.status).toBe(404); expect(html).toContain("Бұл сілтеме жұмыс істемейді"); expect(html).not.toMatch(HIDDEN);
    expect(await returnPendingGifts(dbh.db)).toBe(1); expect(await returnPendingGifts(dbh.db)).toBe(0);
    expect(await view(pid, id)).toMatchObject({ status: "active", unitsLeft: g.pack.unitsTotal });
    expect(await (await app.request("/account/delete")).text()).not.toMatch(HIDDEN);
  });

  it("хабарламалар жәшігі: сыйлық, бонус, ұзарту хабарлары тізімде де, санақта да жоқ; қосылса — қайта көрінеді", async () => {
    const id = 6071; await buy(id); const [u] = await q("select id from app.users where telegram_id = $1", [id]); await q("delete from app.user_inbox where user_id = $1", [u.id]);
    const add = (kk: string, start: string | null) => q("insert into app.user_inbox (user_id, text_kk, text_ru, start) values ($1, $2, 'ру', $3)", [u.id, kk, start]);
    await add("✅ Қолданылды", null); await add("🎁 Досыңыз сізге сыйлық жіберді", "gift_abc"); await add("🙏 А. сыйлығыңызға рақмет айтты: «Т».", null); await add("💰 300 ₸ Medeo бонусыңның мерзіміне 7 күн қалды.", "p_bonus");
    await add("⏳ «Т» пакетінің мерзіміне 5 күн қалды. Үлгермесең — бір рет тегін 7 күнге ұзартуға болады.", "pk_x");
    const off = await get("/v1/me/inbox", id); expect(off.items.map((x: { text: string }) => x.text)).toEqual(["✅ Қолданылды"]); expect(off.unread).toBe(1);
    await featuresOn(dbh.db); const on = await get("/v1/me/inbox", id); expect(on.items).toHaveLength(5); expect(on.unread).toBe(5); await allOff();
  });

  it("/cron/tick өшірулі күйде де толық өтеді", async () => {
    const r = await app.request("/cron/tick", { method: "POST", headers: { "X-Cron-Key": "k".repeat(32) } });
    expect(r.status).toBe(200); expect((await r.json()).ok).toBe(true);
  });
});
