// Түс тек бір жерде (src/theme/colors.js) тұрады. Бұл тест басқа файлда қолмен жазылған түс пайда болса — құлайды.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const LITERAL = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|\brgba?\(\s*\d|\bhsla?\(\s*\d|(?:fill|stroke|stop-color)="(?:white|black)"/;
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? walk(join(d, x.name)) : [join(d, x.name)]));
/** Түсіндірмелерді алып тастау (ондағы hex — тек анықтама) */
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:"'`\\])\/\/.*$/gm, '$1');

it('src/ ішінде theme-нен басқа жерде hex/rgba жоқ', () => {
  const bad = walk(join(ROOT, 'src'))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.startsWith(join(ROOT, 'src', 'theme')))
    .flatMap((f) => code(readFileSync(f, 'utf8')).split('\n').flatMap((line, i) => (LITERAL.test(line) ? [`${f.slice(ROOT.length + 1)}:${i + 1} ${line.trim().slice(0, 80)}`] : [])));
  expect(bad).toEqual([]);
});

it('app.json-да түс жоқ (app.config.js colors.js-тен береді)', () => {
  expect(readFileSync(join(ROOT, 'app.json'), 'utf8')).not.toMatch(LITERAL);
});

// Жарық режимнің үш қабаты (Патша, 2026-12-26; бұрын керісінше еді): бет сұрғылт → карточка мен ұяшық ақ → оның ішіндегі бөлік қайта сұрғылт.
// Реңктер бір-біріне жақындап кетсе, ұяшықтар мен бөлгіштер фонға сіңіп кетеді — сондықтан айырмасын осы жерде ұстаймыз.
describe('жарық режимнің қабаттары', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS файл
  const { theme } = require('./colors') as { theme: Record<'light' | 'dark', Record<string, string>> };
  const c = theme.light;
  const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

  it('бет, парақ — сұрғылт; ұяшық, карточка — ақ; ішкі бөлік — сұрғылт', () => {
    expect([c.bg, c.dBg, c.sheet]).toEqual(Array(3).fill('#F4F5F9'));
    expect([c.surface, c.dSurface, c.cell, c.fill, c.well, c.banner, c.elevated, c.panel, c.picked, c.paper]).toEqual(Array(10).fill('#FFFFFF'));
    expect(new Set([c.surface2, c.accentSoft, c.inset, c.thumb])).toEqual(new Set([c.surface2]));
  });
  it('қабаттар бір-бірінен бөлінеді: бет — карточка, карточка — ішкі бөлік, қаңқа — екеуінде де', () => {
    expect(ratio(c.dSurface, c.dBg)).toBeGreaterThan(1.08);
    expect(ratio(c.surface2, c.dSurface)).toBeGreaterThan(1.15);
    expect(ratio(c.cellLine, c.dBg)).toBeGreaterThan(1.1);
    for (const under of [c.dBg, c.dSurface]) expect(ratio(c.fillAlt, under)).toBeGreaterThan(1.1);
  });
  it('бөлгіш пен толмаған шкала бетте де, карточкада да көрінеді', () => {
    for (const under of [c.dBg, c.dSurface]) { expect(ratio(c.line, under)).toBeGreaterThan(1.2); expect(ratio(c.off, under)).toBeGreaterThan(1.3); }
  });
  it('жазу үш қабатта да оқылады (≥ 4,5)', () => {
    for (const under of [c.dBg, c.dSurface, c.surface2]) for (const k of ['ink', 'ink2', 'ink3', 'success', 'warning', 'dDanger']) expect(ratio(c[k], under)).toBeGreaterThanOrEqual(4.5);
  });
  it('«Қалай жұмыс істейді?» блогының сызығы мен бос сақинасы екі режимде де фоннан бөлінеді', () => {
    for (const m of ['light', 'dark'] as const) expect(ratio(theme[m].bannerRail, theme[m].banner)).toBeGreaterThan(1.45);
  });
  it('түнгі режимде жаңа атаулар бұрынғы түстермен бірдей — қабаттарды аудару түнді өзгертпейді', () => {
    const d = theme.dark;
    expect([d.picked, d.well, d.rail]).toEqual(Array(3).fill(d.accentSoft));
    expect([d.inset, d.paper]).toEqual([d.dBg, d.dBg]);
    expect(d.fill).toBe(d.surface2);
  });
  // Карточканың әйнек белгілері (Патша, 2026-12-27): үсті ашық, асты қоюлау градиент. Жазу градиенттің ең астыңғы шетінде де толық оқылады (≥ 4,5).
  it.each(['light', 'dark'] as const)('%s: әйнек белгілердің жазуы оқылады, ақ карточкадан бөлінеді', (scheme) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS файл
    const { glassBadge } = require('./colors') as { glassBadge: Record<'light' | 'dark', Record<string, string[]>> };
    const x = theme[scheme];
    for (const [hue, ink] of [['top', 'promoTop'], ['hot', 'hotInk'], ['inst', 'yellowInk'], ['off', 'success'], ['plain', 'ink']]) {
      const [from, to] = glassBadge[scheme][hue];
      expect(ratio(x[ink], from)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(x[ink], to)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(to, x.dSurface)).toBeGreaterThan(1.15);
    }
  });
});
