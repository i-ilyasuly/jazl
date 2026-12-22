// Android ашылу қабатының суреттері анимация мен түстерге сай ма: сай болмаса — npm run opening:android
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const RES = join(__dirname, 'android', 'src', 'main', 'res');
type Built = { files: Record<string, string>; segments: number[]; error: number };
// Скрипт — ES модуль, сондықтан бөлек node-та жүргіземіз; error — қарапайымдалған қимылдың шын қимылдан ең үлкен ауытқуы (512 торы)
const built = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
  import { build } from ${JSON.stringify(join(ROOT, 'scripts', 'opening-android.mjs'))};
  const o = build(); let error = 0;
  for (const { frames, cuts } of o.parts) for (let k = 1; k < cuts.length; k++) for (let f = cuts[k - 1]; f <= cuts[k]; f++) frames[f].forEach((x, j) => { const a = frames[cuts[k - 1]][j], b = frames[cuts[k]][j]; error = Math.max(error, Math.abs(x - (a + (b - a) * (f - cuts[k - 1]) / (cuts[k] - cuts[k - 1])))); });
  console.log(JSON.stringify({ files: o.files, segments: o.segments, error }));`], { encoding: 'utf8', maxBuffer: 1 << 26 })) as Built;

it('сақталған файлдар қазіргі анимация мен түстерден шыққан', () => {
  for (const [f, text] of Object.entries(built.files)) expect({ f, same: readFileSync(join(RES, f), 'utf8') === text }).toEqual({ f, same: true });
  expect(readFileSync(join(RES, 'drawable-nodpi', 'medeo_opening_petals.png')).equals(readFileSync(join(ROOT, 'assets', 'images', 'flower-big.png')))).toBe(true);
});

it('гүл жеті бөліктен, қимылы Lottie-дікінен көзге көрінерлік ауытқымайды', () => {
  expect(built.segments).toHaveLength(7);
  expect(built.error).toBeLessThanOrEqual(0.7); // 170 dp гүлде 0,23 dp
  expect(built.files['drawable/medeo_opening_still.xml'].match(/medeo_opening_core/g)).toHaveLength(1);
});
