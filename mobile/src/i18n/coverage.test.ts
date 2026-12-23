// Аударма толықтығы: коддағы әр кириллица мәтін (пайдаланушыға көрінетін) орыс ЖӘНЕ ағылшын сөздігінде болуы тиіс.
// Ағылшын сөздігінде кириллица әрпі болмауы тиіс (тіл атаулары «Қазақша», «Русский» — өз тілінде жазылады), орын таңбалары ({0}) бірдей болуы тиіс.
// Ерекшеліктер: әзірлеушіге арналған қате мәтіндері, өнім/мекеме атаулары (аударылмайды), ойын алаңы (тек әзірлеушіге).
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

import { EN } from './en';
import { RU } from './ru';

const SRC = join(__dirname, '..');
const SKIP_FILES = new Set(['ru.ts', 'playground.tsx', 'flowers.tsx', 'icon-data.ts', 'decor.ts', 'dict.ts']);
const ALLOW = new Set([
  'useAuth: AuthProvider жоқ', 'useT: LangProvider жоқ', 'useTheme: ThemeProvider жоқ', 'useLocation: LocationProvider жоқ', // әзірлеуші қатесі
  'Тойымды', // өнім атауы (мекеме береді, аударылмайды)
  'ҚАЗ', 'РУС', 'Қаз', 'Рус', 'Казахский', 'Орысша', 'Ағылшынша', 'Английский', // тіл парағы: тіл атаулары әр тілде өзінше (Figma 23 «Қосымша тілі», byLang)
]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) && !SKIP_FILES.has(n) ? [p] : [];
  });
}

/** Коддағы пайдаланушыға көрінетін кириллица мәтіндер (түсініктемесіз) */
function codeStrings(): { file: string; s: string }[] {
  const out: { file: string; s: string }[] = [];
  for (const f of files(SRC)) {
    const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) {
      const s = m[1];
      if (/[а-яәғқңөұүһі]/i.test(s) && !ALLOW.has(s)) out.push({ file: f.replace(SRC, ''), s });
    }
  }
  return out;
}
const CYR = /[а-яёәғқңөұүһі]/i;
const holes = (s: string) => new Set(s.match(/\{\d+/g) ?? []);

describe('аударма толық', () => {
  it('коддағы әр қазақша мәтіннің орысшасы бар', () => {
    expect(codeStrings().filter((x) => !(x.s in RU)).map((x) => `${x.file}: ${x.s}`)).toEqual([]);
  });
  it('коддағы әр қазақша мәтіннің ағылшыншасы бар', () => {
    expect(codeStrings().filter((x) => !(x.s in EN)).map((x) => `${x.file}: ${x.s}`)).toEqual([]);
  });
  it('ағылшын сөздігі орыс сөздігімен бірдей кілттерді қамтиды', () => {
    expect(Object.keys(RU).filter((k) => !(k in EN))).toEqual([]);
  });
  it('ағылшын сөздігінде кириллица әрпі жоқ (тіл атауларынан басқа)', () => {
    const own = new Set(['Қазақша', 'Русский']);
    expect(Object.entries(EN).filter(([, v]) => CYR.test(v) && !own.has(v)).map(([k, v]) => `${k} → ${v}`)).toEqual([]);
  });
  it('ағылшынша мәтінде орын таңбалары ({0}, {1}) дұрыс: қазақшада бар, орысшадағының бәрі бар', () => {
    // Қазақша жалғауға арналған таңба (мыс. «{0}-{1} QR-ы»: {1} — ілік жалғауы) аудармада түсіп қалуы мүмкін
    const bad = Object.entries(EN).filter(([k, v]) => {
      const kk = holes(k.split('|ctx:')[0]), en = holes(v), ru = holes(RU[k] ?? '');
      return [...en].some((h) => !kk.has(h)) || [...ru].some((h) => !en.has(h));
    });
    expect(bad.map(([k, v]) => `${k} → ${v}`)).toEqual([]);
  });
  it('ағылшынша көпше түрі екі түрлі: {0|one|other}', () => {
    const bad = Object.values(EN).flatMap((v) => [...v.matchAll(/\{\d+\|([^}]*)\}/g)].filter((m) => m[1].split('|').length !== 2).map(() => v));
    expect(bad).toEqual([]);
  });
});
