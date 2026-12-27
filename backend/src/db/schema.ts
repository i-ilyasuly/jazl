// Medeo дерекқор құрылымы. Барлық кесте «app» схемасында — ескі боттың кестелеріне (public схема) тимейді,
// бір дерекқорда қатар тұра алады. Ақша — теңгемен бүтін сан (тиынсыз). Уақыт — timestamptz (UTC).
// Логикасы мен ID ережесі: Drive «14 Бэкенд логикасы».
import { sql } from "drizzle-orm";
import { bigint, bigserial, boolean, customType, doublePrecision, index, integer, jsonb, pgSchema, primaryKey, real, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const app = pgSchema("app");

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const kind = app.enum("kind", ["food", "coffee", "hair"]);
export const venueStatus = app.enum("venue_status", ["draft", "review", "active", "paused", "closed"]);
export const offerStatus = app.enum("offer_status", ["draft", "review", "active", "paused", "ended"]);
export const packStatus = app.enum("pack_status", ["pending_payment", "active", "used", "expired", "refunding", "refunded", "gifted"]);
export const orderType = app.enum("order_type", ["now", "plan"]);
export const orderStatus = app.enum("order_status", ["sent", "accepted", "ready", "done", "missed", "cancelled", "failed"]);
export const paymentStatus = app.enum("payment_status", ["created", "pending", "paid", "failed", "refunded"]);
export const staffRole = app.enum("staff_role", ["owner", "manager", "cashier"]);

/** Клиент (Telegram пайдаланушысы). Дербес дерек — 2-кезеңде Қазақстандағы дерекқорға көшеді. */
export const users = app.table("users", {
  id: id(),
  /** Telegram ID. Нативті қосымшада (телефон/Apple/Google арқылы) кірген пайдаланушыда бос болуы мүмкін (0044) */
  telegramId: bigint("telegram_id", { mode: "number" }),
  firstName: text("first_name").notNull(),
  lastName: text("last_name"),
  username: text("username"),
  photoUrl: text("photo_url"),
  lang: text("lang").notNull().default("kk"),
  city: text("city").notNull().default("karaganda"),
  phone: text("phone"),
  pinHash: text("pin_hash"),
  /** PIN қате әрекеттері және бұғаттау (аудит 2026-11-21), биометрия кілтінің sha256 хэші */
  pinFailed: integer("pin_failed").notNull().default(0),
  pinLockedUntil: timestamp("pin_locked_until", { withTimezone: true }),
  bioHash: text("bio_hash"),
  /** Клиенттің бот хабарландыру баптаулары (Figma «Хабарландырулар»): { expiry, rating, offers, promo } */
  notify: jsonb("notify"),
  /** Қайдан келді (0030): бірінші ашқандағы start_param түрі (venue, offer, gift, b, ad, ref…; бос болса — direct) және коды, платформа */
  source: text("source"),
  sourceRef: text("source_ref"),
  firstPlatform: text("first_platform"),
  createdAt: created(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  /** Аккаунт жойылды (0045): жеке деректер өшірілген, жол тек төлем/чек жазбалары үшін қалады */
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
}, (t) => [uniqueIndex("users_telegram_id").on(t.telegramId), index("users_created").on(t.createdAt)]);

/** Кіру жолдары (0044): бір пайдаланушыға бірнеше — телефон, Apple, Google, Telegram. subject — провайдердегі тұрақты ID. */
export const userIdentities = app.table("user_identities", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").$type<"phone" | "apple" | "google" | "telegram">().notNull(),
  subject: text("subject").notNull(),
  email: text("email"),
  createdAt: created(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("user_identities_subject").on(t.provider, t.subject), uniqueIndex("user_identities_user_provider").on(t.userId, t.provider), index("user_identities_user").on(t.userId)]);

/** Нативті қосымша сессиялары (0044): refresh токенінің тек хэші сақталады, әр жаңартуда ауысады */
export const authSessions = app.table("auth_sessions", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  refreshHash: text("refresh_hash").notNull(),
  prevHash: text("prev_hash"),
  bioHash: text("bio_hash"),
  platform: text("platform"),
  device: text("device"),
  appVersion: text("app_version"),
  ip: text("ip"),
  createdAt: created(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
  rotatedAt: timestamp("rotated_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokeReason: text("revoke_reason"),
}, (t) => [index("auth_sessions_user").on(t.userId)]);

/** SMS-кодтар (0044): кодтың өзі емес, HMAC-ы сақталады */
export const otpCodes = app.table("otp_codes", {
  id: id(),
  phone: text("phone").notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  ip: text("ip"),
  createdAt: created(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
}, (t) => [index("otp_codes_phone").on(t.phone, t.createdAt)]);

/** Push-хабарлама токендері (0044): Expo / APNs / FCM */
export const pushTokens = app.table("push_tokens", {
  token: text("token").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  platform: text("platform").$type<"ios" | "android">().notNull(),
  kind: text("kind").$type<"expo" | "apns" | "fcm">().notNull().default("expo"),
  sessionId: uuid("session_id").references(() => authSessions.id, { onDelete: "set null" }),
  createdAt: created(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("push_tokens_user").on(t.userId)]);

export const venues = app.table("venues", {
  id: id(),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  kind: kind("kind").notNull(),
  city: text("city").notNull(),
  about: text("about"),
  /** Сипаттаманың ағылшыншасы (0057, міндетті емес): жоқ болса — about */
  aboutEn: text("about_en"),
  logoUrl: text("logo_url"),
  coverUrl: text("cover_url"),
  rating: doublePrecision("rating"),
  reviewsCount: integer("reviews_count").notNull().default(0),
  acceptsPreorder: boolean("accepts_preorder").notNull().default(true),
  /** Figma «Мекеме профилі»: фото галерея және санат белгілері (Тағам, Донер, Фастфуд) */
  gallery: text("gallery").array().notNull().default(sql`'{}'::text[]`),
  tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  status: venueStatus("status").notNull().default("draft"),
  /** Үлгі (ойдан алынған) мекеме (0068, Патша 2026-12-27): seed/demo.json. Нақты төлем қосылса (PAYMENTS_MODE=live) сатылмайды әрі көрінбейді — db/demo.ts */
  demo: boolean("demo").notNull().default(false),
  /** Medeo мекемені тоқтатса — себебі (Figma «Мекеме уақытша тоқтатылды») */
  statusNote: text("status_note"),
  /** Medeo комиссиясы, % (Figma «Комиссия»: 10 — негізгі, 8 — жоғары рейтинг). null — әдепкі (MEDEO_FEE_PCT) */
  feePct: smallint("fee_pct"),
  /** Комиссия деңгейі (Патша, 2026-11-18): рейтинг пен пікір санына қарай жоспарлы тапсырма есептейді (10 → 9 → 8). fee_pct (Басқару қолмен қойса) басым */
  autoFeePct: smallint("auto_fee_pct"),
  /** Сенімділік (соңғы 90 күн): орындалған тапсырма үлесі, %; reliabilityN — неше жағдайдан есептелді (20-дан аз болса белгі көрсетілмейді) */
  reliability: smallint("reliability"),
  reliabilityN: integer("reliability_n").notNull().default(0),
  /** Жапсырма QR-ымен (тұрақты, кассирсіз) бірлік жұмсауға рұқсат (0029, Патша 2026-11-22: пилот) */
  stickerEnabled: boolean("sticker_enabled").notNull().default(false),
  /** Айлық орташа табыс, ₸ (өтінімнен; Басқару түзете алады) — міндеттеме шегін есептеу үшін (0043) */
  monthlyRevenue: integer("monthly_revenue"),
  /** Басқару қолмен қойған шек, ₸: жұмсалмаған бірліктердің жалпы құны осыдан аспайды (бос — айлық табыстың settings.venueLiabilityPct %-ы) */
  liabilityCap: integer("liability_cap"),
  createdAt: created(),
}, (t) => [uniqueIndex("venues_slug").on(t.slug)]);

/** Ай сайынғы сұрау (0043): Medeo арқылы келген жаңа клиент кейін пакетсіз де қайта келе ме — n жоқ, s кейде, r жиі, u білмеймін */
export const venueFeedback = app.table("venue_feedback", {
  id: id(),
  venueId: uuid("venue_id").notNull().references(() => venues.id),
  userId: uuid("user_id").references(() => users.id),
  month: text("month").notNull(),
  answer: text("answer"),
  askedAt: timestamp("asked_at", { withTimezone: true }).notNull().defaultNow(),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
}, (t) => [uniqueIndex("venue_feedback_month").on(t.venueId, t.month)]);

export const branches = app.table("branches", {
  id: id(),
  venueId: uuid("venue_id").notNull().references(() => venues.id),
  address: text("address").notNull(),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  /** {"mon":["09:00","22:00"], ...}; бос — 24/7 */
  hours: jsonb("hours"),
  phone: text("phone"),
  allowsCourier: boolean("allows_courier").notNull().default(false),
  active: boolean("active").notNull().default(true),
  /** Figma «07 · Филиалдар»: 24/7, уақытша жабу (дейін, себебі), мереке/ерекше күндер [{ name, from, to, closed, open?, close? }] */
  is247: boolean("is_247").notNull().default(false),
  closedUntil: timestamp("closed_until", { withTimezone: true }),
  closedReason: text("closed_reason"),
  holidays: jsonb("holidays"),
  /** Мекеме жапсырмасының тұрақты қысқа коды (0029): QR = <API>/b/<код> → «Қосымшада ашу» беті (/app/b_<код>) */
  stickerCode: text("sticker_code").default(sql`upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6))`),
  /** Ақша алушы (0034): франшиза филиалы — өз заңды тұлғасы. Бос — мекеменің негізгі алушысы */
  payeeId: uuid("payee_id"),
  /** iiko (0055): осы филиалдың кассалар тобы — Medeo тапсырысы сол кассаға түседі */
  iikoTerminalGroupId: uuid("iiko_terminal_group_id"),
  /** Бір уақытқа неше клиент жазыла алады (0060). Бос — әдепкі: шаштаразда 1, қалғанында шектеусіз (orders.ts capacityOf) */
  slotCapacity: smallint("slot_capacity"),
  createdAt: created(),
}, (t) => [index("branches_venue").on(t.venueId), uniqueIndex("branches_sticker_code").on(t.stickerCode)]);

/** Мекеменің персоналы: иесі, менеджер, кассир — мекеме бөлімі осы арқылы ашылады. */
export const venueStaff = app.table("venue_staff", {
  venueId: uuid("venue_id").notNull().references(() => venues.id),
  userId: uuid("user_id").notNull().references(() => users.id),
  role: staffRole("role").notNull(),
  branchId: uuid("branch_id").references(() => branches.id),
  /** Қызметкердің баптаулары (Figma «Баптаулар»): хабарландырулар, кассир режиміне PIN */
  prefs: jsonb("prefs"),
  /** pending — шақыру кодымен кірді, иесі әлі растамады (Figma «Кассир: растау күтілуде»); active — жұмыс істейді */
  status: text("status").notNull().default("active"),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.venueId, t.userId] })]);

/** Кассир шақыру коды (Figma «Кассир шақыру»): 6 таңбалы, 24 сағат, бірнеше кассир қолдана алады; әр кірген — иесінің растауын күтеді. */
export const staffInvites = app.table("staff_invites", {
  code: text("code").primaryKey(),
  venueId: uuid("venue_id").notNull().references(() => venues.id),
  role: staffRole("role").notNull(),
  branchId: uuid("branch_id").references(() => branches.id),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  usedBy: uuid("used_by").references(() => users.id),
  usedAt: timestamp("used_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: created(),
}, (t) => [index("staff_invites_venue").on(t.venueId)]);

/** Ұсыныс (пакет үлгісі): мысалы «Тауық донері · 4 дана». */
export const offers = app.table("offers", {
  id: id(),
  venueId: uuid("venue_id").notNull().references(() => venues.id),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  /** Атаудың орысша нұсқасы (тек атауы, «· 4 дана»-сыз): мекеме ұсыныс жариялағанда екі тілде жазады (Патша, 2026-11-18) */
  titleRu: text("title_ru"),
  /** Атаудың ағылшыншасы (0057, міндетті емес): жоқ болса — title_ru, ол да жоқ болса — title */
  titleEn: text("title_en"),
  kind: kind("kind").notNull(),
  unitName: text("unit_name").notNull(),
  units: smallint("units").notNull(),
  /** Пакет бағасы (₸) және бөлек сатып алғандағы бір бірлік бағасы (жеңілдікті есептеуге) */
  price: integer("price").notNull(),
  regularUnitPrice: integer("regular_unit_price").notNull(),
  validDays: smallint("valid_days").notNull().default(30),
  /** Басқа көлемдер: [{units, price}] */
  sizes: jsonb("sizes"),
  /** Сипаттама блоктары: includes, about, take, use (қосымшадағы ұсыныс беті) */
  details: jsonb("details"),
  photos: text("photos").array().notNull().default(sql`'{}'::text[]`),
  /** Мекеме ішіндегі санат (Figma «Ұсыныс құру: негізгі»: Донер, Бургер, Шаурма, Кофе, Басқа) */
  category: text("category"),
  /** Ережелер (Figma «Мерзім және ережелер»): { carry, extend, preorder, branches: string[] | null (null — барлығы) } */
  rules: jsonb("rules"),
  promoted: boolean("promoted").notNull().default(false),
  status: offerStatus("status").notNull().default("draft"),
  /** Біржола жабылған сәт (0059): status 'ended' болғанда жазылады — пакет иелеріне бір рет хабар барады */
  endedAt: timestamp("ended_at", { withTimezone: true }),
  /** Medeo тексерушісінің ескертуі (Figma «Ұсыныс: түзету сұралды»): { text, field, at } */
  reviewNote: jsonb("review_note"),
  /** iiko (0055): iiko мәзіріндегі тағам (және өлшемі) — бір бірлік = осы тағамның бір данасы */
  iikoProductId: uuid("iiko_product_id"),
  iikoSizeId: uuid("iiko_size_id"),
  createdAt: created(),
}, (t) => [uniqueIndex("offers_slug").on(t.slug), index("offers_venue").on(t.venueId)]);

/** Клиенттің пакеті. units_left өзгерісі тек транзакция ішінде (SELECT … FOR UPDATE) — екі рет жұмсалмайды. */
export const packs = app.table("packs", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id),
  offerId: uuid("offer_id").notNull().references(() => offers.id),
  unitsTotal: smallint("units_total").notNull(),
  unitsLeft: smallint("units_left").notNull(),
  pricePaid: integer("price_paid").notNull(),
  validUntil: timestamp("valid_until", { withTimezone: true }).notNull(),
  status: packStatus("status").notNull().default("pending_payment"),
  /** purchase | gift | rebuy | carry */
  source: text("source").notNull().default("purchase"),
  /** Мекеменің бір реттік тегін ұзартуы пайдаланылды ма (B4) */
  freeExtendUsed: boolean("free_extend_used").notNull().default(false),
  /** Күйген бірлік бонусы қайда жұмсалады (0042, Патша 2026-11-28): venue — тек сол мекемеде (жаңа пакеттер), any — кез келген (бұрынғылар) */
  bonusScope: text("bonus_scope").notNull().default("venue"), // 'none' — бонус өшірулі кезде сатылған: қалғаны күйеді (pack_events 'burn')
  /** Пакеттің толық құны (₸) = төленген баға + қайта алғанда көшірілген бірліктердің құны. Әр бірліктің құны осыдан бөлінеді,
   *  қалдық тиын соңғы бірлікке түседі (value.ts). Бос болса — дерекқор триггері price_paid-ті қояды. */
  valueTotal: integer("value_total"),
  /** Бос сағат жеңілдігімен алынған пакет: терезе сатып алған сәттегідей сақталады { days, from, to, pct } */
  offPeak: jsonb("off_peak"),
  /** Сатып алған сәттегі ұсыныс ережелерінің көшірмесі (0064_pack_rules_snapshot, #32.2) */
  offerSnapshot: jsonb("offer_snapshot"),
  /** Автожаңарту (клиент өзі қосады): пакет біткенде сақталған картадан сол көлем қайта алынады */
  autoRenew: boolean("auto_renew").notNull().default(false),
  autoRenewCard: uuid("auto_renew_card"),
  autoRenewAt: timestamp("auto_renew_at", { withTimezone: true }),
  /** Автожаңарту сату лимитіне тірелсе: осы уақытқа дейін (келесі айдың 1-і) қайта әрекет жасалмайды (0026) */
  renewRetryAt: timestamp("renew_retry_at", { withTimezone: true }),
  /** Автожаңарту жасаған жаңа пакет (екінші рет жаңармауы үшін) */
  renewedTo: uuid("renewed_to"),
  /** Пакет картасы — клиенттің жеке чатындағы виджет (0024): хабарлама ID (-1 — жіберу мүмкін болмады) және соңғы күйі */
  widgetMsgId: integer("widget_msg_id"),
  widgetState: text("widget_state"),
  /** Пилот өлшеуі (0041): клиент бұл мекемеге Medeo-ға дейін барды ма — n (алғаш рет) | s (кейде) | r (жиі); сұрақ бір мекемедегі бірінші пакетке ғана */
  priorVisit: text("prior_visit"),
  priorAskedAt: timestamp("prior_asked_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("packs_user").on(t.userId)]);

/** Пакет тарихы: сатып алу, пайдалану, көшу, ұзарту, қайтару — бәрі осында (қосымшадағы «Пайдалану тарихы»). */
export const packEvents = app.table("pack_events", {
  id: id(),
  packId: uuid("pack_id").notNull().references(() => packs.id),
  type: text("type").notNull(),
  unitsDelta: smallint("units_delta").notNull().default(0),
  meta: jsonb("meta"),
  createdAt: created(),
}, (t) => [index("pack_events_pack").on(t.packId)]);

/** Тапсырыс (now — қазір) және жоспар/жазылу (plan — күн мен уақыт). Нөмірі адамға оқылатын, қайталанбайды. */
export const orders = app.table("orders", {
  id: id(),
  no: bigint("no", { mode: "number" }).notNull().generatedAlwaysAsIdentity({ startWith: 1000 }),
  type: orderType("type").notNull(),
  packId: uuid("pack_id").notNull().references(() => packs.id),
  userId: uuid("user_id").notNull().references(() => users.id),
  branchId: uuid("branch_id").notNull().references(() => branches.id),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  /** Кассирге айтылатын 4 таңбалы код */
  code: text("code").notNull(),
  courier: boolean("courier").notNull().default(false),
  status: orderStatus("status").notNull().default("sent"),
  idempotencyKey: text("idempotency_key"),
  /** Кассир растаған сәт және кім растағаны */
  doneAt: timestamp("done_at", { withTimezone: true }),
  doneBy: uuid("done_by").references(() => users.id),
  /** Осы тапсырыс жұмсаған құн (₸) және сол сәттегі Medeo комиссиясы (%): мекемеге есеп осы сандармен (кейін рейтинг өзгерсе де өткен есеп өзгермейді) */
  amount: integer("amount"),
  feePct: smallint("fee_pct"),
  /** Клиент таңдауы (ұсыныс details.choices бойынша): { sauce: "Ақ соус" } */
  choice: jsonb("choice").$type<Record<string, string>>(),
  createdAt: created(),
}, (t) => [uniqueIndex("orders_no").on(t.no), index("orders_branch_time").on(t.branchId, t.scheduledAt), uniqueIndex("orders_idem").on(t.userId, t.idempotencyKey)]);

/** Кассадағы QR арқылы бір бірлікті қолдану. */
export const redemptions = app.table("redemptions", {
  id: id(),
  packId: uuid("pack_id").notNull().references(() => packs.id),
  branchId: uuid("branch_id").notNull().references(() => branches.id),
  cashierId: uuid("cashier_id").references(() => users.id),
  bankRef: text("bank_ref"),
  /** Бір сканерлеуде неше бірлік (кассир енгізген не банк сомасынан есептелген) */
  units: smallint("units").notNull().default(1),
  idempotencyKey: text("idempotency_key"),
  /** Кассир 10 минут ішінде бас тартса (қате мекеме/дана) — бірлік пакетке қайтады */
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancelledBy: uuid("cancelled_by").references(() => users.id),
  amount: integer("amount"),
  feePct: smallint("fee_pct"),
  createdAt: created(),
}, (t) => [index("redemptions_pack").on(t.packId), uniqueIndex("redemptions_idem").on(t.packId, t.idempotencyKey)]);

export const payments = app.table("payments", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id),
  packId: uuid("pack_id").references(() => packs.id),
  /** Сандық нөмір (Halyk invoiceId) — 0023_pay_no.sql, дерекқор өзі береді */
  no: bigint("no", { mode: "number" }).notNull().default(sql`nextval('app.pay_no_seq')`),
  provider: text("provider").notNull(),
  amount: integer("amount").notNull(),
  status: paymentStatus("status").notNull().default("created"),
  externalId: text("external_id"),
  /** Клиент таңдаған тәсіл: kaspi | card | test (сынақ режимінде провайдер — test) */
  method: text("method").notNull().default("test"),
  /** Қайталанған сұрау екінші рет төлем жасамауы үшін (клиент әр сатып алуға бір кілт жібереді) */
  idempotencyKey: text("idempotency_key"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  /** Сатып алудың мазмұны (ұсыныс, көлем, сыйлық, көшіру, клиент деректері): төлем кейін (вебхук, 3-D Secure) расталғанда пакет осыдан жасалады */
  meta: jsonb("meta"),
  /** Сақталған карта (payment_cards), карта арқылы төленсе */
  cardId: uuid("card_id"),
  /** Сәтсіз төлемнің себебі (провайдерден): declined, insufficient_funds, 3ds_failed… */
  failure: text("failure"),
  /** Клиентке қайтарылған ақша (₸, карта/Kaspi бөлігі) және қайтарудың күйі: pending | done | failed (провайдер қабылдамаса — Басқару «Пульсінде») */
  refunded: integer("refunded").notNull().default(0),
  refundStatus: text("refund_status"),
  refundFailure: text("refund_failure"),
  createdAt: created(),
}, (t) => [uniqueIndex("payments_external").on(t.provider, t.externalId), uniqueIndex("payments_idem").on(t.userId, t.idempotencyKey)]);

/** Medeo бонусы (Патша, 2026-11-17): мерзімі өтіп, көшірілмеген бірліктің құны мекемеге емес, клиентке бонус болып қайтады.
 *  Бір пакет — бір бонус (pack_id бірегей). Жұмсау: ескісінен бастап left азаяды; мерзімі (expires_at) өткені есептелмейді. */
export const bonuses = app.table("bonuses", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id),
  /** breakage — күйген бірлік; manual — Басқару берген */
  kind: text("kind").notNull().default("breakage"),
  amount: integer("amount").notNull(),
  left: integer("left").notNull(),
  packId: uuid("pack_id").references(() => packs.id),
  units: smallint("units").notNull().default(0),
  /** Бос — кез келген мекемеде; толы — тек осы мекемеде (0042) */
  venueId: uuid("venue_id").references(() => venues.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: created(),
}, (t) => [index("bonuses_user").on(t.userId, t.expiresAt), uniqueIndex("bonuses_pack").on(t.packId)]);

/** Сақталған карта (Figma «Төлем / Карта қосу (Telegram нативті)»): карта деректері бізде ЕШҚАШАН сақталмайды —
 *  тек провайдердің токені, бренді, соңғы 4 цифры және мерзімі (PCI DSS талабы). */
export const paymentCards = app.table("payment_cards", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id),
  provider: text("provider").notNull(),
  token: text("token").notNull(),
  brand: text("brand").notNull(),
  last4: text("last4").notNull(),
  expMonth: smallint("exp_month").notNull(),
  expYear: smallint("exp_year").notNull(),
  holder: text("holder"),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [uniqueIndex("payment_cards_token").on(t.provider, t.token), index("payment_cards_user").on(t.userId)]);

/** Чек. public — клиентке көрсетілетін бөлік; internal — тек біз үшін (комиссия, мекемеге төлем, құрылғы, баға көзі…).
 *  Чек өзгермейді: жазылған сәттегі деректердің суреті (мекеме атауы не баға кейін өзгерсе де чек сол күйі қалады). */
export const receipts = app.table("receipts", {
  id: id(),
  /** Адамға оқылатын нөмір: MD-100001 (бұрын JZ-) */
  no: bigint("no", { mode: "number" }).notNull().generatedAlwaysAsIdentity({ startWith: 100001 }),
  /** purchase | use | order | refund | extend | gift */
  kind: text("kind").notNull(),
  userId: uuid("user_id").notNull().references(() => users.id),
  packId: uuid("pack_id").references(() => packs.id),
  paymentId: uuid("payment_id").references(() => payments.id),
  venueId: uuid("venue_id").notNull().references(() => venues.id),
  branchId: uuid("branch_id").references(() => branches.id),
  total: integer("total").notNull(),
  currency: text("currency").notNull().default("KZT"),
  public: jsonb("public").notNull(),
  internal: jsonb("internal").notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex("receipts_no").on(t.no), index("receipts_user").on(t.userId)]);

export const gifts = app.table("gifts", {
  id: id(),
  packId: uuid("pack_id").notNull().references(() => packs.id),
  fromUserId: uuid("from_user_id").notNull().references(() => users.id),
  toUserId: uuid("to_user_id").references(() => users.id),
  /** Жіберуші алушыны көрсетсе (@username) — тек сол адам қабылдай алады */
  toUsername: text("to_username"),
  /** Нөмір бойынша сыйлау (0047): +77…; тек осы нөмірлі клиент қабылдайды */
  toPhone: text("to_phone"),
  code: text("code").notNull(),
  message: text("message"),
  anonymous: boolean("anonymous").notNull().default(false),
  /** sent | accepted | returned | cancelled */
  status: text("status").notNull().default("sent"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  /** Duet 2 · 18 (0056): алушы сілтемені алғаш ашқан сәт — жіберуші «Жіберілді → Ашылды → Қабылданды» қадамдарын көреді */
  openedAt: timestamp("opened_at", { withTimezone: true }),
  /** «Рақмет айту» (0056): бір рет, кім айтты */
  thankedAt: timestamp("thanked_at", { withTimezone: true }),
  thankedBy: uuid("thanked_by").references(() => users.id),
  createdAt: created(),
}, (t) => [uniqueIndex("gifts_code").on(t.code)]);

export const favorites = app.table("favorites", {
  userId: uuid("user_id").notNull().references(() => users.id),
  offerId: uuid("offer_id").notNull().references(() => offers.id),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.offerId] })]);

export const venueFollows = app.table("venue_follows", {
  userId: uuid("user_id").notNull().references(() => users.id),
  venueId: uuid("venue_id").notNull().references(() => venues.id),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.venueId] })]);

export const ratings = app.table("ratings", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id),
  venueId: uuid("venue_id").notNull().references(() => venues.id),
  packId: uuid("pack_id").references(() => packs.id),
  stars: smallint("stars").notNull(),
  text: text("text"),
  /** Белгілер («Тазалық», «Қызмет»…) — ұсыныс бетінде чип болып көрінеді (2026-11-26) */
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  /** Мекеменің жауабы (Figma «Пікірге жауап») — барлық клиентке көрінеді */
  reply: text("reply"),
  repliedAt: timestamp("replied_at", { withTimezone: true }),
  /** Gemini тексерісі (0040): pending | ok | negative | unsafe | error | skip. Сайтқа тек ok (сенімділік ≥ 0,8) — src/reviewAi.ts */
  aiStatus: text("ai_status").notNull().default("pending"),
  aiConfidence: real("ai_confidence"),
  aiAttempts: integer("ai_attempts").notNull().default(0),
  aiCheckedAt: timestamp("ai_checked_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("ratings_venue").on(t.venueId), uniqueIndex("ratings_user_pack").on(t.userId, t.packId).where(sql`pack_id is not null`)]);

/** Кассир шығарған төлем QR-ы (Figma «Кассир: QR шығару»): пакет (ұсыныс) + дана + кассада бөлек төленетін қосымша.
 *  Патша (2026-11-17): QR суреті де, 4 таңбалы код та әр 30 с бірге жаңарады (code_exp); сеанс кассир экраны ашық тұрғанда 10 минут.
 *  Бір сеанс — бір рет қана төленеді (redemption_id). */
export const qrSessions = app.table("qr_sessions", {
  id: id(),
  code: text("code").notNull(),
  /** Ағымдағы QR суреті мен кодтың мерзімі (30 с); өткен соң кассир экраны жаңасын алады */
  codeExp: timestamp("code_exp", { withTimezone: true }).notNull().defaultNow(),
  /** Алдыңғы 4 таңбалы код (ротациядан кейін 15 с буфер, #14) */
  prevCode: text("prev_code"),
  prevCodeExp: timestamp("prev_code_exp", { withTimezone: true }),
  branchId: uuid("branch_id").notNull().references(() => branches.id),
  offerId: uuid("offer_id").references(() => offers.id),
  units: smallint("units").notNull(),
  extra: integer("extra").notNull().default(0),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  redemptionId: uuid("redemption_id").references(() => redemptions.id),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: created(),
}, (t) => [index("qr_sessions_code").on(t.code, t.expiresAt)]);

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/** Мекемені тіркеу өтінімі (Figma «02 · Тіркелу», «03 · Өтінім күйі»). Әр қадам data-ға сақталады (кейін жалғастыруға болады).
 *  status: draft → review → (need_info | rejected | approved). Мақұлданса — venues, branches, venue_staff(owner) жасалады. */
export const venueApplications = app.table("venue_applications", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id),
  status: text("status").notNull().default("draft"),
  data: jsonb("data").notNull().default(sql`'{}'::jsonb`),
  /** Medeo командасының ескертуі (қосымша ақпарат не бас тарту себебі) */
  note: text("note"),
  venueId: uuid("venue_id").references(() => venues.id),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("venue_applications_user").on(t.userId)]);

/** Тіркеу құжаттары (БСН анықтамасы, жеке куәлік, жарғы, халал) — жеке дерек: ашық бакетке емес, дерекқорда жабық сақталады. */
export const venueDocs = app.table("venue_docs", {
  id: id(),
  applicationId: uuid("application_id").notNull().references(() => venueApplications.id),
  kind: text("kind").notNull(),
  fileName: text("file_name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  bytes: bytea("bytes").notNull(),
  createdAt: created(),
}, (t) => [index("venue_docs_app").on(t.applicationId)]);

/** Клиенттің шағымы (Figma «16 · Шағым: клиенттен түсті»): мекеме 24 сағат ішінде жауап береді — қайтару не қайтармау.
 *  status: new → refunded | rejected. Қайтаруда байланысты қолдану (redemption) жойылып, бірлік пакетке оралады. */
export const complaints = app.table("complaints", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id),
  venueId: uuid("venue_id").notNull().references(() => venues.id),
  packId: uuid("pack_id").notNull().references(() => packs.id),
  redemptionId: uuid("redemption_id").references(() => redemptions.id),
  orderId: uuid("order_id").references(() => orders.id),
  reason: text("reason"),
  text: text("text").notNull(),
  status: text("status").notNull().default("new"),
  reply: text("reply"),
  decidedBy: uuid("decided_by").references(() => users.id),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("complaints_venue").on(t.venueId, t.status)]);

/** Клиенттің хабарламалар жәшігі (0046, Figma 19-B): клиентке кеткен әр хабар екі тілде (0057: ағылшыншасы да); read_at — оқылған сәт. */
export const userInbox = app.table("user_inbox", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id),
  /** Аудитория (#27): client (клиент жәшігі), venue (мекеме панелі), admin */
  audience: text("audience").notNull().default("client"),
  venueId: uuid("venue_id").references(() => venues.id, { onDelete: "cascade" }),
  textKk: text("text_kk").notNull(),
  textRu: text("text_ru").notNull(),
  /** Ағылшынша мәтін (0057): ескі жазбада бос — орысшасы көрсетіледі */
  textEn: text("text_en"),
  start: text("start"),
  url: text("url"),
  readAt: timestamp("read_at", { withTimezone: true }),
  /** клиент жасырған (солға сырғытып «Алып тастау»): жәшікте көрінбейді, экспортта қалады */
  hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [
  index("user_inbox_user_time").on(t.userId, t.createdAt),
  index("user_inbox_user_audience_time").on(t.userId, t.audience, t.createdAt),
]);

/** Бот хабарламаларының журналы (notify.ts): кілт бойынша бір рет жіберу — күндік қорытынды, мерзім ескертуі, өтінім нәтижесі қайталанбайды. */
export const notifyLog = app.table("notify_log", {
  key: text("key").primaryKey(),
  createdAt: created(),
});

/** Medeo Басқару (Figma «Medeo Басқару» 14060:7998): кіру — ADMIN_IDS тізіміндегі Telegram аккаунты + жеке PIN.
 *  PIN 3 рет қате болса — 15 минутқа бұғатталады. */
export const admins = app.table("admins", {
  userId: uuid("user_id").primaryKey().references(() => users.id),
  pinHash: text("pin_hash"),
  failed: smallint("failed").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  pinVersion: integer("pin_version").notNull().default(1),
  /** Figma «18 · Хабарлама баптаулары»: шұғыл / күнделікті / тыныш уақыт */
  prefs: jsonb("prefs"),
  createdAt: created(),
});

/** Өзгерістер журналы (Figma «Өзгерістер журналы»): өшірілмейді, өзгертілмейді. */
export const adminLog = app.table("admin_log", {
  id: id(),
  adminId: uuid("admin_id").notNull().references(() => users.id),
  action: text("action").notNull(),
  /** Адамға оқылатын нысан: «Dämdi Doner · 10% → 8%» */
  target: text("target").notNull(),
  meta: jsonb("meta"),
  createdAt: created(),
}, (t) => [index("admin_log_time").on(t.createdAt)]);

/** Мекеме туралы ішкі жазбалар (Figma «Ішкі жазбалар»): тек Басқару командасы көреді. */
export const venueNotes = app.table("venue_notes", {
  id: id(),
  venueId: uuid("venue_id").notNull().references(() => venues.id),
  adminId: uuid("admin_id").notNull().references(() => users.id),
  text: text("text").notNull(),
  createdAt: created(),
}, (t) => [index("venue_notes_venue").on(t.venueId)]);

/** Платформа баптаулары (Figma «Бизнес-ережелер», «Техникалық жұмыстар»): кілт → мән */
export const settings = app.table("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** «Қайта шыққанда хабарла» (Патша, 2026-11-18): ұсыныс аяқталса не айлық лимиті таусылса, клиент тізімге жазылады;
 *  ұсыныс қайта сатылымға шыққанда (жаңа ай, лимит көбейді, қайта қосылды) бот бір рет хабарлайды да, жазба өшеді. */
export const offerWaits = app.table("offer_waits", {
  userId: uuid("user_id").notNull().references(() => users.id),
  offerId: uuid("offer_id").notNull().references(() => offers.id),
  createdAt: created(),
}, (t) => [uniqueIndex("offer_waits_pk").on(t.userId, t.offerId), index("offer_waits_offer").on(t.offerId)]);

/** Клиенттің қысқа кері байланысы (Хормози: кету себебін сұра): kind = renew_off …, reason = price | inconvenient | quality | other (0026) */
export const feedback = app.table("feedback", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id),
  kind: text("kind").notNull(),
  reason: text("reason").notNull(),
  packId: uuid("pack_id").references(() => packs.id),
  createdAt: created(),
}, (t) => [index("feedback_kind").on(t.kind, t.createdAt)]);

/** Қосымша оқиғалары (0028): open | view | buy_start | error. Пилот воронкасы мен қате бақылау үшін; 180 күн сақталады. */
export const clientEvents = app.table("client_events", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: uuid("user_id").references(() => users.id),
  kind: text("kind").notNull(),
  ref: text("ref"),
  meta: jsonb("meta"),
  createdAt: created(),
}, (t) => [index("client_events_kind").on(t.kind, t.createdAt)]);

/** Жапсырма сканерлеулері (0029): …/b/<код> ашылған сайын бір жол; жеке дерек жоқ */
export const stickerScans = app.table("sticker_scans", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  branchId: uuid("branch_id").notNull().references(() => branches.id),
  createdAt: created(),
}, (t) => [index("sticker_scans_branch").on(t.branchId, t.createdAt)]);

/** Ұсыныс бағасының тарихы (0030): дерекқор триггері баға, көлем, күй өзгерген сайын жазады */
export const offerPriceLog = app.table("offer_price_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  offerId: uuid("offer_id").notNull().references(() => offers.id, { onDelete: "cascade" }),
  price: integer("price").notNull(),
  units: smallint("units").notNull(),
  regularUnitPrice: integer("regular_unit_price").notNull(),
  sizes: jsonb("sizes"),
  status: text("status").notNull(),
  createdAt: created(),
}, (t) => [index("offer_price_log_offer").on(t.offerId, t.createdAt)]);

/** Күндік сурет (0030): кейін қайта есептелмейтін қор көрсеткіштері (міндеттеме, белсенді пакеттер…) — әр тикте бүгінгі күн жаңарады */
export const metricsDaily = app.table("metrics_daily", {
  day: text("day").primaryKey(),
  data: jsonb("data").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Мекемеге аударым (0033, Басқарудан PIN-мен): қай кезеңнің (period_from..period_to) есептелген ақшасы аударылды */
export const venuePayouts = app.table("venue_payouts", {
  id: id(),
  venueId: uuid("venue_id").notNull().references(() => venues.id),
  amount: integer("amount").notNull(),
  periodFrom: text("period_from").notNull(),
  periodTo: text("period_to").notNull(),
  paidAt: text("paid_at").notNull(),
  ref: text("ref"),
  note: text("note"),
  /** Кімге аударылды (0034). Бос — мекеменің негізгі алушысы (ескі жазбалар) */
  payeeId: uuid("payee_id"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: created(),
}, (t) => [index("venue_payouts_venue").on(t.venueId, t.periodTo)]);

/** Қаржы жазбалары (0030, Басқарудан қолмен): marketing — жарнама шығыны (CAC), cost — басқа шығын (burn), cash — қолдағы ақша (runway) */
export const financeEntries = app.table("finance_entries", {
  id: id(),
  kind: text("kind").notNull(),
  category: text("category").notNull(),
  amount: integer("amount").notNull(),
  day: text("day").notNull(),
  note: text("note"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: created(),
}, (t) => [index("finance_entries_day").on(t.kind, t.day)]);

/** Ақша алушы — заңды тұлға (0034, Патша 2026-11-23): мекемеде бірнеше (франшиза), біреуі негізгі (is_main) */
export const venuePayees = app.table("venue_payees", {
  id: id(),
  venueId: uuid("venue_id").notNull().references(() => venues.id),
  legalName: text("legal_name").notNull(),
  bin: text("bin"),
  iban: text("iban"),
  bank: text("bank"),
  contractNo: text("contract_no"),
  isMain: boolean("is_main").notNull().default(false),
  createdAt: created(),
}, (t) => [index("venue_payees_venue").on(t.venueId)]);

/** Сурет тексеру кезегі (Патша, 2026-12-06): күмәнді суреттерді адам қарайды. Сурет бұған дейін де қолданылады. */
export const photoReviews = app.table("photo_reviews", {
  id: id(),
  venueId: uuid("venue_id").references(() => venues.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  codes: text("codes").array().notNull().default(sql`'{}'::text[]`),
  status: text("status").notNull().default("pending"),
  createdAt: created(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
});

/** iiko (0055): мекеменің iiko баптауы. API-кілт шифрланған күйде ғана сақталады. */
export const venueIiko = app.table("venue_iiko", {
  venueId: uuid("venue_id").primaryKey().references(() => venues.id, { onDelete: "cascade" }),
  apiKeyEnc: text("api_key_enc").notNull(),
  organizationId: uuid("organization_id"),
  paymentTypeId: uuid("payment_type_id"),
  paymentTypeKind: text("payment_type_kind").notNull().default("External"),
  enabled: boolean("enabled").notNull().default(false),
  webhookToken: text("webhook_token").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** iiko-ға жіберілетін тапсырыстар кезегі (0055): order | redemption */
export const iikoOrders = app.table("iiko_orders", {
  id: id(),
  venueId: uuid("venue_id").notNull().references(() => venues.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  refId: uuid("ref_id").notNull(),
  status: text("status").notNull().default("queued"),
  iikoOrderId: uuid("iiko_order_id"),
  correlationId: text("correlation_id"),
  iikoStatus: text("iiko_status"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  nextAt: timestamp("next_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: created(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("iiko_orders_ref").on(t.kind, t.refId), index("iiko_orders_due").on(t.status, t.nextAt)]);
