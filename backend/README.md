# Medeo API (backend/)

Мобиль қосымшаның (`mobile/`), мекеме панелінің (`panel/`), Басқарудың (`admin/`) және сайттың (`site/`) бэкенді. Telegram мини аппы 2026-12-24 жойылды (коды git тарихында). **Түбірдегі бот кодынан бөлек** — оған тимейді, бір дерекқорда
`app` схемасында қатар тұра алады (ескі боттың `public` кестелері өзгермейді, тестпен тексерілген).

- Стек: TypeScript · Hono · Drizzle ORM · PostgreSQL · Cloud Run (контейнер)
- Кіру: `Authorization: Bearer <accessToken>` (қосымша, панель), Басқару — `adm <токен>`. `tma` — тек автосынақтарда (`NODE_ENV=test`), жұмыс серверінде жабық
- Ақша — теңгемен бүтін сан; уақыт — UTC (timestamptz)
- Логика мен кезеңдер: Drive «14 Бэкенд логикасы» → «ПЛАТФОРМА ҰСЫНЫСЫ»

## Кезеңдер
| Кезең | Мазмұны | Күйі |
|---|---|---|
| B0 | Негіз: құрылым (14 кесте), миграциялар, initData тексеру, `/health`, `/v1/me` | дайын |
| B1 | Каталог: `GET /v1/catalog` (кірусіз), үлгі каталог (17 мекеме, 40 жазылым), қосымша фонда алады; Профиль → «Жүйе күйі» | дайын |
| B2 | `POST /v1/purchases` (сынақ төлемі, баға серверде, идемпотенттік), `GET /v1/packs`, `GET /v1/receipts/:id`; чек: public + internal | дайын |
| B3 | `POST /v1/redeem` (касса QR), `POST /v1/orders` (now/plan, 4 таңбалы код), бас тарту, `GET /v1/venue/orders`, `POST /v1/venue/orders/verify`; бірлік бұғатпен шегеріледі | дайын (бот хабарламалары — кейін) |
| B4 | `POST /v1/ratings`, `POST /v1/packs/:id/extend` (7 тегін бір рет / 14 / 30), `POST /v1/purchases {fromPackId}` (көшіру, 3 күн), `{gift}` + `/v1/gifts/:code` (accept, cancel, 7 күнде қайту), `POST /v1/packs/:id/refund` | дайын |
| B5 | Мекеме дашборды, басқару сайты | |
| B6 | Нақты төлем, Қазақстандағы хостингке көшу | |
| N1 | Нативті қосымша кіруі: телефон, Apple, Google, Telegram Login, сессия, кіру жолдарын байлау, push токені (0044) | дайын |
| N2 | Push-хабарлама (Expo), бос аккаунтты біріктіру, аккаунтты жою (0045) | дайын |
| N3 | Төлемнен қосымшаға қайту, нұсқа бақылауы (426), Universal/App Links | дайын |

## Нативті қосымша (iOS/Android) кіруі — 0044
Нативті қосымша мен мекеме панелі `Authorization: Bearer <accessToken>` жібереді (`src/auth/native.ts`, `src/routes/auth.ts`).

| Маршрут | Не істейді |
|---|---|
| `POST /v1/auth/apple {idToken, nonce?, firstName?, lastName?, client}` | Apple ID токені (RS256, JWKS, iss/aud/exp/nonce; клиентте әзірге жасырулы) |
| `POST /v1/auth/google {idToken, nonce?, client}` | Google ID токені (iOS/Android/Web клиент ID-лері; `name`/`picture` сақталады) |
| `POST /v1/auth/telegram/oidc {idToken, client}` | Telegram-ның ресми кіруі (OpenID Connect): аккаунт токендегі нөмірлі `id`-мен танылады. `TELEGRAM_LOGIN_CLIENT_ID`, `TELEGRAM_LOGIN_REDIRECT` керек |
| `POST /v1/auth/telegram/link` → `POST /v1/auth/telegram/link/poll {token, client, existingOnly?}` | Бот арқылы растау (панель, Басқару, `/account/delete` веб-беті және iOS fallback): ботта «Иә, кіремін» басылады |
| `POST /v1/auth/refresh {refreshToken}` | Жаңа жұп. Ескі refresh қайта келсе — сессия жабылады (ұрлықтан қорғаныс) |
| `POST /v1/auth/logout {refreshToken}` | Сессияны жабу, құрылғының push токенін өшіру |
| `GET/POST/DELETE /v1/me/identities[/apple|google|telegram]` | Кіру жолдарын байлау. Басқа аккаунтқа тиесілі болса — 409 `identity_in_use`. Соңғы жол мен Telegram алынбайды |
| `GET /v1/me/sessions`, `DELETE /v1/me/sessions/:id` | Құрылғылар тізімі, басқа құрылғыдан шығару |
| `POST/DELETE /v1/me/push-token {token, platform, kind}` | Push токені |
| `PATCH /v1/me {firstName, lastName}` | Пайдаланушы атын жаңарту |

`client = { platform: "ios" | "android" | "web", device?, appVersion? }`. Жауап: `{ ok, isNew, user, session: { accessToken, accessExpiresAt, refreshToken, refreshExpiresAt } }`.
Access — 1 сағат (`AUTH_ACCESS_TTL`), refresh — 60 күн (`AUTH_REFRESH_DAYS`), дерекқорда тек хэші. Bearer-мен Басқаруға (`/v1/admin`) кіруге болмайды.

Орта айнымалылары: `APPLE_CLIENT_IDS` (bundle ID), `GOOGLE_CLIENT_IDS` (үтірмен; біріншісі — Web клиенті, оны қосымша `/v1/app/config` → `auth.googleClientId`-тен алады), `TELEGRAM_LOGIN_CLIENT_ID`, `TELEGRAM_LOGIN_REDIRECT`. Телефон/SMS арқылы кіру 2026-12-26 толық алынып тасталды (`/v1/app/config` ескі APK үйлесімділігі үшін `auth.phone: false`, `auth.otpChannels: []` қайтарады). Сессия қолтаңбасы — `APP_SECRET`.
**Push (N2, `src/push.ts`):** клиенттің push токені болса — хабар Expo арқылы push болып барады (Telegram-ға қайталанбайды), болмаса — Telegram ботымен.
Таңдау батырмалы сұрақтар (пилот) — тек ботта. Expo «DeviceNotRegistered» қайтарса, токен өшеді. `EXPO_ACCESS_TOKEN` — қосымша (Enhanced security).

**Біріктіру (N2, `src/account.ts`):** жаңа бос аккаунт бұрынғы аккаунттың кіру жолын қосса — 409 `identity_in_use` + `mergeable` + 10 минуттық `ticket`;
`POST /v1/me/merge {ticket, client}` бос аккаунтты бұрынғысына қосады да, сол аккаунтқа сессия береді. Екеуінде де дерек болса — біріктірілмейді.

**Аккаунтты жою (N2, 0045):** `DELETE /v1/me {confirm: "DELETE"}` (+ PIN болса `X-Pin-Token`). Патша шешімі: пакеттер мен бонус өшеді, ақша қайтарылмайды;
кіру жолдары, сессиялар, push, сақталған карталар, таңдаулылар өшеді; аты/телефон/Telegram ID өшіріледі (`deleted_at`). Төлем мен чек жазбалары
(салық заңы) аты-жөнсіз сақталады. Мекеме иесі/менеджері мен Басқару иесі алдымен рөлін береді (409).

**Сілтемелер мен нұсқа (N3, `src/applinks.ts`):**
- Төлемнен қайту: банктің `backLink`-і — `/r/pay/<id>` → `medeo://pay/<id>` (`APP_SCHEME`).
- Бот батырмасы, чек, жапсырма, сыйлық, шақыру сілтемелері — `src/links.ts`: клиенттің кілті `/app/<кілт>` бетіне («Қосымшада ашу», `medeo://open?start=<кілт>`, `routes/share.ts`), мекеменің кілті (`vo_`, `vc_`, `v_…`, `staff_`) — панельге (`PANEL_URL`), басқару хабары — `ADMIN_URL`.
- `GET /v1/app/config?platform=&version=` (кірусіз): `updateRequired`, дүкен сілтемелері, қосулы кіру жолдары. Ескі нұсқа (`X-App-Platform` + `X-App-Version` <
  `APP_MIN_VERSION_IOS|ANDROID`) — кез келген `/v1/*` сұрауға 426 `update_required`. Панель мен Басқару бұл тақырыпты жібермейді — тексерілмейді.
- Universal Links / App Links: `/.well-known/apple-app-site-association` (`APPLE_TEAM_ID`, `APPLE_BUNDLE_ID`), `/.well-known/assetlinks.json`
  (`ANDROID_PACKAGE`, `ANDROID_CERT_SHA256`) — баптау берілгенде ғана. Жолдар: `/b/*`, `/r/pay/*`, `/app/*`, `/gift/*`, `/o/*`, `/v/*`.

## Жергілікті іске қосу
```bash
cd backend && npm ci
export DATABASE_URL=postgres://postgres@127.0.0.1:5432/medeo DB_SSL=disable BOT_TOKEN=<тест бот токені>
npm run db:migrate && npm run dev        # http://localhost:8080/health
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/medeo_test npm test
```
Құрылым өзгерсе: `src/db/schema.ts` түзетіп, `npm run db:generate -- --name <атауы>` → жаңа миграция `drizzle/` ішінде.

## Google Cloud-қа шығару (бот тұрған жоба)
Төмендегі командаларды жоба иесі (Патша) Cloud Shell-де бір рет орындайды. Құпиялар тек Secret Manager-де.

```bash
PROJECT=<жоба ID>; REGION=<таңдалған аймақ, мысалы europe-central2>   # аймақты gcping.com арқылы Қазақстаннан өлшеп таңдаймыз
gcloud config set project $PROJECT
gcloud services enable run.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com

# 1) Дерекқор. Бот қолданып жүрген PostgreSQL-ды қайта пайдаланамыз (жаңа кестелер app схемасында).
#    Егер ол Cloud SQL болса — инстанс атауын білу жеткілікті; болмаса жаңасын ашамыз (ең кіші тариф).
# 2) Құпиялар
printf '%s' "<бот токені>" | gcloud secrets create medeo-bot-token --data-file=-      # бар болса: versions add
printf '%s' "<DATABASE_URL>" | gcloud secrets create medeo-database-url --data-file=-

# 3) Миграция (бір реттік job) және API
gcloud run jobs deploy medeo-migrate --source backend --region $REGION \
  --command node --args dist/db/migrate.js \
  --set-secrets DATABASE_URL=medeo-database-url:latest,BOT_TOKEN=medeo-bot-token:latest
gcloud run jobs execute medeo-migrate --region $REGION --wait

gcloud run deploy medeo-api --source backend --region $REGION --allow-unauthenticated \
  --set-secrets DATABASE_URL=medeo-database-url:latest,BOT_TOKEN=medeo-bot-token:latest \
  --set-env-vars ALLOWED_ORIGINS=https://<панель>,https://<Басқару>,https://<сайт>,NODE_ENV=production \
  --min-instances 0 --max-instances 3
# Cloud SQL болса: екеуіне де --add-cloudsql-instances $PROJECT:$REGION:<инстанс> және DATABASE_URL ішінде host=/cloudsql/...
```
`--allow-unauthenticated` — API-ді қосымша мен сайттар шақырады; қорғаныс — сессия токені.

## Үлгі каталог (seed/demo.json)

Шын мекеме қосылғанша қосымшада 17 ойдан алынған мекеме мен 40 жазылым көрінеді (Патша бекіткен, 2026-12-27). Мәтіні үш тілде, фотолары
`site/public/demo/` ішінде (дереккөзі мен лицензиясы — `seed/PHOTOS.md`).

- **Жұмыс істеп тұрған сервер:** «🚀 Орнату» миграциядан кейін `db/demo.ts` → `refreshDemo` шақырады. Файл өзгерсе ғана бір рет жазады, сондықтан
  панельдегі түзету келесі орнатуда өшпейді. Ескі 10 үлгі мекеменің атауы ауысады (id, қызметкер, пакет сақталады), ескі жазылымдары тоқтатылады.
- **Нақты төлем:** `PAYMENTS_MODE=live` болса, сервер іске қосылғанда үлгі мекемелер жасырылады (`hideDemo`): көрінбейді әрі сатылмайды.
- 👥 мен «қалды» белгісінің бастапқы саны — `details.demo`. Тек каталог жауабына қосылады, дерекқорда жалған пакет жоқ.
- **Бос дерекқор:** `npm run db:seed` не `node dist/db/seed.js`.
- **Тесттер** бұрынғы тұрақты каталогпен жүреді: `tests/fixtures/catalog.json` (vitest.config.ts → `SEED_CATALOG`).

## Бот хабарламалары (src/notify.ts)
Хабар Medeo ботынан (`MINIAPP_BOT_TOKEN`, жоқ болса `BOT_TOKEN`; атауы тарихи) жіберіледі; батырманың мекенжайы — `src/links.ts`.
- Қолдау (`src/bot/support.ts`): клиент ботқа жазады → хабар `ADMIN_IDS` иелеріне барады → иесі сол хабарға Reply жасап жазса, жауап клиентке кетеді. `SUPPORT_USERNAME` берілсе — орнына сол чат.
- Мәзір батырмасы, командалар, сипаттама: сервер жаңарған соң бірінші `/cron/tick`-те өзі орнатылады (`setupOnce`, `SETUP_KEY`), қолмен — `node dist/bot/setup.js`. Мини апптың ескі «Medeo» батырмасын командалар мәзіріне ауыстырады.
- Бірден: жаңа тапсырыс/жазылу (филиал кассирлері + иесі, «Жаңа тапсырыс» баптауы), тапсырыс дайын (клиентке), QR қолданылды (клиентке),
  жаңа шағым (иесі + басқарушы, әрқашан), шағым шешімі (клиентке), кассир қосылуды сұрады / қабылданды, жаңа пікір («Жаңа пікір»).
- Жоспар мен тапсырыс (`src/orders.ts`): бір уақытқа неше клиент (`branches.slot_capacity`; бос — шаштаразда 1), бос емес уақыт қызмет ұзақтығымен саналады, код мекеме ішінде қайталанбайды;
  мекеме уақытты жауып тастаса клиентке хабар барып, жоспары тегін ауысады; бір тәулік жабылмаған тапсырыс өзі жабылады; жоспар туралы екі рет еске салынады.
- Жоспарлы (`POST /cron/tick`, `X-Cron-Key: $CRON_KEY`, 15 минут сайын): өтінім нәтижесі (күй дерекқорда қолмен өзгерсе де), 22:00 күндік қорытынды (иесіне),
  10:00–21:00 мерзім ескертуі (пакет 3 күннен кейін бітеді). Қайталанбауы — `app.notify_log` кілті.
```bash
openssl rand -hex 24 | tr -d '\n' | gcloud secrets create medeo-cron-key --data-file=-
gcloud run deploy medeo-api --source backend --region europe-west3 --update-secrets CRON_KEY=medeo-cron-key:latest
gcloud scheduler jobs create http medeo-tick --location europe-west3 --schedule "*/15 * * * *" --time-zone Asia/Almaty --http-method POST \
  --uri "$(gcloud run services describe medeo-api --region europe-west3 --format='value(status.url)')/cron/tick" \
  --headers "X-Cron-Key=$(gcloud secrets versions access latest --secret medeo-cron-key)"
```

## Medeo Басқару (src/routes/admin.ts, сайты — admin/)
Кіру: `ADMIN_IDS` (Telegram ID, үтірмен) + жеке PIN (scrypt, 3 қате → 15 мин бұғат) → `X-Admin-Token` (12 сағ). Қауіпті әрекеттер (комиссия, тоқтату,
қолмен қайтару, ұзарту, баптаулар) денесіндегі `pin` арқылы қайта расталады; әр өзгеріс `app.admin_log`-қа жазылады.
Баптаулар `app.settings` (maintenance, moderation, graceDays, complaintHours); `maintenance` қосулы болса `/v1/*` 503 (Басқарудан басқасы).
```bash
gcloud run services update medeo-api --region europe-west3 --update-env-vars ADMIN_IDS=<Telegram ID>
```

### Веб-кіру (Басқару тек веб арқылы)
Сайт ботқа апарады → «Иә, кіремін» → PIN → «Authorization: adm <userId>.<exp>.<sig>» (12 сағ).
`ADMIN_URL` — бот хабарламасындағы батырмалар апаратын мекенжай (бұрынғы `ADMIN_WEB_URL` енді оқылмайды).

### Қауіпсіздік (аудит, 2026-11-21)
Қолтаңба кілті бот токенінен бөлек (`APP_SECRET`, src/secret.ts). Бірінші рет қосқанда 48 сағат ескі қолтаңбалар да қабылданады:
```bash
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create medeo-app-secret --data-file=-
gcloud run services update medeo-api --region europe-west3 --update-secrets APP_SECRET=medeo-app-secret:latest \
  --update-env-vars LEGACY_SIG_UNTIL=$(date -u -d '+48 hours' +%Y-%m-%dT%H:%M:%SZ)
```
Сұраныс шегі — src/rateLimit.ts; клиент PIN-і серверде — src/routes/pin.ts (миграция 0027); админ PIN — 6 таңба.
