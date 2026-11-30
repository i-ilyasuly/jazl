// Web-экспорттың скриншоттары (тек орналасуды тексеру үшін; шыны, діріл, серіппе — тек нақты құрылғыда).
// Қолдану: npx expo export -p web --output-dir dist-web && node scripts/web-shots.mjs <шығыс-бума> [маршруттар...]
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';
// Playwright бұл ортада жаһандық орнатылған (CI-де: npx playwright install chromium)
const { chromium } = createRequire(import.meta.url)('playwright');

const out = process.argv[2] ?? 'shots';
const routes = process.argv.slice(3).length ? process.argv.slice(3) : ['/', '/profile', '/playground'];
const root = new URL('../dist-web/', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const srv = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const tries = [p, p + '.html', join(p, 'index.html')];
  for (const t of tries) {
    try { const b = await readFile(join(root, t)); res.writeHead(200, { 'Content-Type': types[extname(t)] ?? 'application/octet-stream' }); return res.end(b); } catch { /* келесі */ }
  }
  res.writeHead(404); res.end();
}).listen(0);
const port = srv.address().port;
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, colorScheme: scheme, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  for (const r of routes) {
    // Ұзын бет (ойын алаңы): ScrollView веб-те ішінен айналады — толық түсіру үшін биік экран
    await page.setViewportSize({ width: 393, height: r === '/playground' ? 3600 : 852 });
    await page.goto(`http://localhost:${port}${r}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    const name = `${r === '/' ? 'home' : r.slice(1).replace(/\//g, '_')}-${scheme}`;
    await page.screenshot({ path: `${out}/${name}.png`, fullPage: false });
    console.log('shot', name);
  }
  if (errs.length) console.log('ERRORS', scheme, errs.slice(0, 5));
  await ctx.close();
}
await browser.close();
srv.close();
