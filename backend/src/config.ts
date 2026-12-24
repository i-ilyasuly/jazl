// Орта айнымалылары. Құпиялар (BOT_TOKEN, DATABASE_URL) Cloud Run-да Secret Manager арқылы беріледі — кодқа/репоға жазылмайды.
import { z } from "zod";

const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(8080),
  DATABASE_URL: z.string().min(1),
  /** Telegram бот токені */
  BOT_TOKEN: z.string().min(1),
  /** Қолтаңба кілті (src/secret.ts): Secret Manager medeo-app-secret, ұзындығы ≥ 32. Бот токенінен бөлек. */
  APP_SECRET: z.string().min(32).optional(),
  /** Өтпелі кезең: осы уақытқа дейін (ISO, мысалы 2026-11-23T00:00:00Z) ескі бот-токен қолтаңбалары да қабылданады */
  LEGACY_SIG_UNTIL: z.string().optional(),
  /** APP_SECRET ауыстырылғанда — ескісі (Secret Manager). Тек сақталған iiko кілттерін ашу үшін: олар ашылғанда жаңа кілтпен қайта шифрланады. */
  APP_SECRET_PREV: z.string().min(32).optional(),
  /** Medeo ботының (@Mmedeo_bot) токені; жоқ болса — BOT_TOKEN. Айнымалының аты тарихи: мини апп 2026-12-24 жойылды, серверде сол атпен сақтаулы тұр. */
  MINIAPP_BOT_TOKEN: z.string().optional(),
  /** API-ді браузерден шақыратын сайттар (CORS), үтірмен: панель, Басқару, сайт */
  ALLOWED_ORIGINS: z.string().default(""),
  /** Тек автосынақтардың кіруі (app.ts, NODE_ENV=test): қолтаңба қанша секунд жарамды */
  INIT_DATA_TTL: z.coerce.number().default(6 * 3600),
  /** Төлем режимі: test — ақша жүрмейді (Kaspi келісімі біткенше) */
  /** test — сынақ: Kaspi/сынақ әдісі ақшасыз «төленді», сынақ QR, сынақ құралдары (тек басқару иелеріне); live — нақты: тек банк арқылы (не толық бонуспен) */
  PAYMENTS_MODE: z.enum(["test", "live"]).default("test"),
  /** Карта төлемінің провайдері (src/payments): test — сынақ (ақша жүрмейді). Кейін: halyk | freedom | tiptop (шарт пен кілттер келгенде). */
  PAYMENTS_PROVIDER: z.enum(["test"]).default("test"),
  /** Halyk ePay (src/payments/halyk.ts): кілттер берілсе — «Банк картасы · Halyk» төлем тәсілі қосылады (банктің қорғалған беті).
   *  HALYK_ENV=test — банктің ашық сынақ ортасы (тек сынақ карталары, ақша жүрмейді). Кілттер — Secret Manager/орта айнымалысы, репоға емес. */
  HALYK_ENV: z.enum(["test", "prod"]).default("test"),
  HALYK_CLIENT_ID: z.string().optional(),
  HALYK_CLIENT_SECRET: z.string().optional(),
  HALYK_TERMINAL_ID: z.string().optional(),
  /** «Halyk арқылы төлеу» (QR by API → Homebank): терминалда pay_qr_local қосылған соң ғана on (әйтпесе банк 219 қатесін береді) */
  HALYK_QR: z.enum(["on", "off"]).default("off"),
  /** Бөліп төлеу (Halyk ePay төлем беті: installmentConditions): Halyk терминалда рассрочканы қосқан соң ғана on.
   *  Өшірулі болса мекеменің баптауы сақталады, бірақ банкке жіберілмейді.
   *  Клиентке көрсету — бөлек қосқыш: settings.features.installment (Басқару → Баптаулар). Екеуі де қосулы болғанда ғана толық жұмыс істейді. */
  HALYK_INSTALLMENT: z.enum(["on", "off"]).default("off"),
  /** Kaspi Pay — xPayment арқылы (src/payments/xpayment.ts, xpayment.kz). Кілт берілсе — Kaspi тәсілі нақты Kaspi арқылы өтеді.
   *  XPAY_API_KEY: xapi_test_… (сынақ, ақша жүрмейді; PAYMENTS_MODE=test) не xapi_… (нақты; PAYMENTS_MODE=live) — режим мен кілт сәйкес болмаса өшірулі.
   *  XPAY_DEVICE: Kaspi кассасының «Имя для API» (нақты кілтпен). XPAY_WEBHOOK_SECRET: вебхук құпиясы (үтірмен бірнешеу — ауыстыру кезінде).
   *  Бәрі — Secret Manager/орта айнымалысы, репоға емес. */
  XPAY_API_KEY: z.string().min(20).optional(),
  XPAY_DEVICE: z.string().regex(/^[A-Za-z0-9]{1,32}$/).default("test"),
  XPAY_WEBHOOK_SECRET: z.string().optional(),
  /** iiko (src/iiko): Medeo-ның iiko Developer Portal қосымшасы (public-api.iikoweb.ru/portal). Екеуі берілсе — мекеме панелінде «iiko» бөлімі ашылады.
   *  Мекеменің өз кілті (iikoWeb → API Keys) базада шифрланып сақталады. Бәрі Secret Manager арқылы, репоға емес. */
  IIKO_APP_ID: z.string().min(4).optional(),
  IIKO_CLIENT_SECRET: z.string().min(8).optional(),
  IIKO_BASE: z.string().url().default("https://api-ru.iiko.services"),
  /** iiko тапсырысында телефон міндетті («+» және кемінде 8 сан). Клиенттің нөмірін мекемеге бермейміз — Medeo-ның байланыс нөмірі */
  IIKO_ORDER_PHONE: z.string().regex(/^\+\d{8,15}$/).default("+77000000000"),
  /** Gemini Decision 1 (ai.ts): ұсыныс санатын ұсыну. Secret Manager: medeo-gemini-api-key. Жоқ болса — мүмкіндік өшірулі */
  GEMINI_API_KEY: z.string().min(20).optional(),
  /** Medeo комиссиясы, % (ішкі есеп: мекемеге төленетін соманы есептеу) */
  MEDEO_FEE_PCT: z.coerce.number().default(10),
  /** API-дің ашық мекенжайы (жүктеу сілтемелері үшін); жоқ болса — сұраудың host-ы */
  PUBLIC_URL: z.string().url().optional(),
  /** Мекеме жапсырмасы QR-ының негізі (Патша, 2026-11-22): домен сатып алынғанда осы өзгереді; ескі жапсырмалар (Cloud Run мекенжайы) жұмыс істей береді */
  STICKER_BASE_URL: z.string().url().optional(),
  /** Medeo ботының аты (@-сыз). Айнымалының аты тарихи */
  MINIAPP_BOT_USERNAME: z.string().default("Mmedeo_bot"),
  /** Пакет картасы (Bot API 10.4 HTML widget) клиенттің жеке чатында: 1 — қосулы, 0 — өшірулі */
  PACK_CARDS: z.enum(["0", "1"]).default("1"),
  /** Қолдаудың жеке чаты (Telegram username, @-сыз). Жоқ болса — клиент ботқа жазады, бот басқару иесіне жеткізеді (bot/support.ts) */
  SUPPORT_USERNAME: z.string().regex(/^[A-Za-z0-9_]{4,32}$/).optional(),
  DB_SSL: z.enum(["require", "disable"]).default("require"),
  /** Суреттер бакеті (Google Cloud Storage, жария оқу). Жоқ болса — MEDIA_DIR (жергілікті) не сурет жүктеу өшірулі */
  MEDIA_BUCKET: z.string().optional(),
  MEDIA_DIR: z.string().optional(),
  /** 1 — техникалық жұмыстар: API 503 «maintenance» қайтарады */
  /** Жоспарлы жұмыс кілті (Cloud Scheduler → POST /cron/tick, X-Cron-Key). Жоқ болса /cron өшірулі. Secret Manager: medeo-cron-key */
  CRON_KEY: z.string().min(16).optional(),
  /** Medeo Басқару: рұқсат етілген Telegram ID-лер, үтірмен (мысалы 123456789,987654321). Бос болса — Басқару ешкімге ашылмайды. */
  ADMIN_IDS: z.string().default(""),
  /** Басқару сайты (admin/): бот хабарламасындағы батырмалар осында апарады. Бұрынғы ADMIN_WEB_URL (мини апп мекенжайы) енді оқылмайды */
  ADMIN_URL: z.string().url().default("https://medeo-admin-rho.vercel.app"),
  /** Мекеме панелі (panel/): қызметкер хабарларының батырмалары, шақыру сілтемесі, өтінім */
  PANEL_URL: z.string().url().default("https://medeo-panel.vercel.app"),
  /** Сайт (site/): «Қосымшада ашу» бетіндегі «Medeo туралы» */
  SITE_URL: z.string().url().default("https://medeo-site.vercel.app"),
  MAINTENANCE: z.enum(["0", "1"]).default("0").transform((v) => v === "1"),
  /** Фискалдық чек (онлайн-касса) провайдері. off — чек шығарылмайды (әдепкі). rekassa — re:Kassa Partner API (src/fiscal). */
  FISCAL: z.enum(["off", "rekassa"]).default("off"),
  /** re:Kassa: сынақ контуры https://app-test.rekassa.kz/partner, жұмыс контуры https://api.rekassa.kz */
  REKASSA_URL: z.string().url().default("https://app-test.rekassa.kz/partner"),
  /** re:Kassa API Key (Secret Manager: medeo-rekassa-test-key / боевой кілт) */
  REKASSA_API_KEY: z.string().min(8).optional(),
  /** Кассаның зауыттық нөмірі (ЗНМ/ЗНК) — құпия емес */
  REKASSA_NUMBER: z.string().min(3).optional(),
  /** Кассаның интеграция паролі (Secret Manager: medeo-rekassa-test-password) */
  REKASSA_PASSWORD: z.string().min(3).optional(),
  // ── Нативті қосымша (iOS/Android, Expo) кіруі (0044, src/auth/native.ts). ──
  /** Access токенінің мерзімі (секунд). Қысқа: ұрланса да тез жарамсыз болады. */
  AUTH_ACCESS_TTL: z.coerce.number().int().min(60).max(86400).default(3600),
  /** Refresh токенінің мерзімі (күн): әр жаңартуда ұзарады, 60 күн қолданбаса — қайта кіру */
  AUTH_REFRESH_DAYS: z.coerce.number().int().min(1).max(365).default(60),
  /** Apple арқылы кіру: рұқсат етілген aud мәндері (iOS bundle ID, Service ID), үтірмен. Бос болса — Apple кіруі өшірулі. */
  APPLE_CLIENT_IDS: z.string().default(""),
  /** Google арқылы кіру: OAuth клиент ID-лері, үтірмен; БІРІНШІСІ — Web клиенті (оны қосымша /v1/app/config-тен алады). Бос болса — Google кіруі өшірулі. */
  GOOGLE_CLIENT_IDS: z.string().default(""),
  /** Telegram-ның ресми кіруі («Log In With Telegram», OpenID Connect): BotFather → бот → Login Widget. CLIENT_ID — сондағы Client ID,
   *  REDIRECT — BotFather берген App Link (https://app…-login.tg.dev/tglogin). Екеуі де құпия емес; Client Secret керек емес (PKCE).
   *  Біреуі жоқ болса — қосымша бот арқылы растауды қолдана береді. */
  TELEGRAM_LOGIN_CLIENT_ID: z.string().regex(/^\d{3,20}$/).optional(),
  TELEGRAM_LOGIN_REDIRECT: z.string().regex(/^https:\/\/app[\w-]+-login\.tg\.dev\/tglogin$/).optional(),
  /** Растау коды провайдері (src/auth/sms.ts): off — телефонмен кіру өшірулі; test — SMS жіберілмейді (код тек тест/әзірлеу ортасында
   *  жауапта қайтады); mobizon | smsc — нақты SMS (Қазақстан); telegram — SMS-сіз, тек мессенджерлер (Telegram, WhatsApp).
   *  TG_GATEWAY_TOKEN / WA_TOKEN берілсе, код алдымен мессенджерге кетеді (OTP_CHANNELS реті), жетпесе — SMS. */
  SMS_PROVIDER: z.enum(["off", "test", "mobizon", "smsc", "telegram"]).default("off"),
  /** Mobizon API кілті (Secret Manager) — кабинеттегі «API» баптауында */
  MOBIZON_API_KEY: z.string().min(10).optional(),
  /** SMSC.kz логин мен құпиясөз (Secret Manager) */
  SMSC_LOGIN: z.string().min(1).optional(),
  SMSC_PASSWORD: z.string().min(1).optional(),
  /** Тіркелген жіберуші аты (альфа-атау), мысалы «Medeo». Бос — провайдердің ортақ атауы. */
  SMS_SENDER: z.string().regex(/^[A-Za-z0-9 ._-]{2,11}$/).optional(),
  /** Telegram Gateway токені (gateway.telegram.org, Secret Manager): растау кодын Telegram арқылы жіберу */
  TG_GATEWAY_TOKEN: z.string().min(20).optional(),
  /** WhatsApp Cloud API (Meta): жүйелік пайдаланушы токені (Secret Manager), WhatsApp Business нөмірінің ID-сі,
   *  бекітілген «authentication» үлгісінің аты мен тілі (kk / ru), Graph API нұсқасы */
  WA_TOKEN: z.string().min(20).optional(),
  WA_PHONE_NUMBER_ID: z.string().regex(/^\d{6,20}$/).optional(),
  WA_TEMPLATE: z.string().regex(/^[a-z0-9_]{1,512}$/).default("medeo_code"),
  WA_TEMPLATE_LANG: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/).default("kk"),
  WA_GRAPH_VERSION: z.string().regex(/^v\d{2,3}\.\d$/).default("v23.0"),
  /** Растау коды арналарының реті (бар кілттерімен ғана): telegram, whatsapp, sms */
  OTP_CHANNELS: z.string().default("telegram,whatsapp,sms"),
  /** App Store / Google Play тексерушілеріне арналған демо-кіру: тек осы нөмір мен осы код (SMS-сіз). Екеуі де Secret Manager-де. */
  AUTH_REVIEW_PHONE: z.string().regex(/^\+77\d{9}$/).optional(),
  AUTH_REVIEW_CODE: z.string().regex(/^\d{6}$/).optional(),
  /** Expo push (src/push.ts): «Enhanced push security» қосылса — Expo access token (Secret Manager). Жоқ болса да жұмыс істейді. */
  EXPO_ACCESS_TOKEN: z.string().min(20).optional(),
  // ── Нативті қосымша сілтемелері мен нұсқасы (N3, src/applinks.ts) ──
  /** Қосымшаның URL схемасы: төлемнен кейін medeo://pay/<id> */
  APP_SCHEME: z.string().regex(/^[a-z][a-z0-9+.-]{1,30}$/).default("medeo"),
  /** Ең төменгі рұқсат етілген нұсқа (мысалы 1.2.0): одан ескісі 426 «update_required» алады. Бос — тексеру жоқ. */
  APP_MIN_VERSION_IOS: z.string().regex(/^\d+(\.\d+){0,3}$/).optional(),
  APP_MIN_VERSION_ANDROID: z.string().regex(/^\d+(\.\d+){0,3}$/).optional(),
  APP_STORE_URL: z.string().url().optional(),
  PLAY_STORE_URL: z.string().url().optional(),
  /** Universal Links (iOS): Apple Team ID (10 таңба) және bundle ID */
  APPLE_TEAM_ID: z.string().regex(/^[A-Z0-9]{10}$/).optional(),
  APPLE_BUNDLE_ID: z.string().regex(/^[A-Za-z0-9.-]{3,155}$/).optional(),
  /** App Links (Android): пакет атауы және қолтаңба сертификатының SHA-256 (үтірмен бірнешеу) */
  ANDROID_PACKAGE: z.string().regex(/^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/).optional(),
  ANDROID_CERT_SHA256: z.string().optional(),
});

export type Config = z.infer<typeof Env>;
// Medeo. атауына ауысу: ескі JAZL_FEE_PCT айнымалысы да оқылады (Cloud Run-да бұрын қойылған болса)
export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => Env.parse({ ...env, MEDEO_FEE_PCT: env.MEDEO_FEE_PCT ?? env.JAZL_FEE_PCT });

/** Сынақ құралдары (өзіңді мекеме иесі ету, өтінімді өзің мақұлдау): тек сынақ режимінде және тек басқару иелеріне (ADMIN_IDS).
 *  Автосынақтарда (NODE_ENV=test) — барлығына. Қауіпсіздік тексерісі, 2026-11-19: бұрын кез келген Telegram пайдаланушысына ашық болатын. */
export const devToolsFor = (cfg: Config, telegramId: number | string | null) =>
  cfg.PAYMENTS_MODE === "test" && (cfg.NODE_ENV === "test" || cfg.ADMIN_IDS.split(",").map((x) => x.trim()).filter(Boolean).includes(String(telegramId ?? "")));
