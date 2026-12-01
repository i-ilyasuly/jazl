// app.json + құрастыру кезіндегі құпиялар (репо ашық — кілт файлда сақталмайды).
// GOOGLE_MAPS_API_KEY — Android картасы (react-native-maps → Google Maps SDK). EAS ортасында (eas env) не Secret Manager → ops/eas.sh арқылы.
// Кілт болмаса — Android-та карта беті тізім түрінде ашылады (кілтсіз Google Maps қосымшаны құлатады; 2026-12-01).
module.exports = ({ config }) => {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  return {
    ...config,
    android: { ...config.android, ...(key ? { config: { ...(config.android?.config ?? {}), googleMaps: { apiKey: key } } } : {}) },
    extra: { ...config.extra, androidMaps: Boolean(key), demo: process.env.EXPO_PUBLIC_DEMO === '1' },
  };
};
