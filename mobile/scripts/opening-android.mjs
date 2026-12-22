// Android-тың ашылу қабатына керек суреттерді салады: npm run opening:android
// Гүлдің «Күнде ашқандағы сәлемі» (assets/flower/soft_daily.lottie) → жүйенің өз пішімі (AnimatedVectorDrawable). Оны телефон бөлек ағында
// (RenderThread) ойнатады, сондықтан қосымша жүктеліп жатса да гүл қатпайды. Қимылы сол Lottie-дікі: әр кадр есептеліп, артық кадрлар ғана алынады.
// Түстер — src/theme/colors.js. Анимация не түс өзгерсе, осыны бір рет жүргіземіз (modules/medeo-opening/opening-res.test.ts тексереді).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const { logo, fixed } = require('../src/theme/colors.js');
const mark = require('../src/brand/mark.json');

/** Экрандағы өлшемдер, dp: brand/Opening.tsx-тегі OPENING_SIZE, BIG_BOX, BIG_SCALE-пен бірдей */
const SIZE = 170, BIG_BOX = 450, BIG_SCALE = 2.25;
/** Түзу сызықпен жалғағанда рұқсат етілетін ауытқу, 512 торының бірлігімен (0,7 → экранда 0,2 dp, көзге көрінбейді) */
const TOLERANCE = 0.7;
/** Гүл қозғалар алдындағы тыныштық, мс: осы кезде жүйенің ашылу терезесі еріп үлгереді, екі гүл қабаттасып көрінбейді.
 *  Android 12+ (v31) ол терезені қосымшаға тапсырып, кешірек кетіреді */
const LEAD = { '': 150, '-v31': 400 };

/** .lottie — zip: ішінен анимацияның JSON-ын аламыз */
export function readLottie(file) {
  const b = readFileSync(file);
  let p = b.lastIndexOf(Buffer.from('504b0506', 'hex'));
  let n = b.readUInt16LE(p + 10);
  p = b.readUInt32LE(p + 16);
  for (; n > 0; n--) {
    const [method, size, nameLen, extra, comment, at] = [b.readUInt16LE(p + 10), b.readUInt32LE(p + 20), b.readUInt16LE(p + 28), b.readUInt16LE(p + 30), b.readUInt16LE(p + 32), b.readUInt32LE(p + 42)];
    if (b.toString('utf8', p + 46, p + 46 + nameLen).startsWith('animations/')) {
      const from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(from, from + size);
      return JSON.parse((method === 8 ? inflateRawSync(raw) : raw).toString('utf8'));
    }
    p += 46 + nameLen + extra + comment;
  }
  throw new Error(`${file}: анимация табылмады`);
}

const first = (v) => (Array.isArray(v) ? v[0] : v);
/** Lottie-дің уақыт қисығы: x → y (cubic-bezier) */
function ease(o, i, x) {
  if (!o || !i) return x;
  const [x1, y1, x2, y2] = [first(o.x), first(o.y), first(i.x), first(i.y)], at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let lo = 0, hi = 1;
  for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (at(x1, x2, m) < x) lo = m; else hi = m; }
  return at(y1, y2, (lo + hi) / 2);
}
/** Пішіннің f-кадрдағы нүктелері — жазық тізім: M, C, C, … */
const points = ({ v, i, o }) => {
  const out = [...v[0]];
  for (let k = 0; k < v.length; k++) { const n = (k + 1) % v.length; out.push(v[k][0] + o[k][0], v[k][1] + o[k][1], v[n][0] + i[n][0], v[n][1] + i[n][1], ...v[n]); }
  return out;
};
export function shapeAt(ks, f) {
  if (!ks.a) return points(ks.k);
  const K = ks.k;
  if (f <= K[0].t) return points(K[0].s[0]);
  const n = K.findIndex((q, j) => j + 1 < K.length && f < K[j + 1].t);
  if (n < 0) return points((K[K.length - 1].s ?? K[K.length - 2].e)[0]);
  const a = points(K[n].s[0]), b = points((K[n + 1].s ?? K[n].e)[0]);
  const t = K[n].h ? 0 : ease(K[n].o, K[n].i, (f - K[n].t) / (K[n + 1].t - K[n].t));
  return a.map((x, j) => x + (b[j] - x) * t);
}

/** Қимылды ең аз түзу кесіндіге бөлу: аралық кадрлардың бәрі TOLERANCE-тан аспай дәл келсін */
export function segments(frames, tolerance = TOLERANCE) {
  const cuts = [0];
  const fits = (a, b) => {
    for (let f = a + 1; f < b; f++) { const t = (f - a) / (b - a); if (frames[f].some((x, j) => Math.abs(x - (frames[a][j] + (frames[b][j] - frames[a][j]) * t)) > tolerance)) return false; }
    return true;
  };
  for (let a = 0; a < frames.length - 1;) { let b = a + 1; while (b + 1 < frames.length && fits(a, b + 1)) b++; cuts.push(b); a = b; }
  return cuts;
}
const num = (x) => String(Math.round(x * 100) / 100);
const path = (p) => { let s = `M${num(p[0])},${num(p[1])}`; for (let k = 2; k < p.length; k += 6) s += `C${[0, 2, 4].map((q) => `${num(p[k + q])},${num(p[k + q + 1])}`).join(' ')}`; return `${s}Z`; };

export function build() {
  const anim = readLottie(`${root}assets/flower/soft_daily.lottie`), ms = 1000 / anim.fr;
  // Lottie-де жоғарғы қабат бірінші тұрады, Android-та — соңғы
  const parts = [...anim.layers].reverse().map((l, k) => {
    const items = l.shapes.flatMap((s) => (s.ty === 'gr' ? s.it : [s])), sh = items.filter((x) => x.ty === 'sh');
    if (sh.length !== 1) throw new Error('бір қабатта бір ғана пішін күтілді');
    const [r, , b] = items.find((x) => x.ty === 'fl').c.k; // өзегі сары, желектері ақшыл: түсінен танимыз (.lottie-де қабат аттары жоқ)
    const frames = Array.from({ length: anim.op }, (_, f) => shapeAt(sh[0].ks, f));
    return { id: `p${k}`, core: r - b > 0.3, frames, cuts: segments(frames) };
  });
  const color = (p) => `@color/medeo_opening_${p.core ? 'core' : 'petal'}`;
  const vector = (indent) => [
    `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="${SIZE}dp" android:height="${SIZE}dp" android:viewportWidth="${anim.w}" android:viewportHeight="${anim.h}">`,
    ...parts.map((p) => `  <path android:name="${p.id}" android:fillColor="${color(p)}" android:pathData="${path(p.frames[0])}"/>`), '</vector>'].map((l) => indent + l).join('\n');
  const note = '<?xml version="1.0" encoding="utf-8"?>\n<!-- scripts/opening-android.mjs жасайды, қолмен өзгертпеңіз -->\n';
  const targets = (lead) => parts.map((p) => {
    const steps = p.cuts.slice(1).map((b, k) => { const a = p.cuts[k]; return `<objectAnimator android:propertyName="pathData" android:valueType="pathType" android:interpolator="@android:interpolator/linear" android:startOffset="${lead + Math.round(a * ms)}" android:duration="${Math.round(b * ms) - Math.round(a * ms)}" android:valueFrom="${path(p.frames[a])}" android:valueTo="${path(p.frames[b])}"/>`; });
    return `  <target android:name="${p.id}">\n    <aapt:attr name="android:animation">\n      <set android:ordering="together">\n        ${steps.join('\n        ')}\n      </set>\n    </aapt:attr>\n  </target>`;
  });
  const animated = (lead) => `${note}<animated-vector xmlns:android="http://schemas.android.com/apk/res/android" xmlns:aapt="http://schemas.android.com/aapt" android:drawable="@drawable/medeo_opening_still">\n${targets(lead).join('\n')}\n</animated-vector>\n`;

  // Өзегі экран ортасынан қанша ауытқиды (үлкен гүл осы нүктеден тарайды), dp
  const c = (mark.core.match(/-?[\d.]+/g) ?? []).map(Number), mean = (odd) => { const v = c.filter((_, i) => i % 2 === odd); return v.reduce((a, b) => a + b, 0) / v.length; };
  const k = SIZE / mark.box[2], dx = (mean(0) - mark.box[0]) * k, dy = (mean(1) - mark.box[1]) * k;
  const pad = (v) => `${num(Math.abs(2 * v))}dp`; // орталанған қабатты v-ге жылжыту үшін бір жағынан 2v шегіну керек
  const window = [
    `<item android:gravity="center" android:width="@dimen/medeo_opening_big" android:height="@dimen/medeo_opening_big" android:${dx > 0 ? 'left' : 'right'}="${pad(dx)}" android:${dy > 0 ? 'top' : 'bottom'}="${pad(dy)}" android:drawable="@drawable/medeo_opening_big"/>`,
    `<item android:gravity="center" android:width="${SIZE}dp" android:height="${SIZE}dp" android:drawable="@drawable/medeo_opening_still"/>`];
  const colors = (c1) => `${note}<resources>\n${Object.entries(c1).map(([n, v]) => `  <color name="medeo_opening_${n}">${v}</color>`).join('\n')}\n</resources>\n`;
  // Үлкен гүл бүкіл экранды толтырады: өлшемі экранның биіктігі мен еніне қарай (852 × 393 — макет). Жүйенің терезесі де, біздің қабат та осыны оқиды
  const side = (h) => `${note}<resources>\n  <dimen name="medeo_opening_big">${Math.round(BIG_BOX * BIG_SCALE * (h / 852))}dp</dimen>\n</resources>\n`;
  return {
    segments: parts.map((p) => p.cuts.length - 1), parts,
    files: {
      'drawable/medeo_opening_still.xml': note + vector('') + '\n',
      ...Object.fromEntries(Object.entries(LEAD).flatMap(([v, lead]) => [
        [`drawable${v}/medeo_opening_hello.xml`, animated(lead)],
        [`values${v}/medeo_opening_lead.xml`, `${note}<resources>\n  <integer name="medeo_opening_lead">${lead}</integer>\n</resources>\n`],
      ])),
      'drawable/medeo_opening_big.xml': `${note}<bitmap xmlns:android="http://schemas.android.com/apk/res/android" android:src="@drawable/medeo_opening_petals" android:tint="@color/medeo_opening_big" android:gravity="fill"/>\n`,
      // Android 7–11: жүйенің ашылу терезесі (app.plugin.js → Theme.App.SplashScreen). Желектер мен гүл белгішені басқан сәттен-ақ орнында
      'drawable/medeo_opening_window.xml': `${note}<layer-list xmlns:android="http://schemas.android.com/apk/res/android">\n  <item android:drawable="@color/medeo_opening_bg"/>\n  ${window.join('\n  ')}\n</layer-list>\n`,
      'values/medeo_opening.xml': `${note}<resources>\n  <dimen name="medeo_opening_flower">${SIZE}dp</dimen>\n  <dimen name="medeo_opening_dx">${num(dx)}dp</dimen>\n  <dimen name="medeo_opening_dy">${num(dy)}dp</dimen>\n</resources>\n`,
      'values/medeo_opening_colors.xml': colors({ bg: fixed.openDay, petal: logo.petalDay, core: logo.core, big: fixed.openDayBig }),
      'values-night/medeo_opening_colors.xml': colors({ bg: fixed.openNight, petal: logo.petal, core: logo.core, big: fixed.openNightBig }),
      'values/medeo_opening_size.xml': side(740),
      ...Object.fromEntries([760, 800, 840, 880, 920].map((h) => [`values-h${h}dp/medeo_opening_size.xml`, side(h + 20)])),
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const res = `${root}modules/medeo-opening/android/src/main/res/`, out = build();
  for (const [f, text] of Object.entries(out.files)) { mkdirSync(res + f.slice(0, f.indexOf('/')), { recursive: true }); writeFileSync(res + f, text); console.log('✓', f, `${(text.length / 1024).toFixed(0)} КБ`); }
  mkdirSync(`${res}drawable-nodpi`, { recursive: true });
  writeFileSync(`${res}drawable-nodpi/medeo_opening_petals.png`, readFileSync(`${root}assets/images/flower-big.png`));
  console.log('кесінділер:', out.segments.join(' + '));
}
