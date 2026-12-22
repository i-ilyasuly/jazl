// APK салмағы: expo-router-дың қосымша (optional) тәуелділіктері — @expo/ui (Jetpack Compose) мен expo-symbols (Material Symbols шрифті ≈1 МБ).
// Біз олардың мүмкіндіктерін (NativeTabs, SF/Material белгілері) қолданбаймыз: JS бандлге кірмейді (бос модуль), нативті жағы — package.json → expo.autolinking.exclude.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const SKIP = /^(@expo\/ui|expo-symbols)(\/|$)/;
// «Гүл» сахналары — dotLottie (сығылған анимация, assets/flower): нативті ойнатқыш файлдың өзін оқиды
config.resolver.assetExts.push('lottie');
const base = config.resolver.resolveRequest;
config.resolver.resolveRequest = (ctx, name, platform) => {
  if (SKIP.test(name)) return { type: 'empty' };
  return base ? base(ctx, name, platform) : ctx.resolveRequest(ctx, name, platform);
};

module.exports = config;
