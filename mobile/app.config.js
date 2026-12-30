// app.json + құрастыру кезіндегі құпиялар (репо ашық — кілт файлда сақталмайды).
// GOOGLE_MAPS_API_KEY — Android картасы (react-native-maps → Google Maps SDK). EAS ортасында (eas env) не Secret Manager → ops/eas.sh арқылы.
// Кілт болмаса — Android-та карта беті тізім түрінде ашылады (кілтсіз Google Maps қосымшаны құлатады; 2026-12-01).
// Көлем (Патша, 2026-12-01 №20): әмбебап APK 4 архитектураның нативті кітапханаларын қатар салады (~150 МБ).
// Сынақ APK (preview/development) — тек arm64-v8a (2017+ барлық телефон, P30 lite та); production — екі ARM (x86 тек эмуляторға керек).
// Play Store AAB-ден әр телефонға өз архитектурасын ғана жібереді.
const ARCHS = ['preview', 'development'].includes(process.env.EAS_BUILD_PROFILE ?? '') ? ['arm64-v8a'] : ['armeabi-v7a', 'arm64-v8a'];
const withArchs = (plugins = []) => plugins.map((p) => (Array.isArray(p) && p[0] === 'expo-build-properties' ? [p[0], { ...p[1], android: { ...(p[1]?.android ?? {}), buildArchs: ARCHS } }] : p));

// Түстер — бір жерде: src/theme/colors.js (ашылу экраны, Android белгішесінің фоны, хабарлама түсі)
const { logo, fixed } = require('./src/theme/colors');
const withColors = (plugins = []) => plugins.map((p) => {
  if (!Array.isArray(p)) return p;
  if (p[0] === 'expo-splash-screen') return [p[0], { ...p[1], backgroundColor: fixed.openDay, dark: { ...p[1].dark, backgroundColor: fixed.openNight } }];
  if (p[0] === 'expo-notifications') return [p[0], { ...p[1], color: logo.notification }];
  return p;
});

// Telegram-ның ресми кіруі (src/auth/telegramLogin.ts): BotFather → @Mmedeo_bot → Login Widget берген домен, Android қосымшасы medeo.app тіркелген.
// Растаған соң Telegram осы сілтемемен қосымшаны қайта ашады. Бос болса — бұрынғыдай бот арқылы растау. Құпия емес.
const TG_LOGIN_HOST = 'app2029949726-login.tg.dev';
const tgLinks = TG_LOGIN_HOST ? [{ action: 'VIEW', autoVerify: true, data: [{ scheme: 'https', host: TG_LOGIN_HOST, pathPrefix: '/tglogin' }], category: ['BROWSABLE', 'DEFAULT'] }] : [];

const API_HOST = (() => {
  const raw = process.env.EXPO_PUBLIC_API_URL || 'https://medeo-api-595435045772.europe-west3.run.app';
  try { return new URL(raw).host; } catch { return 'medeo-api-595435045772.europe-west3.run.app'; }
})();
const appLinks = API_HOST ? [{
  action: 'VIEW',
  autoVerify: true,
  data: ['/b/', '/r/pay/', '/app/', '/gift/', '/o/', '/v/'].map((pathPrefix) => ({ scheme: 'https', host: API_HOST, pathPrefix })),
  category: ['BROWSABLE', 'DEFAULT'],
}] : [];

module.exports = ({ config }) => {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  const iosGoogleId = process.env.GOOGLE_IOS_CLIENT_ID?.trim();
  const iosGoogleScheme = iosGoogleId && /^[\w.-]+\.apps\.googleusercontent\.com$/.test(iosGoogleId)
    ? iosGoogleId.split('.').reverse().join('.') : null;
  const domains = [...new Set([
    ...(config.ios?.associatedDomains ?? []),
    ...(API_HOST ? [`applinks:${API_HOST}`] : []),
    ...(TG_LOGIN_HOST ? [`applinks:${TG_LOGIN_HOST}`] : []),
  ])];
  const baseScheme = config.scheme;
  const scheme = iosGoogleScheme
    ? [...new Set([...(Array.isArray(baseScheme) ? baseScheme : baseScheme ? [baseScheme] : []), iosGoogleScheme])]
    : baseScheme;
  return {
    ...config,
    scheme,
    plugins: withColors(withArchs(config.plugins)),
    ios: { ...config.ios, associatedDomains: domains },
    android: { ...config.android, intentFilters: [...(config.android?.intentFilters ?? []), ...tgLinks, ...appLinks], adaptiveIcon: { ...config.android?.adaptiveIcon, backgroundColor: logo.bg }, ...(key ? { config: { ...(config.android?.config ?? {}), googleMaps: { apiKey: key } } } : {}) },
    extra: { ...config.extra, androidMaps: Boolean(key), tgLoginHost: TG_LOGIN_HOST || null, demo: process.env.EXPO_PUBLIC_DEMO === '1' },
  };
};
