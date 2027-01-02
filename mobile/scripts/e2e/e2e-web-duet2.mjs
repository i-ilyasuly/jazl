// Duet 2 (27-блок) экрандарының web скриншоттары: 393 және 360 ен, жарық және түнгі тақырып — Figma фреймдерімен көзбен салыстыру үшін.
// Бэкенд: жергілікті (SMS_PROVIDER=test, ALLOWED_ORIGINS=http://localhost:8090), каталог сиді бар (npm run db:seed). Деректер psql арқылы қосылады.
// Экспорт: EXPO_PUBLIC_API_URL=http://localhost:8787 npx expo export -p web --output-dir dist-web
// Іске қосу: DATABASE_URL=postgres://… node scripts/e2e-web-duet2.mjs <скриншот-бумасы> [сценарийлер...]   (мыс.: savings bonus)
// Ескерту: веб — орналасу мен түсті тексереді; шыны, діріл, серіппе, камера — тек құрылғыда.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';

import { setFeatures } from './e2e-features.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'e2e-shots-duet2';
const only = process.argv.slice(3);
const DB = process.env.DATABASE_URL;
if (!DB) { console.error('DATABASE_URL керек'); process.exit(2); }
const root = new URL('../dist-web/', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json' };
const srv = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  for (const t of [p, p + '.html', join(p, 'index.html'), '/index.html']) {
    try { const b = await readFile(join(root, t)); res.writeHead(200, { 'Content-Type': types[extname(t)] ?? 'application/octet-stream' }); return res.end(b); } catch { /* келесі */ }
  }
  res.writeHead(404); res.end();
}).listen(8090);
await mkdir(out, { recursive: true });
const sql = (q) => execFileSync('psql', [DB, '-Atc', q], { encoding: 'utf8' }).trim();
const api = (p, b, tok) => fetch(`http://localhost:8787${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: JSON.stringify(b) }).then((r) => r.json());

// «15-bonus» беті тек features.bonus қосулы кезде ашылады
const restoreFeatures = await setFeatures(sql, { gifts: true, bonus: true, extendPaid: true, extendFree: true });

// ── Аккаунт және деректер (бір рет)
const phone = `705${String(Date.now()).slice(-7)}`;
// Кіру бетінде телефон батырмасы жоқ (Патша, 2026-12-23), тест сервері тек SMS кодын біледі: Telegram беті → «SMS арқылы кіру»
const toPhone = async (p) => { for (const id of ['login-telegram', 'tg-sms']) await p.getByTestId(id).locator('visible=true').first().click(); };
const st0 = await api('/v1/auth/phone/start', { phone: `+7${phone}`, lang: 'kk' });
const v0 = await api('/v1/auth/phone/verify', { phone: `+7${phone}`, code: st0.devCode, client: { platform: 'web', device: 'e2e', appVersion: '1.0.0' } });
const uid = v0.user?.id;
if (!uid) { console.error('аккаунт жасалмады', v0); process.exit(1); }
sql(`update app.users set first_name = 'Айгерім', last_name = 'Нұрланова' where id = '${uid}'`);

/** Пакет + пайдаланулар: [офер, бірлік, қалғаны, мерзімге дейін күн, [[неше ай бұрын, бірлік, төленген сома], ...]] */
function pack(slug, total, left, days, uses = [], ago = 10) {
  const id = sql(`insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status, created_at)
    select '${uid}', id, ${total}, ${left}, price, now() + interval '${days} days', '${days > 0 ? 'active' : 'expired'}', now() - interval '${ago} days' from app.offers where slug = '${slug}' returning id`).split('\n')[0];
  for (const [mAgo, units, amount] of uses) {
    sql(`insert into app.redemptions (pack_id, branch_id, units, amount, created_at) select '${id}', b.id, ${units}, ${amount}, date_trunc('month', now()) - interval '${mAgo} months' + interval '3 days'
      from app.offers f join app.branches b on b.venue_id = f.venue_id where f.slug = '${slug}' limit 1`);
  }
  return id;
}
const seeds = {
  savings() {
    // Ағымдағы ай: латте 5 рет, донер 2, шаш 1; өткен айлар — азырақ
    pack('latte', 12, 2, 20, [[0, 5, 4500], [1, 3, 2700], [2, 2, 1800]]);
    pack('doner', 4, 1, 15, [[0, 2, 3000], [3, 1, 1500]]);
    pack('haircut', 4, 2, 25, [[0, 1, 3000], [4, 1, 3000], [5, 1, 3000]]);
  },
  bonus() {
    const a = pack('latte', 12, 0, -5, [], 40);
    const b = pack('doner', 4, 0, -10, [], 50);
    sql(`insert into app.bonuses (user_id, kind, amount, "left", units, pack_id, venue_id, expires_at, created_at) select '${uid}', 'breakage', 2200, 1600, 2, '${a}', venue_id, now() + interval '12 days', now() - interval '78 days' from app.offers where slug = 'latte'`);
    sql(`insert into app.bonuses (user_id, kind, amount, "left", units, pack_id, venue_id, expires_at, created_at) select '${uid}', 'breakage', 2000, 2000, 1, '${b}', venue_id, now() + interval '70 days', now() - interval '20 days' from app.offers where slug = 'doner'`);
    sql(`insert into app.bonuses (user_id, kind, amount, "left", expires_at, created_at) values ('${uid}', 'manual', 800, 0, now() + interval '40 days', now() - interval '50 days')`);
  },
};

// Сценарийлер: маршрут + қосымша әрекет (мыс. парақ ашу)
const scenarios = [
  { name: '15-savings', seed: 'savings', path: '/savings', scroll: true },
  { name: '15-bonus', seed: 'bonus', path: '/bonus', scroll: true },
  { name: '15-bonus-how', seed: 'bonus', path: '/bonus', act: async (page, tid) => { await tid('bonus-how-more').click(); await page.waitForTimeout(900); } },
].filter((x) => !only.length || only.some((o) => x.name.includes(o)));
for (const s of new Set(scenarios.map((x) => x.seed).filter(Boolean))) seeds[s]();

// API_ONLY=1: браузерсіз — тек деректер жауабын көрсету (браузер жоқ ортада тексеру үшін)
if (process.env.API_ONLY) {
  const tok = v0.session?.accessToken;
  for (const p of (process.env.API_ONLY === '1' ? ['/v1/me/savings?months=6', '/v1/bonus'] : process.env.API_ONLY.split(','))) {
    const r = await fetch(`http://localhost:8787${p}`, { headers: { Authorization: `Bearer ${tok}`, 'Accept-Language': 'kk' } });
    console.log(p, r.status, JSON.stringify(await r.json(), null, 1));
  }
  restoreFeatures(); srv.close(); process.exit(0);
}
const browser = await chromium.launch();
const errs = [];
for (const width of [393, 360]) {
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width, height: 852 }, deviceScaleFactor: 1, colorScheme: scheme, reducedMotion: 'reduce', locale: 'kk-KZ' });
    await ctx.addInitScript(() => { localStorage.setItem('medeo.onboarded', '1'); localStorage.setItem('medeo.lang', 'kk'); localStorage.setItem('medeo.locAsked', '1'); localStorage.setItem('medeo.theme', 'system'); });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(`${width}/${scheme}: ${e}`));
    const tid = (id) => page.getByTestId(id).locator('visible=true').first();
    const nav = async (path) => { await page.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(900); };
    // Кіру (UI арқылы, сол нөмір)
    sql(`update app.otp_codes set created_at = now() - interval '10 minutes' where phone = '+7${phone}'`);
    await page.goto('http://localhost:8090/profile', { waitUntil: 'networkidle' });
    await tid('profile-login').click();
    await toPhone(page);
    await page.getByTestId('phone-input').fill(phone);
    const startResp = page.waitForResponse((r) => r.url().includes('/v1/auth/phone/start'));
    await page.getByTestId('phone-submit').click();
    const sj = await (await startResp).json();
    const good = page.waitForResponse((r) => r.url().includes('/v1/auth/phone/verify'));
    await page.getByTestId('code-input').fill(sj.devCode);
    const gj = await (await good).json();
    if (!gj.ok) { console.error('кіру сәтсіз', width, scheme, gj); continue; }
    await page.waitForTimeout(1200);
    for (const sc of scenarios) {
      await nav(sc.path);
      if (sc.act) await sc.act(page, tid);
      const n = `${out}/${sc.name}-${width}-${scheme}`;
      await page.screenshot({ path: `${n}.png` });
      if (sc.scroll) {
        await page.mouse.move(width / 2, 500); await page.mouse.wheel(0, 700); await page.waitForTimeout(500);
        await page.screenshot({ path: `${n}-b.png` });
      }
      console.log('shot', n);
    }
    await ctx.close();
  }
}
if (errs.length) console.log('ERRORS', errs.slice(0, 8));
await browser.close();
restoreFeatures();
srv.close();
