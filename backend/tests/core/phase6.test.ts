// 6-кезең регрессия тесттері (#34–#37, #34 A, #37 A, 46-құжат):
// тегін/ақылы ұзарту, бөліп төлеу, сыйлық, көп пакетті бонус қайтару және сатып алу тарихы.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createApp } from "../../src/app.js";
import { createDb } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { seedCatalog } from "../../src/db/seed.js";
import { signInitData } from "../../src/auth/telegram.js";
import { loadConfig } from "../../src/core/config.js";
import { setFeature } from "../../src/core/settings.js";
import { finalizeExtend, returnPendingGifts } from "../../src/routes/pack-actions/index.js";
import { applyEvent } from "../../src/routes/payments.js";
import { refundPack } from "../../src/services/refund.js";
import { inboxVisible } from "../../src/notify/inbox.js";
import { sql } from "drizzle-orm";
import type { PaymentProvider } from "../../src/payments/types.js";

const URL = process.env.TEST_DATABASE_URL;
const TOKEN = "123456:TEST-token-not-real";
const d = URL ? describe : describe.skip;

d("6-кезең интеграция (#34–#37)", () => {
  const OWNER = 1601, U1 = 1602, U2 = 1603, U3 = 1604;
  const cfg = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", MEDIA_DIR: "/tmp/medeo-media-p6", HALYK_INSTALLMENT: "on", HALYK_MODE: "test", HALYK_CLIENT_ID: "cid", HALYK_CLIENT_SECRET: "csec", HALYK_TERMINAL_ID: "tid" });
  const cfgNoInst = loadConfig({ DATABASE_URL: URL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", MEDIA_DIR: "/tmp/medeo-media-p6", HALYK_INSTALLMENT: "off", HALYK_MODE: "test", HALYK_CLIENT_ID: "cid", HALYK_CLIENT_SECRET: "csec", HALYK_TERMINAL_ID: "tid" });
  let dbh: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;
  let appNoInst: ReturnType<typeof createApp>;
  let venueId = "", offerId = "";
  let seq = 0;
  const key = () => `p6-${Date.now()}-${seq++}`;
  const h = (id: number) => ({
    Authorization: "tma " + signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "U" + id }) }, TOKEN),
    "Content-Type": "application/json",
  });
  const pj = async (a: ReturnType<typeof createApp>, path: string, body: object, id: number) => {
    const r = await a.request(path, { method: "POST", headers: h(id), body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const gj = async (a: ReturnType<typeof createApp>, path: string, id?: number) => {
    const r = await a.request(path, id ? { headers: h(id) } : {});
    return { status: r.status, body: await r.json() };
  };
  const q = (s: string, p: unknown[] = []) => dbh.pool.query(s, p).then((r) => r.rows);

  beforeAll(async () => {
    const c = new pg.Client({ connectionString: URL });
    await c.connect();
    await c.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade");
    await c.end();
    await runMigrations(URL!, "disable");
    dbh = createDb(cfg);
    await seedCatalog(dbh.db);
    app = createApp(cfg, dbh.db);
    appNoInst = createApp(cfgNoInst, dbh.db);

    const [o] = await q("select id, venue_id from app.offers where slug = 'doner'");
    offerId = o.id; venueId = o.venue_id;
    await pj(app, "/v1/me", {}, OWNER);
    const [ow] = await q("select id from app.users where telegram_id = $1", [OWNER]);
    await q("insert into app.venue_staff (venue_id, user_id, role, status) values ($1, $2, 'owner', 'active')", [venueId, ow.id]);
    await setFeature(dbh.db, "gifts", true);
    await setFeature(dbh.db, "bonus", true);
    await setFeature(dbh.db, "extendFree", true);
    await setFeature(dbh.db, "extendPaid", true);
    await setFeature(dbh.db, "installment", true);
  });

  afterAll(async () => { await dbh?.pool.end(); });

  it("#34: rules.extend=false каталогта және packDto-да көрінеді, /extend 409 extend_disabled; тегін ұзарту идемпотентті", async () => {
    const bought = await pj(app, "/v1/purchases", { offerSlug: "doner", idempotencyKey: key() }, U1);
    const p1 = bought.body.pack.id as string;
    const fk = key();
    const ext1 = await pj(app, `/v1/packs/${p1}/extend`, { days: 7, idempotencyKey: fk }, U1);
    expect(ext1.status).toBe(200);
    const ext2 = await pj(app, `/v1/packs/${p1}/extend`, { days: 7, idempotencyKey: fk }, U1);
    expect(ext2.status).toBe(200);
    expect(ext2.body.repeated).toBe(true);
    expect(ext2.body.validUntil).toBe(ext1.body.validUntil);

    await q(`update app.offers set rules = coalesce(rules, '{}'::jsonb) || '{"extend": false}'::jsonb where id = $1`, [offerId]);
    const cat = await gj(app, "/v1/catalog");
    const doner = (cat.body.offers as { slug: string; rules: Record<string, unknown> | null }[]).find((x) => x.slug === "doner");
    expect(doner?.rules?.extend).toBe(false);

    const b2 = await pj(app, "/v1/purchases", { offerSlug: "doner", idempotencyKey: key() }, U1);
    const p2 = b2.body.pack.id as string;
    expect(b2.body.pack.offer.extend).toBe(false);
    const ref = await pj(app, `/v1/packs/${p2}/extend`, { days: 7, idempotencyKey: key() }, U1);
    expect(ref.status).toBe(409);
    expect(ref.body.error).toBe("extend_disabled");

    await q(`update app.offers set rules = coalesce(rules, '{}'::jsonb) - 'extend' where id = $1`, [offerId]);
  });

  it("#35: finalizeExtend қайтарылған/қолданылған пакетті тірілтпейді; applyEvent автоқайтарады; installment және test meta", async () => {
    const b = await pj(app, "/v1/purchases", { offerSlug: "doner", idempotencyKey: key() }, U1);
    const pid = b.body.pack.id as string;
    const [u1] = await q("select id from app.users where telegram_id = $1", [U1]);

    // installment қосулы болса да extend-те 409 installment_unavailable
    const inst = await pj(app, `/v1/packs/${pid}/extend`, { days: 14, idempotencyKey: key(), card: { hosted: true, provider: "halyk", installment: true } }, U1);
    expect([inst.status, inst.body.error]).toEqual([409, "installment_unavailable"]);

    // сынақ ақылы ұзарту meta.kind='extend' жазады
    const tp = await pj(app, `/v1/packs/${pid}/extend`, { days: 14, idempotencyKey: key() }, U1);
    expect(tp.status).toBe(200);
    const [tpRow] = await q("select meta from app.payments where pack_id = $1 and method = 'test' and amount = 1000 order by created_at desc limit 1", [pid]);
    expect(tpRow.meta).toMatchObject({ kind: "extend", days: 14, price: 1000 });

    // finalizeExtend refunded пакетті тірілтпейді, applyEvent бір рет автоқайтарады
    await q("update app.packs set status = 'refunded', units_left = 0 where id = $1", [pid]);
    const [payRow] = await q(
      "insert into app.payments (user_id, pack_id, provider, method, amount, status, external_id, idempotency_key, meta) values ($1, $2, 'halyk', 'card', 1000, 'pending', 'ext_ref_1', $3, $4::jsonb) returning *",
      [u1.id, pid, key(), JSON.stringify({ kind: "extend", days: 14, price: 1000 })],
    );
    expect(await finalizeExtend(dbh.db, cfg, payRow.id)).toEqual({ error: "pack_refunded" });

    let refundCalls = 0;
    const fakeProv = {
      name: "halyk",
      refund: async () => { refundCalls++; return { ok: true }; },
    } as unknown as PaymentProvider;
    const [payObj] = await dbh.db.execute(sql`select * from app.payments where id = ${payRow.id}`).then((r) => r.rows);
    const evRes = await applyEvent(dbh.db, cfg, fakeProv, payObj as never, { externalId: "ext_ref_1", status: "paid", amount: 1000 });
    expect(evRes.ok).toBe(false);
    expect(refundCalls).toBe(1);
    const [after] = await q("select status, refund_status, refunded, meta from app.payments where id = $1", [payRow.id]);
    expect(after).toMatchObject({ status: "failed", refund_status: "done", refunded: 1000 });
    expect(after.meta.extendAutoRefunded).toBe(true);
    const [pkAfter] = await q("select status from app.packs where id = $1", [pid]);
    expect(pkAfter.status).toBe("refunded");
  });

  it("#36: /payments/config installment, HALYK_INSTALLMENT=off қорғанысы және PUT offer installment сақталуы", async () => {
    const cOn = await gj(app, "/v1/payments/config", U1);
    expect(cOn.body.hosted.find((x: { id: string }) => x.id === "halyk")?.installment).toBe(true);
    const cOff = await gj(appNoInst, "/v1/payments/config", U1);
    expect(cOff.body.hosted.find((x: { id: string }) => x.id === "halyk")?.installment).toBe(false);

    await q(`update app.offers set rules = coalesce(rules, '{}'::jsonb) || '{"installment": [3, 6]}'::jsonb where id = $1`, [offerId]);
    const blocked = await pj(appNoInst, "/v1/purchases", { offerSlug: "doner", method: "card", card: { hosted: true, provider: "halyk", installment: true }, idempotencyKey: key() }, U1);
    expect([blocked.status, blocked.body.error]).toEqual([409, "installment_unavailable"]);

    // PUT rules.installment жіберілмесе [3, 6] сақталады
    const [o] = await q("select title, title_ru, regular_unit_price, valid_days from app.offers where id = $1", [offerId]);
    const put = await app.request(`/v1/venue/${venueId}/offers/${offerId}`, {
      method: "PUT", headers: h(OWNER),
      body: JSON.stringify({ title: o.title.split(" · ")[0], titleRu: o.title_ru ?? "Донер", sizes: [{ units: 4, price: 6000 }], regularUnitPrice: o.regular_unit_price, validDays: o.valid_days, rules: { preorder: true, branches: null }, photos: [] }),
    });
    expect(put.status).toBe(200);
    const [rAfter] = await q("select rules->'installment' as inst from app.offers where id = $1", [offerId]);
    expect(rAfter.inst).toEqual([3, 6]);
    await q(`update app.offers set rules = coalesce(rules, '{}'::jsonb) - 'installment' where id = $1`, [offerId]);
  });

  it("#37: returnPendingGifts, openedAt, gift+fromPackId, self-gift, көп пакетті бонус қайтару, purchases #37 A, inboxVisible", async () => {
    // 1. gift + fromPackId → 400
    const selfP = await pj(app, "/v1/purchases", { offerSlug: "doner", idempotencyKey: key() }, U2);
    const badGift = await pj(app, "/v1/purchases", { offerSlug: "doner", fromPackId: selfP.body.pack.id, gift: { anonymous: false }, idempotencyKey: key() }, U2);
    expect([badGift.status, badGift.body.error]).toEqual([400, "bad_request"]);

    // 2. user_identities телефоны бойынша өзіне сыйлау → 409 gift_to_self
    const [u2] = await q("select id from app.users where telegram_id = $1", [U2]);
    await q("insert into app.user_identities (user_id, provider, subject) values ($1, 'phone', '+77019998877')", [u2.id]);
    const selfGift = await pj(app, "/v1/purchases", { offerSlug: "doner", gift: { anonymous: false, toPhone: "+77019998877" }, idempotencyKey: key() }, U2);
    expect([selfGift.status, selfGift.body.error]).toEqual([409, "gift_to_self"]);

    // 3. toPhone сыйлығы: бөгде адам ашса forMe=false, openedAt жазылмайды; returnPendingGifts мерзімі өткенін қайтарады (source='purchase')
    const gRes = await pj(app, "/v1/purchases", { offerSlug: "doner", gift: { anonymous: false, toPhone: "+77012223344" }, idempotencyKey: key() }, U2);
    const gCode = gRes.body.gift.code as string;
    const gPack = gRes.body.pack.id as string;
    const stranger = await gj(app, `/v1/gifts/${gCode}`, U3);
    expect(stranger.body.gift.forMe).toBe(false);
    expect(stranger.body.gift.openedAt).toBeNull();
    const [gDb] = await q("select opened_at from app.gifts where code = $1", [gCode]);
    expect(gDb.opened_at).toBeNull();

    // мерзімі өтпеген кезде gifts=true → қайтармайды; өткен кезде → қайтарады және source='purchase'
    expect(await returnPendingGifts(dbh.db)).toBe(0);
    await q("update app.gifts set expires_at = now() - interval '1 minute' where code = $1", [gCode]);
    expect(await returnPendingGifts(dbh.db)).toBe(1);
    const [gPackAfter] = await q("select status, source from app.packs where id = $1", [gPack]);
    expect(gPackAfter).toEqual({ status: "active", source: "purchase" });

    // 4. cancel да source='purchase' қояды
    const gCan = await pj(app, "/v1/purchases", { offerSlug: "doner", gift: { anonymous: false }, idempotencyKey: key() }, U2);
    await pj(app, `/v1/gifts/${gCan.body.gift.code}/cancel`, {}, U2);
    const [canAfter] = await q("select status, source from app.packs where id = $1", [gCan.body.pack.id]);
    expect(canAfter).toEqual({ status: "active", source: "purchase" });

    // 5. Көп пакетті (3 сыйлық) бонус қайтару: 2 бонус жолы, дөңгелектеу дәл, барлығы қайтарылғанда payments.status='refunded'
    const [u3] = await q("select id from app.users where telegram_id = $1", [U3]);
    await q("insert into app.bonuses (user_id, venue_id, amount, \"left\", kind, expires_at) values ($1, $2, 1000, 1000, 'manual', now() + interval '30 days'), ($1, $2, 1500, 1500, 'manual', now() + interval '60 days')", [u3.id, venueId]);
    const bulk = await pj(app, "/v1/purchases", { offerSlug: "doner", useBonus: true, gift: { anonymous: false, count: 3 }, idempotencyKey: key() }, U3);
    expect(bulk.status).toBe(200);
    const [bulkPay] = await q("select id, amount, meta from app.payments where id = $1", [bulk.body.paymentId]);
    const pIds = bulkPay.meta.packIds as string[];
    expect(pIds).toHaveLength(3);
    for (const pid of pIds) await refundPack(dbh.db, cfg, u3.id, pid);
    const [payDone] = await q("select status, refunded, meta from app.payments where id = $1", [bulkPay.id]);
    expect(payDone.status).toBe("refunded");
    expect(Number(payDone.refunded)).toBe(Number(bulkPay.amount));
    expect(Number(payDone.meta.bonusRefunded)).toBe(2500);
    const [bonSum] = await q("select sum(\"left\")::int as s from app.bonuses where user_id = $1", [u3.id]);
    expect(bonSum.s).toBe(2500);

    // 6. #37 A: bonus=false кезде GET /me/purchases → bonus: 0, total толық сақталады
    await setFeature(dbh.db, "bonus", false);
    const histOff = await gj(app, "/v1/me/purchases", U3);
    const rowOff = (histOff.body.items as { id: string; bonus: number; total: number; amount: number }[]).find((x) => x.id === bulkPay.id)!;
    expect(rowOff.bonus).toBe(0);
    expect(rowOff.total).toBe(rowOff.amount + 2500);
    await setFeature(dbh.db, "bonus", true);

    // 7. inboxVisible returned-gift жолын жасырады
    await q("delete from app.user_inbox where user_id = $1", [u3.id]);
    await q("insert into app.user_inbox (user_id, text_kk, text_ru) values ($1, '↩️ «Донер» сыйлығы 7 күнде қабылданбады — пакет өзіңізге қайтты.', 'ру'), ($1, '✅ Қолданылды', 'ру')", [u3.id]);
    const vis = await dbh.db.execute(sql`select text_kk from app.user_inbox where user_id = ${u3.id} ${inboxVisible({ gifts: false, bonus: true, extendFree: true, extendPaid: true, installment: true })}`);
    expect((vis.rows as { text_kk: string }[]).map((r) => r.text_kk)).toEqual(["✅ Қолданылды"]);
  });
});
