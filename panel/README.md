# Medeo Бизнес: мекеме панелі (веб-сайт)

Мекеме иесі, басқарушы және кассир кіретін бөлек сайт. Дизайны Figma «Medeo» файлының 20–28 беттерінде (күндіз/түн, KZ/RU).
Бэкенд бұрынғы: `backend/` (Hono, Cloud Run). Miniapp-қа тәуелді емес.

## Кіру
- Телефон + 6 таңбалы код (`/v1/auth/phone/start` → `/verify`, `client.platform = "web"`).
- Не Telegram бот арқылы (`/v1/auth/telegram/link` → `/link/poll`).
- Сессия: `Authorization: Bearer`, 401 болса бір рет `/v1/auth/refresh`. Токендер браузердің localStorage-інде.

## Рөлдер (сервер де тексереді)
| Бөлім | Иесі | Басқарушы | Кассир |
|---|---|---|---|
| Басты бет, Тапсырыстар, Тарих, Касса QR, Баптаулар | ✓ | ✓ | ✓ |
| Ұсыныстар, Пікірлер, Шағымдар, Есептер, Филиалдар, Қызметкерлер | ✓ | ✓ | — |
| Аналитика, Табыс және төлемдер, бағаны өзгерту, шақыру | ✓ | — | — |

## Жергілікті іске қосу
```bash
npm install
VITE_API_URL=http://localhost:8787 npm run dev   # http://localhost:5175
```
`VITE_API_URL` берілмесе — production API.

## Жариялау (Vercel)
1. Vercel-де жаңа жоба: Root Directory = `panel`, Build = `npm run build`, Output = `dist`.
2. Бэкендтің `ALLOWED_ORIGINS` айнымалысына панель мекенжайын қосу (үтірмен), әйтпесе браузер сұрауды бөгейді.
3. `vercel.json`: SPA бағыттау, CSP (`connect-src` тек `*.run.app`), қауіпсіздік тақырыптары. API басқа доменге көшсе — CSP-ді жаңарту.
