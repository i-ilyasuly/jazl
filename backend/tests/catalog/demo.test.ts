// 40 үлгі карточка (Патша бекіткен, 2026-12-27): деректің өзі, жұмыс істеп тұрған серверде жаңаруы, нақты төлемде жасырылуы.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { CATEGORIES } from "../../src/core/categories.js";
import { loadConfig } from "../../src/core/config.js";
import { createDb } from "../../src/db/client.js";
import { DEMO_FILE, readSeed, seedCatalog } from "../../src/db/seed.js";
import { OLD_OFFERS, RENAME, hideDemo, refreshDemo } from "../../src/db/demo.js";
import { runMigrations } from "../../src/db/migrate.js";
import { unitEn } from "../../src/core/i18n.js";
import { SETTING_DEFAULTS } from "../../src/core/settings.js";

const D = readSeed(DEMO_FILE);
type Det = Record<string, unknown> & { packName: string; packNameRu: string; packNameEn: string; includes: unknown[]; demo: { active: number; sold: number; month?: number } };
const det = (o: { details: unknown }) => o.details as Det;

describe("Үлгі каталог: дерек", () => {
  it("17 мекеме, 40 жазылым; атауы, фотосы қайталанбайды, әр мекеменің жазылымы бар", () => {
    expect([D.venues.length, D.offers.length]).toEqual([17, 40]);
    for (const f of [(o: (typeof D.offers)[number]) => o.slug, (o: (typeof D.offers)[number]) => o.photos[0], (o: (typeof D.offers)[number]) => det(o).packName, (o: (typeof D.offers)[number]) => det(o).packNameRu, (o: (typeof D.offers)[number]) => det(o).packNameEn]) expect(new Set(D.offers.map(f)).size).toBe(40);
    for (const v of D.venues) expect(D.offers.some((o) => o.venueSlug === v.slug), v.slug).toBe(true);
    expect(new Set(D.venues.map((v) => v.branches[0].address)).size).toBe(17);
  });
  it("баға ережесі: әр көлемнің жеңілдігі 10%-дан бастап шектен аспайды, үлкені әрқашан тиімдірек", () => {
    for (const o of D.offers) {
      const sizes = o.sizes as { units: number; price: number }[];
      expect(sizes[0]).toEqual({ units: o.units, price: o.price });
      sizes.forEach((s, i) => {
        const off = 1 - s.price / (s.units * o.regularUnitPrice);
        expect(off, `${o.slug} ${s.units}`).toBeGreaterThanOrEqual(0.1);
        expect(off, `${o.slug} ${s.units}`).toBeLessThanOrEqual(SETTING_DEFAULTS.maxDiscount / 100);
        if (i) expect(s.price / s.units, `${o.slug} ${s.units}`).toBeLessThan(sizes[i - 1].price / sizes[i - 1].units);
      });
    }
  });
  it("үш тілде толық; санаты тізімнен; бірлік сөзінің ағылшыншасы бар; атауы «Өнім · N бірлік»", () => {
    for (const o of D.offers) {
      const d = det(o);
      for (const k of ["packName", "take", "use", "includes", "excludes", "duration", "about"]) for (const l of ["", "Ru", "En"]) expect(d[k + l], `${o.slug} ${k}${l}`).toBeTruthy();
      expect(o.titleRu && o.titleEn, o.slug).toBeTruthy();
      expect(o.title.endsWith(` · ${o.units} ${o.unitName}`), o.slug).toBe(true);
      expect(CATEGORIES[o.kind].map((c) => c.kk), o.slug).toContain(o.category);
      expect(unitEn(o.unitName, 2), o.slug).not.toBe("uses");
      expect(`${o.titleEn} ${d.packNameEn} ${JSON.stringify([d.includesEn, d.excludesEn, d.durationEn, d.aboutEn, d.takeEn, d.useEn])}`, o.slug).not.toMatch(/[а-яёәғқңөұүһі]/i);
      // Кірмейтіні тек excludes ішінде: includes-те тұрса, клиент оны ✓ белгісімен көреді (Патша, 2026-12-28)
      expect(JSON.stringify([d.includes, d.includesRu, d.includesEn]), o.slug).not.toMatch(/кірмейді|не вход|not included/i);
      // Уақытқа жазылған клиент келгенде QR сканерлемейді, кассирге кодты айтады
      if (o.kind === "hair") expect(d.use, o.slug).toMatch(/кодты айту/);
      if (d.demo.month) expect(d.demo.month).toBeLessThan((o.rules as { monthlyLimit: number }).monthlyLimit);
    }
  });
  it("фотосы өз сайтымызда тұр (site/public/demo), сыртқы сайтқа сілтемейді", () => {
    for (const o of D.offers) { const m = /^https:\/\/medeo-site\.vercel\.app\/demo\/([a-z0-9-]+)\.webp$/.exec(o.photos[0]); expect(m?.[1], o.slug).toBe(o.slug);
      expect(existsSync(fileURLToPath(new URL(`../../site/public/demo/${m![1]}.webp`, import.meta.url))), o.slug).toBe(true); }
  });
  it("нақты компания аты жоқ, ескі slug-тармен қақтығыспайды", () => {
    const old = new Set(OLD_OFFERS);
    for (const o of D.offers) expect(old.has(o.slug), o.slug).toBe(false);
    expect(JSON.stringify(D)).not.toMatch(/bahandi|dodo|coffee ?boom|starbucks/i);
    for (const to of Object.values(RENAME)) expect(D.venues.some((v) => v.slug === to), to).toBe(true);
  });
});

const URL_ = process.env.TEST_DATABASE_URL;
describe.skipIf(!URL_)("Үлгі каталог: жұмыс істеп тұрған сервер", () => {
  const cfg = loadConfig({ ...process.env, DATABASE_URL: URL_, DB_SSL: "disable", BOT_TOKEN: "1:x", NODE_ENV: "test" } as NodeJS.ProcessEnv);
  let dbh: ReturnType<typeof createDb>; let app: ReturnType<typeof createApp>;
  const rows = async <T>(q: ReturnType<typeof sql>) => (await dbh.db.execute(q)).rows as T[];
  type Cat = { venues: { slug: string; name: string }[]; offers: { slug: string; venueSlug: string; stats: { sold: number; active: number }; limit: { monthly: number; left: number } | null; details: Record<string, unknown> }[] };
  const cat = async () => (await (await app.request("/v1/catalog")).json()) as Cat;
  beforeAll(async () => {
    dbh = createDb(cfg); await dbh.db.execute(sql`drop schema if exists app cascade`); await dbh.db.execute(sql`drop schema if exists app_migrations cascade`);
    await runMigrations(URL_!, "disable"); app = createApp(cfg, dbh.db);
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("үлгісі жоқ дерекқорға ештеңе қоспайды", async () => {
    expect(await refreshDemo(dbh.db)).toBeNull();
    expect((await cat()).venues).toEqual([]);
  });
  it("ескі 10 мекеме атауын ауыстырады: id, қызметкері, пакеті сақталады; ескі жазылым тоқтайды, қолмен жасалғаны қалады", async () => {
    await seedCatalog(dbh.db); // ескі каталог (tests/fixtures)
    const [v] = await rows<{ id: string }>(sql`select id from app.venues where slug = 'bahandi'`);
    const [u] = await rows<{ id: string }>(sql`insert into app.users (telegram_id, first_name) values (77001, 'Сынақ') returning id`);
    await dbh.db.execute(sql`insert into app.venue_staff (venue_id, user_id, role, status) values (${v.id}, ${u.id}, 'owner', 'active')`);
    await dbh.db.execute(sql`insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status) select ${u.id}, id, 4, 3, 10800, 10800, now() + interval '20 days', 'active' from app.offers where slug = 'burger-combo'`);
    await dbh.db.execute(sql`insert into app.offers (venue_id, slug, title, kind, unit_name, units, price, regular_unit_price, status) values (${v.id}, 'qolmen-1', 'Қолмен · 4 дана', 'food', 'дана', 4, 6000, 2000, 'active')`);
    expect(await refreshDemo(dbh.db)).toEqual({ venues: 17, offers: 40 });
    const c = await cat();
    expect(c.venues.length).toBe(17); expect(c.venues.map((x) => x.name)).not.toContain("Bahandi");
    expect(c.offers.length).toBe(41); expect(c.offers.map((o) => o.slug)).toContain("qolmen-1");
    const [n] = await rows<{ slug: string; name: string; staff: number }>(sql`select slug, name, (select count(*) from app.venue_staff s where s.venue_id = v.id)::int as staff from app.venues v where id = ${v.id}`);
    expect(n).toEqual({ slug: "bir-burger", name: "Bir Burger", staff: 1 });
    const old = await rows<{ slug: string; status: string; ended_at: string | null; packs: number }>(sql`select slug, status, ended_at, (select count(*) from app.packs p where p.offer_id = o.id)::int as packs from app.offers o where slug in (${sql.join([...OLD_OFFERS].map((x) => sql`${x}`), sql`, `)})`);
    expect(old.length).toBe(OLD_OFFERS.length);
    for (const o of old) expect([o.status, o.ended_at], o.slug).toEqual(["paused", null]); // ended емес: пакет иелеріне «жабылды» деген хабар бармайды
    expect(old.find((o) => o.slug === "burger-combo")!.packs).toBe(1);
  });
  it("екінші рет ештеңе жазбайды: панельдегі түзету келесі орнатуда өшпейді", async () => {
    await dbh.db.execute(sql`update app.offers set price = 12345 where slug = 'morning-coffee'`);
    expect(await refreshDemo(dbh.db)).toBeNull();
    expect((await rows<{ price: number }>(sql`select price from app.offers where slug = 'morning-coffee'`))[0].price).toBe(12345);
  });
  it("карточкадағы үлгі сандар: белсенді пакет пен «қалды»; ішкі белгі клиентке шықпайды, дерекқорда жалған пакет жоқ", async () => {
    const c = await cat(); const of = (s: string) => c.offers.find((o) => o.slug === s)!;
    expect(of("morning-coffee").stats.active).toBe(86);
    expect(of("sushi-for-two").limit).toMatchObject({ monthly: 40, left: 9 });
    expect(of("party-ready").limit).toMatchObject({ monthly: 30, left: 3 });
    for (const o of c.offers) expect(o.details?.demo, o.slug).toBeUndefined();
    expect((await rows<{ n: number }>(sql`select count(*)::int as n from app.packs`))[0].n).toBe(1);
  });
  it("Патша өшіруді сұраған екеуі (0069): тарихы бос болса толық өшеді, пакеті болса тек жасырылады, басқаларға тиіспейді", async () => {
    const mig = () => dbh.db.execute(sql.raw(readFileSync(fileURLToPath(new URL("../drizzle/0069_remove_two_samples.sql", import.meta.url)), "utf8")));
    const make = async () => {
      await dbh.db.execute(sql`insert into app.venues (slug, name, kind, city, status) values ('yudll-1797', 'юдлль', 'food', 'karaganda', 'active')`);
      await dbh.db.execute(sql`insert into app.branches (venue_id, address) select id, 'x' from app.venues where slug = 'yudll-1797'`);
      await dbh.db.execute(sql`insert into app.venue_staff (venue_id, user_id, role, status) select v.id, u.id, 'owner', 'active' from app.venues v, app.users u where v.slug = 'yudll-1797' limit 1`);
      await dbh.db.execute(sql`insert into app.venue_applications (user_id, status, venue_id) select u.id, 'approved', v.id from app.venues v, app.users u where v.slug = 'yudll-1797' limit 1`);
      await dbh.db.execute(sql`insert into app.offers (venue_id, slug, title, kind, unit_name, units, price, regular_unit_price, status) select id, 'tauyq-shaurmasy-1770', 'Тауық шаурмасы · 4 дана', 'food', 'дана', 4, 6000, 2000, 'active' from app.venues where slug = 'bir-burger'`);
      await dbh.db.execute(sql`insert into app.favorites (user_id, offer_id) select u.id, o.id from app.users u, app.offers o where o.slug = 'tauyq-shaurmasy-1770' limit 1`);
    };
    const left = async () => [(await rows<{ status: string }>(sql`select status from app.venues where slug = 'yudll-1797'`))[0]?.status, (await rows<{ status: string }>(sql`select status from app.offers where slug = 'tauyq-shaurmasy-1770'`))[0]?.status];
    const before = (await cat()).offers.length;
    await make(); expect((await cat()).offers.length).toBe(before + 1);
    await mig(); expect(await left()).toEqual([undefined, undefined]);
    expect((await rows<{ n: number }>(sql`select count(*)::int as n from app.venue_applications where status = 'approved' and venue_id is null`))[0].n).toBe(1);
    const c = await cat(); expect(c.offers.length).toBe(before); expect(c.venues.length).toBe(17);
    // тарихы бар болса: пакет сақталады, екеуі де клиентке көрінбейді
    await make(); await dbh.db.execute(sql`insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status) select u.id, o.id, 4, 3, 6000, 6000, now() + interval '9 days', 'active' from app.users u, app.offers o where o.slug = 'tauyq-shaurmasy-1770' limit 1`);
    await dbh.db.execute(sql`insert into app.offers (venue_id, slug, title, kind, unit_name, units, price, regular_unit_price, status) select id, 'yudll-1', 'Бір · 4 дана', 'food', 'дана', 4, 6000, 2000, 'active' from app.venues where slug = 'yudll-1797'`);
    await dbh.db.execute(sql`insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, value_total, valid_until, status) select u.id, o.id, 4, 3, 6000, 6000, now() + interval '9 days', 'active' from app.users u, app.offers o where o.slug = 'yudll-1' limit 1`);
    await mig(); expect(await left()).toEqual(["closed", "paused"]);
    expect((await cat()).offers.length).toBe(before); expect((await rows<{ n: number }>(sql`select count(*)::int as n from app.venue_staff s join app.venues v on v.id = s.venue_id where v.slug = 'yudll-1797'`))[0].n).toBe(1); // жартылай өшірілмейді
    await mig(); // қайта жүрсе де қате шықпайды
  });
  it("нақты төлем режимі: үлгі мекеме каталогтан жоғалады, қайта орнату оны қайтармайды, өтініммен қосылған мекеме қалады", async () => {
    await dbh.db.execute(sql`insert into app.venues (slug, name, kind, city, status) values ('shyn-mekeme', 'Шын мекеме', 'food', 'karaganda', 'active')`);
    expect(await hideDemo(dbh.db)).toBe(17); expect(await hideDemo(dbh.db)).toBe(0);
    await dbh.db.execute(sql`delete from app.settings where key = 'demoCatalog'`);
    expect(await refreshDemo(dbh.db)).toBeNull();
    const c = await cat(); expect(c.venues.map((x) => x.slug)).toEqual(["shyn-mekeme"]); expect(c.offers).toEqual([]);
  });
});
