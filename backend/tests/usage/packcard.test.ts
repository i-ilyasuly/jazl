// Пакет картасы (Bot API 10.4 HTML widget): сатып алу → карта, қолдану → санақ жаңарады, мерзім → күй, қайталанбайды, жіберілмесе қайта сұралмайды
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import zlib from "node:zlib";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { openSeedBranches } from "../helpers.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { makeDynamicQr } from "../../src/services/qr.js";
import { packCardHtml } from "../../src/bot/packCard.js";
import type { TgCall } from "../../src/bot/api.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;

describe("пакет картасының коды", () => {
  it("шектен әлдеқайда кіші (4096 байт сығылған), сыртқы ресурс жоқ, екі тілде", () => {
    for (const l of ["kk", "ru"] as const) {
      const h = packCardHtml(l, "Mmedeo_bot");
      expect(zlib.deflateSync(h, { level: 9 }).length).toBeLessThan(2500);
      expect(h).not.toMatch(/<script src|<link|@font-face|https?:\/\/(?!t\.me)/);
      expect(h).toContain("chatDataChanged");
    }
  });
});

d("Пакет картасы", () => {
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test" });
  let dbh: ReturnType<typeof createDb>; let app: ReturnType<typeof createApp>; let damdi = "";
  const calls: { method: string; body: Record<string, unknown> }[] = [];
  let failSend = false; let refuse = false; let mid = 500;
  const call: TgCall = async (method, body) => {
    calls.push({ method, body: body as Record<string, unknown> });
    if (method === "sendWidget") return refuse ? { ok: false, description: "Bad Request: INPUT_MEDIA_WIDGET_NOT_ALLOWED" } : failSend ? { ok: false, description: "Forbidden: bot was blocked by the user" } : { ok: true, result: { message_id: ++mid } };
    if (method === "sendMessage") return { ok: true, result: { message_id: ++mid } };
    return { ok: true, result: true };
  };
  const h = (id = 9101) => ({ Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "К" }) }, TOKEN), "Content-Type": "application/json" });
  const pj = async (p: string, b: object, id = 9101) => (await app.request(p, { method: "POST", headers: h(id), body: JSON.stringify(b) })).json();
  let n = 0; const key = () => "pc-" + Date.now() + "-" + n++;
  const tick = async () => { await new Promise((r) => setTimeout(r, 50)); };
  const of = (m: string) => calls.filter((c) => c.method === m);
  const state = (c: { body: Record<string, unknown> }) => JSON.parse(String(c.body.chat_data));

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL }); await admin.connect();
    await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await admin.end();
    await runMigrations(URL!, "disable"); dbh = createDb(cfg); await seedCatalog(dbh.db); await openSeedBranches(dbh.pool); app = createApp(cfg, dbh.db, { botCall: call });
    damdi = (await dbh.pool.query("select b.id from app.branches b join app.venues v on v.id = b.venue_id where v.slug = 'damdi'")).rows[0].id;
  });
  afterAll(async () => { await dbh?.pool.end(); });

  it("сатып алу → клиентке карта (санақ 4/4, мәтін мен батырма ескі клиентке), қолдану → санақ 3/4, дыбыссыз", async () => {
    const pack = (await pj("/v1/purchases", { offerSlug: "doner", method: "test", idempotencyKey: key() })).pack.id;
    await tick();
    const sent = of("sendWidget");
    expect(sent).toHaveLength(1);
    expect(sent[0].body.chat_id).toBe(9101);
    expect(state(sent[0])).toMatchObject({ id: pack, l: 4, n: 4, s: "a" });
    expect(String(sent[0].body.caption)).toContain("Пакет картасы");
    expect(JSON.stringify(sent[0].body.reply_markup)).toContain(`/app/pk_${pack}`);
    expect((await pj("/v1/redeem", { packId: pack, qr: makeDynamicQr(TOKEN, damdi, 1).payload, units: 1, idempotencyKey: key() })).ok).toBe(true);
    await tick();
    const ed = of("editMessageWidgetData");
    expect(ed).toHaveLength(1);
    expect(ed[0].body.message_id).toBe(mid);
    expect(state(ed[0])).toMatchObject({ l: 3, n: 4, s: "a" });
    // Қайта шақыру — өзгеріс жоқ: екінші карта да, артық жаңарту да жоқ
    const res = await app.request("/cron/tick", { method: "POST" });
    expect(res.status).toBe(404); // CRON_KEY жоқ — бірақ күйі өзгермеген, тексеру төменде sweep-пен
    expect(of("sendWidget")).toHaveLength(1);
  });

  it("жоспарлы тексеріс: мерзімі біткен пакет — карта «Мерзімі бітті» күйіне өтеді; жіберілмеген карта (-1) қайта сұралмайды", async () => {
    const c2 = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", CRON_KEY: "cron-key-1234567890" });
    const app2 = createApp(c2, dbh.db, { botCall: call });
    await dbh.pool.query("update app.packs set valid_until = now() - interval '1 hour' where widget_msg_id > 0");
    const r = await (await app2.request("/cron/tick", { method: "POST", headers: { "X-Cron-Key": "cron-key-1234567890" } })).json();
    expect(r.cards.updated).toBe(1);
    expect(state(of("editMessageWidgetData").at(-1)!)).toMatchObject({ s: "e" });
    failSend = true;
    const pack2 = (await pj("/v1/purchases", { offerSlug: "doner", method: "test", idempotencyKey: key() }, 9102)).pack.id;
    await tick();
    expect((await dbh.pool.query("select widget_msg_id from app.packs where id = $1", [pack2])).rows[0].widget_msg_id).toBe(-2);
    const before = of("sendWidget").length;
    await app2.request("/cron/tick", { method: "POST", headers: { "X-Cron-Key": "cron-key-1234567890" } });
    expect(of("sendWidget").length).toBe(before);
    failSend = false;
  });

  it("Telegram виджетті жапса (INPUT_MEDIA_WIDGET_NOT_ALLOWED) — мәтіндік карта, қолданғанда editMessageText (батырмасымен), келесісі бірден мәтінмен", async () => {
    const { _resetWidgetRefusal } = await import("../../src/bot/packCard.js");
    _resetWidgetRefusal(); refuse = true;
    const pack = (await pj("/v1/purchases", { offerSlug: "doner", method: "test", idempotencyKey: key() }, 9103)).pack.id;
    await tick();
    const msg = of("sendMessage").at(-1)!;
    expect(msg.body.chat_id).toBe(9103);
    expect(String(msg.body.text)).toContain("<b>4</b> / 4 қалды");
    expect(String(msg.body.text)).toContain("▰▰▰▰");
    expect((await dbh.pool.query("select widget_msg_id, widget_state from app.packs where id = $1", [pack])).rows[0].widget_state).toMatch(/^T\|/);
    expect((await pj("/v1/redeem", { packId: pack, qr: makeDynamicQr(TOKEN, damdi, 1).payload, units: 1, idempotencyKey: key() }, 9103)).ok).toBe(true);
    await tick();
    const ed = of("editMessageText").at(-1)!;
    expect(String(ed.body.text)).toContain("<b>3</b> / 4 қалды");
    expect(JSON.stringify(ed.body.reply_markup)).toContain(`pk_${pack}`);
    const widgetsBefore = of("sendWidget").length;
    await pj("/v1/purchases", { offerSlug: "doner", method: "test", idempotencyKey: key() }, 9103);
    await tick();
    expect(of("sendWidget").length).toBe(widgetsBefore); // бас тартқан соң виджетті қайта сұрамаймыз
    refuse = false; _resetWidgetRefusal();
  });

  it("виджет қайта ашылса (6 сағаттан кейін): жоспарлы тексеріс мәтіндік картаны виджетке ауыстырады, ескі мәтінді өшіреді; әлі жабық болса — бір рет қана сұрайды", async () => {
    const { _resetWidgetRefusal, _expireWidgetRefusal } = await import("../../src/bot/packCard.js");
    const c2 = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", CRON_KEY: "cron-key-1234567890" });
    const app2 = createApp(c2, dbh.db, { botCall: call });
    const cron = async () => (await app2.request("/cron/tick", { method: "POST", headers: { "X-Cron-Key": "cron-key-1234567890" } })).json();
    _resetWidgetRefusal(); refuse = true;
    const pack = (await pj("/v1/purchases", { offerSlug: "doner", method: "test", idempotencyKey: key() }, 9104)).pack.id;
    await tick();
    const textId = (await dbh.pool.query("select widget_msg_id from app.packs where id = $1", [pack])).rows[0].widget_msg_id;
    expect((await dbh.pool.query("select widget_state from app.packs where id = $1", [pack])).rows[0].widget_state).toMatch(/^T\|/);
    // 6 сағат өтті, Telegram әлі жабық: бір ғана сынақ сұрауы, карта мәтін болып қалады
    _expireWidgetRefusal();
    let before = of("sendWidget").length;
    let r = await cron();
    expect(of("sendWidget").length).toBe(before + 1);
    expect(r.cards.upgraded).toBe(0);
    expect(r.cards.widget.refused).toBe(true);
    // Келесі тексерісте (6 сағат толмай) — сұрамаймыз
    before = of("sendWidget").length;
    await cron();
    expect(of("sendWidget").length).toBe(before);
    // Telegram виджетті ашты
    refuse = false; _expireWidgetRefusal();
    r = await cron();
    expect(r.cards.upgraded).toBeGreaterThanOrEqual(1);
    expect(r.cards.widget.refused).toBe(false);
    const row = (await dbh.pool.query("select widget_msg_id, widget_state from app.packs where id = $1", [pack])).rows[0];
    expect(row.widget_state).not.toMatch(/^T\|/);
    expect(row.widget_msg_id).not.toBe(textId);
    expect(of("deleteMessage").some((c) => c.body.message_id === textId && c.body.chat_id === 9104)).toBe(true);
    // Бірлік қолданылса — енді виджет жаңарады (editMessageWidgetData)
    expect((await pj("/v1/redeem", { packId: pack, qr: makeDynamicQr(TOKEN, damdi, 1).payload, units: 1, idempotencyKey: key() }, 9104)).ok).toBe(true);
    await tick();
    expect(state(of("editMessageWidgetData").at(-1)!)).toMatchObject({ id: pack, l: 3 });
    _resetWidgetRefusal();
  });
});
