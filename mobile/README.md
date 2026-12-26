# Medeo — нативті қосымша (клиент)

Expo SDK 58 · React Native 0.88 · Expo Router · TypeScript strict · Reanimated 4.
Дизайн: Figma «Medeo — мобильді қосымша» (01–23 беттер, KZ + RU). Жоспар: Drive «32. Нативті қосымша (Expo) — кезеңдер жоспары».

## Құрылым

| Бума | Мазмұны |
|---|---|
| `src/app/` | Экрандар (Expo Router). `(tabs)` — Басты, Карта, Пакеттерім, Профиль; `scanner`; `playground` — дизайн жүйесінің ойын алаңы |
| `src/theme/` | Токендер (түс — `colors.js`, Figma-да «Duet · Тақырып», қаріп Inter, бұрыш, аралық, қозғалыс), тақырып (жүйе / жарық / қараңғы) |
| `src/ui/` | UI жиынтығы: Text, Icon, Pressable, Button, Card, List, Segmented, Chip, Field, Sheet, Toast, Skeleton, Glass, TabBar |
| `src/i18n/` | Қазақша (кілт) → орысша сөздік, көпше түр; `figma-glossary.ru.json` — Figma RU экрандарының терминдері |
| `src/api/` | API клиенті: нұсқа тақырыптары, 426, Bearer, бір мезгілде бір refresh, SecureStore |
| `scripts/web-shots.mjs` | Web-экспорт скриншоттары (393×852, жарық/қараңғы) — тек орналасуды тексеру |
| `scripts/e2e-web.mjs` | 1-кезең e2e (ескі сценарий; телефонмен кіру 2026-12-26 жойылды) |
| `scripts/e2e-web-2.mjs` | 2-кезең e2e: басты бет (қонақ / пакеті бар), іздеу (санатпен), сұрыптау, ♥, карта (DATABASE_URL — пакет қосу үшін) |
| `scripts/e2e-web-5.mjs` | 5–6-кезең e2e: Профиль және ішкі беттері, тіл/қала/тақырып, PIN, хабарландырулар, сыйлық (G1→G2→G3), чек, аккаунтты жою |
| `scripts/e2e-features.mjs` | Қосымша мүмкіндіктерді (settings.features) сценарийге керек күйге қою: `e2e-web-2` — өшірулі (бөліп төлеу де), `e2e-web-5` мен `e2e-web-duet2` — қосулы күйін тексереді |
| `scripts/e2e-web-6.mjs` | Тапсырыстағы таңдау (соус; кофеде сүт + көлем), «қазір» қабылдамайтын мекеме, жоспарға таңдау өтеді, `orders.choice`; профильден Telegram-ды байлау |
| `eas.json` | EAS жинау профильдері (development / preview / production). `eas init` — Патшаның Expo аккаунтымен, projectId app.json-ға жазылады |
| `.maestro/` | Құрылғыдағы e2e (Maestro): сәлемдесу → қонақ → ұсыныс, профиль тілі/тақырыбы, «басып ұстап растау». `maestro test .maestro/` — эмулятор/құрылғыда (бұл ортада іске қосылмайды) |

## Командалар

```bash
npm ci
npm run typecheck && npx expo lint && npm test
npx expo export --platform ios --platform android --output-dir dist-check   # нативті бандлдар жинала ма
MEDEO_API_URL=http://localhost:8787 npm run test:live                       # нақты бэкендке қарсы
npx expo export -p web --output-dir dist-web && node scripts/web-shots.mjs <бума> /profile /playground
EXPO_PUBLIC_API_URL=http://<компьютер-IP>:8787 npx expo start               # әзірлеу (құрылғыда — development build)
```

## Ережелер

- Түс — тек `theme/colors.js`-тен, өлшем мен бұрыш — `theme/tokens.ts`-тен; компонентте hex жазбаймыз. Жаңа түс керек болса — токенге атымен қосамыз.
- Жарық режимнің қабаттары (2026-12-26): бет пен парақ сұрғылт (`dBg`, `sheet`) → карточка, чип, іздеу жолы ақ (`dSurface`, `cell`) → карточканың ішіндегісі сұрғылт (`surface2`, `accentSoft`, `inset`). Таңдалғаны — `picked` + қара жиек. Фото мен карта үстінде — `elevated`, `panel`; түсті жолақ үстінде — `paper`. Толмаған шкала — `off`, қосушы сызық — `rail`, бөлгіш — `line`.
- Әр мәтін `t('қазақша')` арқылы; орысшасы `i18n/ru.ts`-ке (терминдер глоссарийдегідей).
- Анимация экранмен бірге жазылады: `motion` токендері, Reduce Motion — тек мөлдірлік. Reanimated мәндері `.get()` / `.set()` арқылы (React Compiler).
- Құпиялар (refresh токен) тек SecureStore-да. Кілттер, токендер репоға жазылмайды.
- Web-скриншот — тек орналасу. Шыны, діріл, серіппе, камера, SecureStore — нақты құрылғыда тексеріледі.

## Google арқылы кіру (2026-12-23)

`modules/medeo-google` (Android Credential Manager) → `src/auth/google.ts` → `POST /v1/auth/google`. Қосылуы үшін Google Cloud → Google Auth Platform-да
екі клиент керек: **Web** (ID-і серверде `GOOGLE_CLIENT_IDS`-тің біріншісі) және **Android** (`medeo.app` + жинақтың SHA-1 ізі; Play Store-ға шыққанда Play қолтаңбасының SHA-1-і де).
SHA-1 — Medeo-ның өз кілтінікі (`medeo-android-keystore`): `bash ops/apk-cloud.sh doctor` көрсетеді. `ops/halal-apk.sh`-тағы SHA-1 — басқа қосымшанікі (Halal Damu), шатастырмаңыз.
Терезе «[16]» қатесімен жабылса — Android клиентінің пакеті не SHA-1-і сәйкес емес. iOS модулі әзірге жоқ: онда батырма көрінбейді.

## Telegram арқылы кіру — ресми жол (2026-12-23)

«Log In With Telegram» (core.telegram.org/bots/telegram-login): `src/auth/telegramLogin.ts` → Telegram терезесі → `https://app…-login.tg.dev/tglogin` → `(auth)/tglogin.tsx`
→ `POST /v1/auth/telegram/oidc`. Қосылуы үшін: BotFather → @Mmedeo_bot → Login Widget (Android: `medeo.app` + Medeo кілтінің **SHA-256** ізі), сосын
серверде `TELEGRAM_LOGIN_CLIENT_ID` пен `TELEGRAM_LOGIN_REDIRECT`, қосымшада `app.config.js` → `TG_LOGIN_HOST`. Үшеуі сәйкеспесе — бұрынғыдай бот арқылы растау (`/telegram`).
Панель мен Басқару сайты бот арқылы растауда қалады.

## Нативті жинау — ескертпелер (қайталанбасын)

- **2026-12-01 · Android APK ашылған бойда жабылды.** `adb logcat -b crash`: `androidx.startup.InitializationProvider` → WorkManager →
  `Failed to create an instance of androidx.work.impl.WorkDatabase`. Себебі — release-те R8 кодты кішірейтіп, Room дерекқор сыныбының атауын өзгерткен
  (WorkManager-ді expo-notifications әкеледі). Түзету: `app.json` → `expo-build-properties`: `enableMinifyInReleaseBuilds: false` + Room/WorkManager keep ережелері.
  **Ереже:** R8-ді қайта қосу — тек бөлек жинаумен және құрылғыда `adb logcat -b crash` тексерісімен.
- **2026-12-01 · Камераға рұқсат сұралмады.** `expo-image-picker` плагиніндегі `cameraPermission: false` манифесттен `CAMERA`-ны алып тастаған
  (`tools:node="remove"`). Плагиндердің рұқсат баптауларын өзгерткенде `npx expo prebuild -p android --no-install` → `AndroidManifest.xml` тексеріледі.
- **2026-12-01 · Карта ашылғанда Android құлады.** react-native-maps Android-та Google Maps API кілтінсіз құлайды. Кілт — `GOOGLE_MAPS_API_KEY`
  (Secret Manager → EAS env, `bash ops/eas.sh maps`), `app.config.js` арқылы жинаққа енеді; кілтсіз жинақта карта беті тізім түрінде (`src/map/SafeMap.ts`).
- **Әр жаңа нативті жинақтан кейін:** телефонға орнатып, бірінші ашылуда `adb logcat -c` → қосымшаны ашу → `adb logcat -d -b crash`.
  Expo Go-да жұмыс істеуі — жеке жинақтың да жұмыс істейтінінің дәлелі емес (Expo Go-да R8 жоқ, модульдер мен рұқсаттар өзгеше).

- **Көлем (2026-12-01).** Әмбебап APK 4 архитектураны қатар салатын (~150 МБ). `app.config.js` `buildArchs` қояды: preview/development — тек `arm64-v8a`, production — `armeabi-v7a` + `arm64-v8a`. R8-ді (minify) қайта қоспаңыз — WorkManager құлауы (жоғарыдағы ескертпе).
