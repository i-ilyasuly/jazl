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
