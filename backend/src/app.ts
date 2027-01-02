// HTTP API (Hono). Маршруттар: /health — тексеру; /v1/* — тек дұрыс Telegram initData-мен.
import { packCards, setPackCards } from "./bot/packCard.js";
import { tgApi, type TgCall } from "./bot/api.js";
import { botRoutes } from "./bot/handler.js";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { compress } from "hono/compress";
import { etag } from "hono/etag";
import { sql } from "drizzle-orm";
import type { Config } from "./core/config.js";
import type { Db } from "./db/client.js";
import { admins, users, venues } from "./db/schema.js";
import { isUuid } from "./core/validate.js";
import { guidePdf, tentPdf } from "./receipt/guide.js";
import { validateInitData } from "./auth/telegram.js";
import { z } from "zod";
import { catalogRoutes } from "./routes/catalog.js";
import { siteRoutes } from "./routes/site.js";
import { eventRoutes } from "./routes/events.js";
import { fiscalTick } from "./fiscal/index.js";
import { moderatePending } from "./services/reviewAi.js";
import { aiEnabled } from "./services/ai.js";
import { setupOnce } from "./bot/setup.js";
import { apiBase, appUrl } from "./core/links.js";
import { stickerRoutes } from "./routes/sticker.js";
import { purchaseRoutes, receiptFileRoutes } from "./routes/purchases.js";
import { devQrRoutes, usageRoutes } from "./routes/usage.js";
import { packActionRoutes, returnPendingGifts } from "./routes/pack-actions/index.js";
import { venueRoutes } from "./routes/venue/index.js";
import { applyRoutes } from "./routes/apply.js";
import { complaintRoutes } from "./routes/complaints.js";
import { expireStalePayments, paymentRoutes, paymentWebhookRoutes } from "./routes/payments.js";
import { iikoRoutes, iikoWebhookRoutes } from "./iiko/routes.js";
import { iikoTick } from "./iiko/index.js";
import { closeStaleOrders } from "./services/orders.js";
import { adminFileRoutes, adminRoutes, adminSigOk, adminWebRoutes } from "./routes/admin/index.js";
import { safeEqual } from "./core/secret.js";
import { clientIp, rateLimit, type LimitRule } from "./core/rateLimit.js";
import { pinGuard, pinRoutes } from "./routes/pin.js";
import { featureOn, getSettings, refreshFees, setSetting } from "./core/settings.js";
import { keepHiddenBonus } from "./services/bonus.js";
import { refreshVenueScores } from "./services/venueScore.js";
import { autoRenewTick } from "./services/autoRenew.js";
import { snapshot } from "./services/metrics.js";
import { localMediaRoutes } from "./services/media.js";
import { makeNotifier, noopSender, telegramSender, type Sender } from "./notify/index.js";
import { expoPost, expoReceipts, makePush, type Push } from "./notify/push.js";
import { appLinkRoutes, versionGate } from "./core/applinks.js";
import { authRoutes, type AuthDeps } from "./routes/auth.js";
import { meExtraRoutes } from "./routes/me.js";
import { shareRoutes } from "./routes/share.js";
import { searchRoutes } from "./routes/search.js";
import { authenticate, publicUser } from "./auth/native.js";
import { SOURCE_HEADER } from "./core/source.js";

type User = typeof users.$inferSelect;
/** sessionId — тек нативті қосымша сессиясымен (Bearer) кіргенде */
export type Env = { Variables: { user: User; auth: { authDate: number }; sessionId?: string } };

export function createApp(cfg: Config, db: Db, opts: { send?: Sender; botCall?: TgCall; auth?: AuthDeps; push?: Push } = {}) {
  const app = new Hono<Env>();
  // Пакет картасы (Bot API 10.4 виджеті): тестте — тек тест өз жасанды Bot API-ін берсе
  const cards = opts.botCall ? packCards(cfg, db, opts.botCall) : cfg.NODE_ENV === "test" ? null : packCards(cfg, db, tgApi(cfg));
  setPackCards(cards);
  // Бот хабарламалары: тестте — ештеңе жібермейді (не тест өз жинағышын береді)
  const notify = makeNotifier(db, opts.send ?? (cfg.NODE_ENV === "test" ? noopSender : telegramSender(cfg)), { adminIds: cfg.ADMIN_IDS, adminUrl: cfg.ADMIN_URL, panelUrl: cfg.PANEL_URL, feePct: cfg.MEDEO_FEE_PCT,
    // Push: тестте — тек тест өз жинағышын берсе
    push: opts.push ?? (cfg.NODE_ENV === "test" ? undefined : makePush(db, expoPost(cfg), expoReceipts(cfg))) });
  const origins = cfg.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
  app.use("*", cors({ origin: (o) => (origins.includes(o) ? o : null), allowHeaders: ["Authorization", "Content-Type", "X-App-Version", "X-App-Platform", "X-File-Name", "X-Admin-Token", "X-Pin-Token", SOURCE_HEADER], allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE"], maxAge: 600 }));

  // Жылдамдық (H11, 2026-12-04): JSON жауаптар gzip-пен сығылады (каталог 26 КБ → ~5 КБ; ұялы желіде сезіледі),
  // каталогқа ETag — өзгермесе 304, дене қайта жүктелмейді. Cloud Run өзі сықпайды.
  app.use("/v1/*", compress({ threshold: 1024 }));
  app.use("/v1/catalog", etag());
  app.use("/v1/catalog/*", etag());

  // Сұраныс шегі (аудит, 2026-11-21): автосынақтарда өшірулі (RATE_LIMIT=1 болса қосулы)
  const rl = cfg.NODE_ENV !== "test" || process.env.RATE_LIMIT === "1";
  const lim = (rules: LimitRule[]) => rateLimit(rules, rl);
  // IP шектері жоғары: ұялы байланыста көп адам бір IP-мен шығады (CGNAT)
  // Бот арқылы кіруде сайт 3 секунд сайын сұрайды (5 минутқа дейін); PIN-ді 3 қате → 15 мин құлып қорғайды
  app.use("/admin-web/link", lim([{ name: "adminlink", max: 40, windowSec: 60, by: "ip" }]));
  app.use("/files/*", lim([{ name: "files", max: 60, windowSec: 60, by: "ip" }]));
  app.use("/v1/*", lim([{ name: "v1ip", max: 3000, windowSec: 60, by: "ip" }]));
  // Нативті қосымшаның кіруі (0044): refresh, logout пен telegram poll — CGNAT-қа төзімді жеке шектер
  const authLim = lim([{ name: "auth", max: 60, windowSec: 60, by: "ip" }]);
  const AUTH_OWN_LIMIT = new Set(["/v1/auth/telegram/link/poll", "/v1/auth/refresh", "/v1/auth/logout"]);
  app.use("/v1/auth/*", (c, next) => (AUTH_OWN_LIMIT.has(c.req.path) ? next() : authLim(c, next)));
  app.use("/v1/auth/refresh", lim([{ name: "refresh", max: 600, windowSec: 60, by: "ip" }]));
  app.use("/v1/auth/logout", lim([{ name: "logout", max: 120, windowSec: 60, by: "ip" }]));
  app.use("/v1/auth/telegram/link/poll", lim([{ name: "tgpoll", max: 600, windowSec: 60, by: "ip" }]));
  app.use("/v1/catalog/search", lim([{ name: "search", max: 120, windowSec: 60, by: "ip" }])); // ашық іздеу — теру кезінде жиі сұралады
  app.use("/v1/catalog/map", lim([{ name: "map", max: 120, windowSec: 60, by: "ip" }]));
  app.use("/v1/me/export", lim([{ name: "exportip", max: 30, windowSec: 600, by: "ip" }])); // дербес деректерді жүктеу — ауыр сұрау (жеке шек auth-тан кейін, AUD-016)
  app.use("/v1/auth/telegram/link", lim([{ name: "tglink", max: 60, windowSec: 600, by: "ip" }]));

  app.get("/health", async (c) => {
    await db.execute(sql`select 1`);
    return c.json({ ok: true });
  });

  // Ашық маршруттар (кірусіз): чек PDF (қолтаңбалы сілтеме), каталог
  app.route("/files", receiptFileRoutes(cfg, db));
  app.route("/files", adminFileRoutes(cfg, db));
  app.route("/admin-web", adminWebRoutes(cfg, db));
  app.route("/bot", botRoutes(cfg, db)); // Medeo боты: Telegram вебхугы (құпия тақырыпшамен)
  app.route("/payments/webhook", paymentWebhookRoutes(cfg, db, notify));
  app.route("/iiko", iikoWebhookRoutes(cfg, db, notify)); // iiko кассасының вебхугы (мекеменің токенімен) // төлем провайдерінің вебхугы (қолтаңбамен) // Басқаруға веб арқылы кіру (Telegram Login Widget + PIN)
  void refreshFees(db).catch(() => null); // мекеме комиссиялары (Medeo Басқару «Комиссия»)
  app.route("/media", localMediaRoutes(cfg)); // тек MEDIA_DIR болғанда (жергілікті)
  // «Кассаға нұсқау» PDF (ашық: ішінде тек мекеме атауы мен қосымша сілтемесі бар)
  app.get("/files/guide/:file", async (c) => {
    const id = c.req.param("file").replace(/\.pdf$/, "");
    if (!/^[0-9a-f-]{36}$/.test(id)) return c.notFound();
    const [v] = await db.select({ name: venues.name }).from(venues).where(sql`${venues.id} = ${id}`).limit(1);
    if (!v) return c.notFound();
    const pdf = await guidePdf(v.name, appUrl(cfg));
    return c.body(new Uint8Array(pdf), 200, { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="Medeo-kassa.pdf"` });
  });
  // Клиентке тақтайша (A5): мекеменің ең үлкен нақты жеңілдігі және мекеме бетіне QR (ашық — ішінде тек мекеме атауы)
  app.get("/files/tent/:file", async (c) => {
    const id = c.req.param("file").replace(/\.pdf$/, "");
    if (!/^[0-9a-f-]{36}$/.test(id)) return c.notFound();
    const [v] = await db.select({ name: venues.name, slug: venues.slug }).from(venues).where(sql`${venues.id} = ${id}`).limit(1);
    if (!v) return c.notFound();
    const [m] = (await db.execute(sql`select coalesce(max(floor(100 - 100.0 * x.price / (x.units * o.regular_unit_price))), 0)::int as pct
      from app.offers o cross join lateral jsonb_to_recordset(coalesce(o.sizes, jsonb_build_array(jsonb_build_object('units', o.units, 'price', o.price)))) as x(units int, price int)
      where o.venue_id = ${id} and o.status = 'active'`)).rows as { pct: number }[];
    const pdf = await tentPdf(v.name, m?.pct ?? 0, `${apiBase(cfg)}/v/${v.slug}`, await featureOn(db, "bonus"));
    return c.body(new Uint8Array(pdf), 200, { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="Medeo-taqtaisha.pdf"` });
  });
  // Жоспарлы жұмыс: Cloud Scheduler 15 минут сайын шақырады (өтінім нәтижелері, 22:00 қорытынды, мерзім ескертуі)
  app.post("/cron/tick", async (c) => {
    if (!cfg.CRON_KEY || !safeEqual(c.req.header("X-Cron-Key") ?? "", cfg.CRON_KEY)) return c.json({ ok: false, error: "not_found" }, 404);
    await returnPendingGifts(db, notify).catch((e) => { console.error("returnPendingGifts", e); return 0; }); // сыйлау өшірулі болса — қабылданбағаны жіберушіге
    await keepHiddenBonus(db).catch((e) => { console.error("keepHiddenBonus", e); return 0; }); // бонус өшірулі болса — жазылған бонус мерзімі бітіп кетпейді
    const expiredPay = await expireStalePayments(db, cfg, notify).catch((e) => { console.error("expireStalePayments", e); return null; }); // ескірген аяқталмаған төлемдер (#18, 47-құжат №11)
    const stale = await closeStaleOrders(db, cfg, notify).catch((e) => { console.error("closeStaleOrders", e); return null; }); // бір тәулік жабылмаған тапсырыс, жоспар
    // Бот баптауы (мәзір, командалар, сипаттама) өзгерсе — сервер жаңарған соң бір рет өзі орнатылады
    if (cfg.NODE_ENV === "production") await setupOnce(db, cfg).catch((e) => console.error("botSetup", (e as Error).message));
    const renewed = await autoRenewTick(db, cfg, notify).catch((e) => { console.error("autoRenew", e); return 0; }); // автожаңарту — creditBreakage-тен бұрын (#21)
    const sent = await notify.tick();
    await refreshVenueScores(db, cfg, notify).catch((e) => console.error("venueScore", e)); // сенімділік, комиссия деңгейі
    const cardsDone = await cards?.sweep().catch((e) => { console.error("packCards", e); return null; }); // пакет карталары: жаңалары және өзгерген күйлер
    await snapshot(db).catch((e) => console.error("metrics snapshot", e)); // күндік сурет (метрикалар)
    const fiscal = await fiscalTick(db, cfg).catch((e) => { console.error("fiscal", e); return null; }); // фискалдық чектер (re:Kassa)
    const iiko = await iikoTick(db, cfg, undefined, notify).catch((e) => { console.error("iiko", e); return null; }); // iiko кассасына тапсырыстар
    const reviewAi = await moderatePending(db, cfg).catch((e) => { console.error("review ai", e); return null; }); // пікірлердің Gemini тексерісі
    await setSetting(db, "lastTick", new Date().toISOString()).catch(() => null);
    return c.json({ ok: true, sent, stale, expiredPay, renewed, cards: cardsDone ?? null, fiscal, reviewAi, iiko });
  });
  // IP тақырыбын тексеру (аудит 2026-11-25): Cloud Run X-Forwarded-For-ды қалай құратынын көру үшін. Тек CRON_KEY-мен.
  app.get("/cron/ip", (c) => {
    if (!cfg.CRON_KEY || !safeEqual(c.req.header("X-Cron-Key") ?? "", cfg.CRON_KEY)) return c.json({ ok: false, error: "not_found" }, 404);
    return c.json({ ok: true, xff: c.req.header("x-forwarded-for") ?? null, realIp: c.req.header("x-real-ip") ?? null, chosen: clientIp(c), hops: Number(process.env.IP_HOPS) || 0 });
  });
  app.route("/dev", devQrRoutes(cfg, db)); // тек PAYMENTS_MODE=test
  app.route("/", appLinkRoutes(cfg, db)); // нативті қосымша: /r/pay/:id, /.well-known/*, GET /v1/app/config (ашық)
  app.route("/v1/catalog", catalogRoutes(db, { reviewAi: aiEnabled(cfg), installment: cfg.HALYK_INSTALLMENT === "on" }));
  app.route("/v1/catalog", searchRoutes(db)); // іздеу (қашықтық, сұрыптау) және карта аймағы (Figma 14, 21)
  // Сайттың өтінім формасы (кірусіз): IP бойынша 5 өтінім / 10 мин
  app.use("/v1/site/lead", lim([{ name: "sitelead", max: 5, windowSec: 600, by: "ip" }]));
  app.route("/v1/site", siteRoutes(db, notify));
  app.route("/", stickerRoutes(cfg, db)); // мекеме жапсырмасы: /b/<код> → «Қосымшада ашу»
  app.route("/", shareRoutes(cfg, db)); // бөлісу беттері /o, /v, /gift (Universal Links fallback + OG) және /account/delete (Google Play)

  // Техникалық жұмыстар (Figma 13 «Техникалық жұмыстар»): MAINTENANCE=1 болса, API 503 қайтарады — қосымша арнайы бетті көрсетеді
  app.use("/v1/*", async (c, next) => {
    // Medeo Басқару «Техникалық жұмыстар» (дерекқор баптауы) не MAINTENANCE=1. Басқарудың өзі жұмыс істей береді — әйтпесе өшіре алмайды.
    if (c.req.method !== "OPTIONS" && !c.req.path.startsWith("/v1/admin")) {
      const s = await getSettings(db).catch(() => null);
      if (cfg.MAINTENANCE || s?.maintenance) return c.json({ ok: false, error: "maintenance", text: s?.maintenanceText ?? null }, 503);
    }
    await next();
  });
  app.use("/v1/*", versionGate(cfg)); // нативті қосымшаның ескі нұсқасы — 426 (панель мен Басқару X-App-Platform жібермейді)
  app.use("/v1/*", async (c, next) => {
    if (c.req.method === "OPTIONS" || c.req.path.startsWith("/v1/app/") || c.req.path.startsWith("/v1/catalog") || c.req.path.startsWith("/v1/auth/")) return next();
    const h = c.req.header("Authorization") ?? "";
    // Нативті қосымша (iOS/Android): «Bearer m1.<сессия>.<мерзім>.<қолтаңба>» (src/auth/native.ts). Басқару (/v1/admin) — тек Telegram арқылы.
    if (h.startsWith("Bearer ")) {
      if (c.req.path.startsWith("/v1/admin")) return c.json({ ok: false, error: "unauthorized", reason: "admin_telegram_only" }, 401);
      const a = await authenticate(db, cfg, h.slice(7).trim());
      if (!a) return c.json({ ok: false, error: "unauthorized", reason: "session" }, 401);
      c.set("user", a.user); c.set("auth", { authDate: a.exp - cfg.AUTH_ACCESS_TTL }); c.set("sessionId", a.sid);
      return next();
    }
    // Басқарудың веб-сеансы: «adm <userId>.<exp>.<sig>» — тек /v1/admin/* үшін
    if (h.startsWith("adm ") && c.req.path.startsWith("/v1/admin")) {
      const [uid, e, sig] = h.slice(4).split(".");
      const exp = Number(e);
      if (!isUuid(uid) || !(exp > Date.now() / 1000)) return c.json({ ok: false, error: "admin_session" }, 401);
      const [admRow] = await db.select({ pinVersion: admins.pinVersion }).from(admins).where(sql`${admins.userId} = ${uid}`).limit(1);
      if (!adminSigOk(cfg, uid, exp, sig ?? "", admRow?.pinVersion ?? 1)) return c.json({ ok: false, error: "admin_session" }, 401);
      const [row] = await db.select().from(users).where(sql`${users.id} = ${uid}`).limit(1);
      if (!row) return c.json({ ok: false, error: "admin_session" }, 401);
      c.set("user", row); c.set("auth", { authDate: Math.floor(Date.now() / 1000) });
      return next();
    }
    // Telegram мини аппының «tma <initData>» кіруі жабылды (2026-12-24, мини апп жойылды). Жол тек автосынақтарға қалды: олар
    // пайдаланушыны бот токенімен қол қойып кіргізеді (tests/, signInitData). Жұмыс серверінде (NODE_ENV=production) ешқашан ашылмайды.
    if (cfg.NODE_ENV !== "test") return c.json({ ok: false, error: "unauthorized", reason: h.startsWith("tma ") ? "miniapp_closed" : "session" }, 401);
    const r = validateInitData(h.startsWith("tma ") ? h.slice(4) : "", cfg.BOT_TOKEN, cfg.INIT_DATA_TTL);
    if (!r.ok) return c.json({ ok: false, error: "unauthorized", reason: r.reason }, 401);
    const u = r.user;
    const [row] = await db.insert(users).values({
      telegramId: u.id, firstName: u.first_name, lastName: u.last_name, username: u.username, photoUrl: u.photo_url,
      lang: u.language_code === "ru" ? "ru" : "kk", source: "direct",
    }).onConflictDoUpdate({
      target: users.telegramId,
      set: { firstName: u.first_name, lastName: u.last_name ?? null, username: u.username ?? null, photoUrl: u.photo_url ?? null, lastSeenAt: sql`now()` },
    }).returning();
    c.set("user", row);
    c.set("auth", { authDate: r.authDate });
    await next();
  });

  // Кіргеннен кейін — пайдаланушы бойынша шектер (жалпы + сезімтал әрекеттер)
  app.use("/v1/*", lim([{ name: "v1", max: 240, windowSec: 60, by: "user" }]));
  app.use("/v1/qr/code", lim([{ name: "qrcode", max: 8, windowSec: 60, by: "user" }, { name: "qrcode", max: 120, windowSec: 60, by: "ip" }]));
  app.use("/v1/qr/resolve", lim([{ name: "qrres", max: 30, windowSec: 60, by: "user" }]));
  app.use("/v1/redeem", lim([{ name: "redeem", max: 20, windowSec: 60, by: "user" }]));
  app.use("/v1/purchases", lim([{ name: "buy", max: 15, windowSec: 60, by: "user" }]));
  app.use("/v1/venue/join", lim([{ name: "join", max: 6, windowSec: 60, by: "user" }]));
  app.use("/v1/gifts/*", lim([{ name: "gift", max: 20, windowSec: 60, by: "user" }]));
  // Нөмір бойынша алушыны іздеу аты мен тегінің әрпін ашады: минутына 5 (тәуліктік 30 шегі — базада, b4.ts) (шолу, 2026-11-30)
  app.use("/v1/gifts/lookup", lim([{ name: "giftlookup", max: 5, windowSec: 60, by: "user" }]));
  // H5 · BE4 (2026-12-06): сыйлықты қабылдау — алаяқтыққа тартымды; бір аккаунтқа тәулігіне 20 (қалыпты клиентке жетеді)
  app.use("/v1/gifts/:code/accept", lim([{ name: "giftaccept", max: 20, windowSec: 86400, by: "user" }]));
  // H5 · BE2: Telegram байлау күйін сұрау (1,5 с сайын) — бір аккаунтқа 5 минутта 300
  app.use("/v1/me/identities/telegram/poll", lim([{ name: "tgpoll", max: 300, windowSec: 300, by: "user" }]));
  app.use("/v1/me/pin/reset/telegram/poll", lim([{ name: "pinrpoll", max: 300, windowSec: 300, by: "user" }]));
  app.use("/v1/admin/pin", lim([{ name: "apin", max: 10, windowSec: 60, by: "user" }]));
  app.use("/v1/me/pin", lim([{ name: "upin", max: 10, windowSec: 60, by: "user" }]));
  const pinSubLim = lim([{ name: "upinv", max: 15, windowSec: 60, by: "user" }]);
  app.use("/v1/me/pin/*", async (c, next) => (c.req.path === "/v1/me/pin/reset/telegram/poll" ? next() : pinSubLim(c, next)));
  app.use("/v1/events", lim([{ name: "events", max: 30, windowSec: 60, by: "user" }]));
  app.use("/v1/venue/:venueId/offers/suggest-category", lim([{ name: "aicat", max: 20, windowSec: 60, by: "user" }])); // Gemini — ақылы, шектейміз
  app.use("/v1/venue/orders/verify", lim([{ name: "overify", max: 20, windowSec: 60, by: "user" }]));
  app.use("/v1/me/export", lim([{ name: "export", max: 3, windowSec: 600, by: "user" }])); // дербес деректерді жүктеу — пайдаланушы бойынша (AUD-016)

  // Бірлік жұмсау — PIN қойылған болса, серверде расталған PIN токенімен ғана (аудит 2026-11-21)
  const guard = pinGuard(cfg);
  app.use("/v1/redeem", guard);
  app.use("/v1/orders", guard);
  app.use("/v1/orders/:id/cancel", guard);
  app.use("/v1/packs/:id/refund", guard);
  app.route("/v1", pinRoutes(cfg, db));
  app.route("/v1", authRoutes(cfg, db, { ...opts.auth, notify })); // нативті қосымша: /v1/auth/* (ашық), /v1/me/identities|sessions|push-token
  app.route("/v1", meExtraRoutes(db)); // хабарламалар жәшігі, айлық үнем (Figma 19-B, 17-B)


  app.get("/v1/me", (c) => c.json({ ok: true, user: publicUser(c.get("user")) }));

  // notify — клиенттің бот хабарландыру баптаулары (Figma «Хабарландырулар»): мерзім ескертуі т.б.
  // firstName/lastName — нативті қосымша үшін (телефонмен кірген клиенттің аты Telegram-нан келмейді)
  // lang: «en» — ағылшын тілі (42-құжат, 2026-12-23); ескі қосымша kk/ru жіберуін жалғастырады
  const Patch = z.object({ lang: z.enum(["kk", "ru", "en"]).optional(), city: z.string().min(2).max(40).optional(),
    firstName: z.string().trim().min(1).max(60).optional(), lastName: z.string().trim().max(60).nullable().optional(),
    notify: z.object({ expiry: z.boolean(), rating: z.boolean(), offers: z.boolean(), promo: z.boolean() }).partial().strict().optional() }).strict();
  app.patch("/v1/me", async (c) => {
    const body = Patch.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ ok: false, error: "bad_request" }, 400);
    const { notify, ...rest } = body.data;
    const [row] = await db.update(users).set({ ...rest, ...(notify ? { notify: sql`coalesce(${users.notify}, '{}'::jsonb) || ${JSON.stringify(notify)}::jsonb` } : {}) }).where(sql`${users.id} = ${c.get("user").id}`).returning();
    return c.json({ ok: true, user: publicUser(row) });
  });

  app.route("/v1", eventRoutes(db)); // пилот воронкасы, қолданба қателері
  app.route("/v1", purchaseRoutes(cfg, db));
  app.route("/v1", paymentRoutes(cfg, db, notify));
  app.route("/v1", adminRoutes(cfg, db, notify));
  app.route("/v1", applyRoutes(cfg, db, notify));
  app.route("/v1", complaintRoutes(cfg, db, notify));
  app.route("/v1", venueRoutes(cfg, db, notify));
  app.route("/v1", usageRoutes(cfg, db, notify));
  app.route("/v1", iikoRoutes(cfg, db, { notify })); // мекеме панелі: iiko баптауы (тек иесі)
  app.route("/v1", packActionRoutes(cfg, db, notify));

  app.notFound((c) => c.json({ ok: false, error: "not_found" }, 404));
  app.onError((err, c) => { console.error(err); return c.json({ ok: false, error: "internal" }, 500); });
  return app;
}
