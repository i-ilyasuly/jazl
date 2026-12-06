# Medeo Басқару (веб-сайт)

Платформа иесіне арналған бөлек сайт. Дизайны Figma «Medeo» файлының «Басқару» беттерінде (Пульс … Баптаулар және журнал; күндіз/түн, KZ/RU).
Бэкенд бұрынғы: `backend/` (`/v1/admin/*`). Miniapp-қа тәуелді емес.

## Кіру
1. «Telegram арқылы кіру» → `POST /v1/auth/telegram/link` → бот ашылады, «Иә, кіремін».
2. Сайт 3 с сайын `POST /admin-web/link {token}` сұрайды. Расталған соң PIN (алғаш — 6 таңбалы PIN орнату).
3. Жауапта токен `<userId>.<exp>.<sig>` (4 сағат). Әр сұрауда `Authorization: adm <token>` және `X-Admin-Token: <exp>.<sig>`.
- Тек `ADMIN_IDS` тізіміндегі Telegram аккаунты. 3 қате PIN → 15 минут құлып. Токен тек осы терезенің sessionStorage-інде.
- Қауіпті әрекеттер (комиссия, күйі, шек, аударым, алушы, ұзарту, бонус, қолдануды қайтару, тоқтату, техникалық жұмыс, ережелер) PIN-мен қайта расталады, журналға жазылады.

## Жергілікті іске қосу
```bash
npm install
VITE_API_URL=http://localhost:8787 npm run dev   # http://localhost:5176
```
Бэкендке `ADMIN_IDS=<telegram id>` және `ALLOWED_ORIGINS=http://localhost:5176` керек.

## Жариялау (Vercel)
1. Жаңа жоба: Root Directory = `admin`, Build = `npm run build`, Output = `dist`.
2. Бэкендтің `ALLOWED_ORIGINS` айнымалысына басқару мекенжайын қосу (үтірмен).
3. `vercel.json`: SPA бағыттау, CSP (`connect-src` тек `*.run.app`), `noindex`. Мекенжайды ешкімге жарияламаңыз.
