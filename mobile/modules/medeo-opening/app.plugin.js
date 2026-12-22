// Android-тың ашылу қабатын қосу (expo prebuild кезінде):
// 1) MainActivity: expo-splash-screen-нің «JS айтқанша ештеңе салма» қақпасының орнына — Opening.install (қабатымыз бірінші кадрдан шығады);
// 2) Theme.App.SplashScreen: Android 7–11-дегі жүйе терезесінің суреті — үлкен желектер мен гүл басынан орнында.
// Бәрі басқа плагиндерден кейін жүреді (finalized), сондықтан ретіне тәуелді емес. Үлгі табылмаса, жинау түсінікті қатемен тоқтайды.
const { withFinalizedMod } = require('expo/config-plugins');
const { readFileSync, readdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const find = (dir, name) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) { const r = find(p, name); if (r) return r; } else if (e.name === name) return p; } return null; };
const edit = (file, from, to) => {
  const s = readFileSync(file, 'utf8');
  if (s.includes(to)) return;
  if (!s.includes(from)) throw new Error(`medeo-opening: ${file} ішінен «${from}» табылмады — expo-splash-screen өзгерген, plugin-ді жаңарту керек`);
  writeFileSync(file, s.replace(from, to));
};

module.exports = (config) => withFinalizedMod(config, ['android', (c) => {
  const main = join(c.modRequest.platformProjectRoot, 'app', 'src', 'main');
  edit(find(join(main, 'java'), 'MainActivity.kt'), 'SplashScreenManager.registerOnActivity(this)', 'medeo.opening.Opening.install(this)');
  edit(join(main, 'res', 'values', 'styles.xml'), '<item name="postSplashScreenTheme">@style/AppTheme</item>', '<item name="postSplashScreenTheme">@style/AppTheme</item>\n    <item name="android:windowBackground">@drawable/medeo_opening_window</item>');
  return c;
}]);
