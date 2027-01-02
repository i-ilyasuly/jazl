# Medeo

Қазақстандағы күнделікті қызметтерге (тағам, кофе, шаштараз) арналған айлық пакеттік жазылым платформасы.

## Жоба құрылымы

| Папка | Мақсаты | Стек |
|---|---|---|
| `mobile/` | Клиенттің мобиль қосымшасы (Android / iOS / Web) | Expo Router, React Native, Reanimated, TanStack Query |
| `backend/` | Негізгі HTTP API, төлемдер, фискализация, Telegram бот | Node.js 22, Hono, Drizzle ORM, PostgreSQL |
| `panel/` | Мекеме қызметкерлерінің веб-панелі (кассир, менеджер, иесі) | Vite, React, TypeScript |
| `admin/` | Medeo командасының басқару панелі | Vite, React, TypeScript |
| `site/` | Ашық веб-сайт, оферта және құжаттама | Astro |
| `ops/` | Инфрақұрылым, APK жинау скрипттері және терминал-бот | Bash, Node.js |

## Ішкі архитектура

### `backend/src/`
- `core/` — баптаулар (`config.ts`), криптография (`secret.ts`), сұраныс шегі (`rateLimit.ts`), i18n, сілтемелер, санаттар, жұмыс уақыты.
- `services/` — бизнес-логика (ақша есебі, қайтару, бонус, лимиттер, тапсырыстар, QR, медиа, AI модерация).
- `notify/` — Telegram бот және Expo Push хабарламалары (`index.ts`, `telegram.ts`, `format.ts`, `push.ts`, `inbox.ts`).
- `routes/` — HTTP маршруттар; ірі домендер бөлек папкаларда (`admin/`, `venue/`, `pack-actions/`).
- `db/` — Drizzle схемасы (`schema.ts`), миграциялар және үлгі деректер (`seed.ts`).
- `payments/`, `fiscal/`, `iiko/`, `bot/`, `receipt/` — сыртқы интеграциялар мен PDF чектер.
- `tests/` — домендер бойынша топталған Vitest тестілері (`auth/`, `catalog/`, `purchases/`, `usage/`, `venue/`, `admin/`, `integrations/`, `security/`, `core/`).

### `mobile/src/`
- `app/` — Expo Router экрандары (URL және deep link құрылымы).
- `ui/` — ортақ дизайн жүйесі 4 санатқа бөлінген:
  - `primitives/` — `Button`, `Text`, `Icon`, `Glass`, `GlassBadge`, `SearchField`, т.б.
  - `layout/` — `TabBar`, `Sheet`, `List`, `SwipeRow`, `ContextMenu`, `scale`.
  - `feedback/` — `Feedback` (Toast/Skeleton), `InAppBanner`, `Offline`, `States`.
  - `motion/` — `Motion`, `Parallax`, `Confetti`, `HeartPop`, `Flower*`, т.б.
- Домендік модульдер: `auth/`, `brand/`, `catalog/`, `home/` (`CategoryShelf`, `PackRings`, `Banners`), `i18n/`, `lib/`, `location/`, `map/`, `offer/` (`OfferHeader`, `OfferSections`, `Reviews`), `onboarding/`, `packs/`, `profile/`, `purchase/` (`BuySheet`, `BuySheetParts`), `theme/`.

### `panel/src/` және `admin/src/`
Әрқайсысы тәуелсіз жиналады және бірдей құрылымды ұстанады:
- `lib/` — API клиент, аударма, тақырып, домендік көмекшілер.
- `components/` — ортақ UI компоненттері.
- `pages/` — беттер.
- `shell/` — навигация қаңқасы.
- `styles/` — CSS токендер мен стильдер.
- `tests/` — Vitest тестілері.

## Тексеру пәрмендері

```bash
# Backend
cd backend && npm run typecheck && npm run build

# Mobile
cd mobile && npm run typecheck && npx expo lint && npm test -- --ci
```
