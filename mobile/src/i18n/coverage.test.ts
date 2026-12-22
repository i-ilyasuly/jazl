// Аударма толықтығы: коддағы әр кириллица мәтін (пайдаланушыға көрінетін) орыс сөздігінде болуы тиіс.
// Ерекшеліктер: әзірлеушіге арналған қате мәтіндері, өнім/мекеме атаулары (аударылмайды), ойын алаңы (тек әзірлеушіге).
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

import { RU } from './ru';

const SRC = join(__dirname, '..');
const SKIP_FILES = new Set(['ru.ts', 'playground.tsx', 'flowers.tsx', 'icon-data.ts', 'decor.ts', 'dict.ts']);
const ALLOW = new Set([
  'useAuth: AuthProvider жоқ', 'useT: LangProvider жоқ', 'useTheme: ThemeProvider жоқ', 'useLocation: LocationProvider жоқ', // әзірлеуші қатесі
  'Тойымды', // өнім атауы (мекеме береді, аударылмайды)
  'ҚАЗ', 'РУС', 'Қаз', 'Рус', 'Казахский', 'Орысша', // тіл парағы: тіл атаулары екі тілде де бірдей жазылады (Figma 23 «Қосымша тілі»)
]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) && !SKIP_FILES.has(n) ? [p] : [];
  });
}

describe('орыс аудармасы толық', () => {
  it('коддағы әр қазақша мәтіннің орысшасы бар', () => {
    const missing: string[] = [];
    for (const f of files(SRC)) {
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
      for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) {
        const s = m[1];
        if (/[а-яәғқңөұүһі]/i.test(s) && !(s in RU) && !ALLOW.has(s)) missing.push(`${f.replace(SRC, '')}: ${s}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
