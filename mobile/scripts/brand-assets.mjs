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

// size — гүлді қоршаған шеңбердің диаметрі
/** Үлкен гүл суретінің қабырғасы, mark.json бірлігімен (brand/Opening.tsx-те де осы сан) */
const BIG_BOX = 450;
const flower = (x, y, size, petal, core, s = size / 2 / mark.radius) => `<g transform="translate(${x} ${y}) scale(${s})">${mark.petals.map((d) => `<path d="${d}" fill="${petal}"/>`).join('')}<path d="${mark.core}" fill="${core}"/></g>`;
const tile = (s, fill, rx = 0) => `<rect width="${s}" height="${s}" rx="${rx}" fill="${fill}"/>`;
// Ашылу экраны: «Күнде ашқандағы сәлем» анимациясы дәл осы гүлден басталады (brand/Opening.tsx, OPENING_SIZE = 170 → 217-лік суретте 680/868)
const [bx, by, box] = mark.box, k = 680 / box;
const splash = (petal) => flower(434 - bx * k, 434 - by * k, 0, petal, logo.core, k);
// Б2 «Гүл ішіндегі гүл» (Патша таңдады, 2026-12-22): артында сол гүлдің үлкені, өзегі бір жерде, жарты желекке (31°) бұрылған — желектері біздікінің арасынан көрінеді
const heart = (mark.core.match(/-?[\d.]+/g) ?? []).map(Number).reduce((a, v, i) => { a[i % 2] += v; a[2] += 0.5; return a; }, [0, 0, 0]);
const [hx, hy] = [heart[0] / heart[2], heart[1] / heart[2]];
const petals = (x, y, s, fill) => `<g transform="translate(${x} ${y}) rotate(31) scale(${s}) translate(${-hx} ${-hy})">${mark.petals.map((d) => `<path d="${d}" fill="${fill}"/>`).join('')}</g>`;
/** Кіші гүлдің (x, y — шеңберінің ортасы, size — диаметрі) артындағы үлкені: 2,55 есе */
const behind = (x, y, size, k0 = size / 2 / mark.radius) => petals(x + hx * k0, y + hy * k0, k0 * 2.55, logo.big);
// Ашылу бетіндегі үлкен гүл: өзегі суреттің дәл ортасында, түсін қосымша береді (tintColor). Желектері — mark.between: логотиптің 3D үлгісінен
// есептелген, гүл өз жазықтығында жарты желекке бұрылып, логотиптің дәл қисаюымен қаралады (Патша, 2026-12-23: «логотиптегі ракурстағыдай
// орналаспаған, тіке қарап тұр» — бұрын дайын сурет бұрылатын да, қисаюы бірге бұрылып кететін)
const big = `<g transform="translate(400 400) scale(${800 / BIG_BOX}) translate(${-hx} ${-hy})">${mark.between.map((d) => `<path d="${d}" fill="#fff"/>`).join('')}</g>`;

// [файл, өлшем, мазмұн, мөлдір фон]. Белгі екі тақырыпта да бірдей: қара фон, ақшыл желек
const FILES = [
  ['icon', 1024, tile(1024, logo.bg) + behind(512, 512, 764) + flower(512, 512, 764, logo.petal, logo.core), false],
  ['icon-dark', 1024, tile(1024, logo.bg) + behind(512, 512, 764) + flower(512, 512, 764, logo.petal, logo.core), false],
  ['android-icon-background', 512, tile(512, logo.bg) + behind(256, 256, 292), false], // алдыңғы қабаттағы гүлмен өзегі бір жерде
  ['android-icon-foreground', 512, flower(256, 256, 292, logo.petal, logo.core), true],
  ['android-icon-monochrome', 432, flower(216, 216, 246, theme.light.onAccent, theme.light.onAccent), true],
  ['splash-icon', 868, splash(logo.petalDay), true],
  ['splash-icon-dark', 868, splash(logo.petal), true],
  ['flower-big', 800, big, true],
  ['favicon', 48, `<clipPath id="r"><rect width="48" height="48" rx="11"/></clipPath><g clip-path="url(#r)">${tile(48, logo.bg)}${behind(24, 24, 38)}</g>` + flower(24, 24, 38, logo.petal, logo.core), true],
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
