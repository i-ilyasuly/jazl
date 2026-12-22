// Белгіше, favicon, ашылу экраны суреттерін қайта салу: npm run brand:assets
// Түстер — src/theme/colors.js, пішін — src/brand/mark.json. Бренд түсі өзгерсе, осыны бір рет жүргіземіз.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const { logo, theme } = require('../src/theme/colors.js');
const mark = JSON.parse(readFileSync(root + 'src/brand/mark.json', 'utf8'));
const { chromium } = require('playwright');

const flower = (x, y, size, petal, core) => `<g transform="translate(${x} ${y}) scale(${size / 2 / mark.radius})">${mark.petals.map((d) => `<path d="${d}" fill="${petal}"/>`).join('')}<circle r="${mark.core}" fill="${core}"/></g>`;
const tile = (s, fill, rx = 0) => `<rect width="${s}" height="${s}" rx="${rx}" fill="${fill}"/>`;

// [файл, өлшем, мазмұн, мөлдір фон]
const FILES = [
  ['icon', 1024, tile(1024, logo.bg) + flower(512, 512, 720, logo.petal, logo.core), false],
  ['icon-dark', 1024, tile(1024, logo.iconDarkBg) + flower(512, 512, 720, logo.petalNight, logo.core), false],
  ['android-icon-background', 512, tile(512, logo.bg), false],
  ['android-icon-foreground', 512, flower(256, 256, 287, logo.petal, logo.core), true],
  ['android-icon-monochrome', 432, flower(216, 216, 242, theme.light.onAccent, theme.light.onAccent), true],
  ['splash-icon', 868, flower(434, 434, 460, logo.petal, logo.core), true],
  ['splash-icon-dark', 868, flower(434, 434, 460, logo.petalNight, logo.coreNight), true],
  ['favicon', 48, tile(48, logo.bg, 11) + flower(24, 24, 40, logo.petal, logo.core), true],
];

const browser = await chromium.launch();
for (const [name, size, body, transparent] of FILES) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0;background:transparent"><svg style="display:block" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${body}</svg>`);
  await page.screenshot({ path: `${root}assets/images/${name}.png`, omitBackground: transparent });
  await page.close();
  console.log('✓', name);
}
await browser.close();
