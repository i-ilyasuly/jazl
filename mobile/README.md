# Medeo — нативті қосымша (клиент)

Expo SDK 58 · React Native 0.88 · Expo Router · TypeScript strict · Reanimated 4.
Дизайн: Figma «Medeo — мобильді қосымша» (01–23 беттер, KZ + RU). Жоспар: Drive «32. Нативті қосымша (Expo) — кезеңдер жоспары».

## Құрылым

| Бума | Мазмұны |
|---|---|
| `src/app/` | Экрандар (Expo Router). `(tabs)` — Басты, Карта, Пакеттерім, Профиль; `scanner`; `playground` — дизайн жүйесінің ойын алаңы |
| `src/theme/` | Токендер (түс — Figma «Medeo / Түстер», қаріп Inter, бұрыш, аралық, қозғалыс), тақырып (жүйе / жарық / қараңғы) |
| `src/ui/` | UI жиынтығы: Text, Icon, Pressable, Button, Card, List, Segmented, Chip, Field, Sheet, Toast, Skeleton, Glass, TabBar |
| `src/i18n/` | Қазақша (кілт) → орысша сөздік, көпше түр; `figma-glossary.ru.json` — Figma RU экрандарының терминдері |
| `src/api/` | API клиенті: нұсқа тақырыптары, 426, Bearer, бір мезгілде бір refresh, SecureStore |
| `scripts/web-shots.mjs` | Web-экспорт скриншоттары (393×852, жарық/қараңғы) — тек орналасуды тексеру |
| `scripts/e2e-web.mjs` | 1-кезең e2e: сәлемдесу → кіру → код → профиль → шығу (жергілікті бэкенд, SMS_PROVIDER=test) |
| `scripts/e2e-web-2.mjs` | 2-кезең e2e: басты бет (қонақ / пакеті бар), іздеу (санатпен), сұрыптау, ♥, карта (DATABASE_URL — пакет қосу үшін) |
| `scripts/e2e-web-5.mjs` | 5–6-кезең e2e: Профиль және ішкі беттері, тіл/қала/тақырып, PIN, хабарландырулар, сыйлық (G1→G2→G3), чек, аккаунтты жою |
| `eas.json` | EAS жинау профильдері (development / preview / production). `eas init` — Патшаның Expo аккаунтымен, projectId app.json-ға жазылады |
| `.maestro/` | Құрылғыдағы e2e (Maestro): сәлемдесу → қонақ → ұсыныс, профиль тілі/тақырыбы, «басып ұстап растау», телефонмен кіру. `maestro test .maestro/` — эмулятор/құрылғыда (бұл ортада іске қосылмайды) |

## Командалар

```bash
npm ci
npm run typecheck && npx expo lint && npm test
npx expo export --platform ios --platform android --output-dir dist-check   # нативті бандлдар жинала ма
MEDEO_API_URL=http://localhost:8787 npm run test:live                       # нақты бэкендке қарсы (SMS_PROVIDER=test)
npx expo export -p web --output-dir dist-web && node scripts/web-shots.mjs <бума> /profile /playground
EXPO_PUBLIC_API_URL=http://<компьютер-IP>:8787 npx expo start               # әзірлеу (құрылғыда — development build)
```

## Ережелер

- Түс, өлшем, бұрыш — тек токендерден (`theme/tokens.ts`); компонентте hex жазбаймыз. Жаңа түс керек болса — токенге атымен қосамыз.
- Әр мәтін `t('қазақша')` арқылы; орысшасы `i18n/ru.ts`-ке (терминдер глоссарийдегідей).
- Анимация экранмен бірге жазылады: `motion` токендері, Reduce Motion — тек мөлдірлік. Reanimated мәндері `.get()` / `.set()` арқылы (React Compiler).
- Құпиялар (refresh токен) тек SecureStore-да. Кілттер, токендер репоға жазылмайды.
- Web-скриншот — тек орналасу. Шыны, діріл, серіппе, камера, SecureStore — нақты құрылғыда тексеріледі.
