// 2-кезеңнің web e2e тексерісі (Playwright, 393×852): басты бет (қонақ / пакеті бар), іздеу (санатпен), сұрыптау, таңдаулылар, карта.
// Бэкенд: жергілікті (SMS_PROVIDER=test, ALLOWED_ORIGINS=http://localhost:8090), каталог сиді бар (backend/seed). Пакет — psql арқылы қосылады
// (DATABASE_URL ортада болуы керек). Экспорт: EXPO_PUBLIC_API_URL=http://localhost:8787 npx expo export -p web --output-dir dist-web
// Іске қосу: DATABASE_URL=postgres://… node scripts/e2e-web-2.mjs <скриншот-бумасы>
// Ескерту: веб — орналасу мен логиканы тексереді. Нағыз карта, геолокация, діріл, шыны — тек құрылғыда.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';

import { setFeatures } from './e2e-features.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'e2e-shots-2';
const DB = process.env.DATABASE_URL;
if (!DB) { console.error('DATABASE_URL керек (пакет қосу үшін)'); process.exit(2); }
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

// Алғашқы нұсқаның күйі: қосымша мүмкіндіктер өшірулі (сыйлау, бонус, ұзарту). Қосулы күйі — e2e-web-5
const restoreFeatures = await setFeatures(sql, {});

const browser = await chromium.launch();
let failures = 0;
const vis = (loc) => loc.locator('visible=true').first().waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false);
const ok = (cond, msg) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) failures++; };
const catalog = await (await fetch('http://localhost:8787/v1/catalog')).json();
const active = catalog.offers.filter((o) => o.status === 'active');
const nFood = active.filter((o) => o.kind === 'food').length;

// Кіру бетінде телефон батырмасы жоқ (Патша, 2026-12-23), тест сервері тек SMS кодын біледі: Telegram беті → «SMS арқылы кіру»
const toPhone = async (p) => { for (const id of ['login-telegram', 'tg-sms']) await p.getByTestId(id).locator('visible=true').first().click(); };
async function run({ scheme, lang, full }) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, colorScheme: scheme, reducedMotion: 'reduce', locale: lang === 'ru' ? 'ru-RU' : 'kk-KZ' });
  await ctx.addInitScript((l) => { localStorage.setItem('medeo.onboarded', '1'); localStorage.setItem('medeo.lang', l); localStorage.setItem('medeo.locAsked', '1'); }, lang);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  const tag = `${lang}-${scheme}`;
  const T = (kk, ru) => (lang === 'ru' ? ru : kk);
  const shot = async (n) => { await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${n}-${tag}.png` }); };

  // ── Басты бет: қонақ — бір ғана нұсқа (Figma 02 «1»), сақиналарсыз; «Қалай жұмыс істейді» мен Дүкен жоқ
  await page.goto('http://localhost:8090/', { waitUntil: 'networkidle' });
  ok(await vis(page.getByTestId('banner-save')), `[${tag}] қонақ: ауыспалы жарнама`);
  ok(!(await page.getByTestId('week-offer').count()), `[${tag}] қонақ: «Апта ұсынысы» жоқ (Патша, 2026-11-30)`);
  ok(!(await page.locator('[data-testid^="ring-"]').count()), `[${tag}] қонақ: пакет сақиналары жоқ`);
  ok(!(await page.getByTestId('how-it-works').count()) && !(await page.getByText(T('Дүкенде', 'В магазине')).count()), `[${tag}] «Қалай жұмыс істейді» мен «Дүкенде» жоқ`);
  ok(((await page.getByTestId('cat-food').locator('visible=true').first().getAttribute('aria-label')) ?? '').includes(String(nFood)), `[${tag}] Тағам санатында ${nFood} ұсыныс (каталогпен бірдей)`);
  await shot('02-1-home-guest');
  // басты беттегі барлық ұсыныстар (төмен жылжыған сайын жүктеледі)
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 3000); await page.waitForTimeout(250); }
  ok(await page.locator('[data-testid^="offer-"]').count() >= active.length, `[${tag}] басты бетте барлық ${active.length} ұсыныс`);
  // «Ұсыныстар» қасындағы сүзгі белгішесі → парақ → «Бағасы төмен» → Көрсету: ең арзаны бірінші (Патша 2026-12-11)
  await page.goto('http://localhost:8090/', { waitUntil: 'networkidle' });
  await page.getByTestId('home-sort').locator('visible=true').first().click();
  await page.getByTestId('sort-cheap').locator('visible=true').first().click();
  await page.getByTestId('sort-apply').locator('visible=true').first().click();
  await page.waitForTimeout(500);
  const cheapAll = [...active].sort((a, b) => a.price - b.price)[0];
  ok((await page.locator('[data-testid^="offer-"]').locator('visible=true').first().getAttribute('data-testid')) === `offer-${cheapAll.slug}`, `[${tag}] басты бет «Бағасы төмен» — ең арзаны бірінші (${cheapAll.slug})`);
  // санат → іздеу (Тағам сүзгісімен)
  await page.goto('http://localhost:8090/', { waitUntil: 'networkidle' });
  await page.getByTestId('cat-food').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('category')) && (await page.getByTestId('category').locator('[data-testid^="offer-"][role="button"]').count()) >= Math.min(nFood, 5), `[${tag}] Тағам ұяшығы → санат беті (mini app логикасы), ұсыныстар`);
  await page.getByTestId('sub-донер').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('category').getByTestId('offer-doner')), `[${tag}] санат: «Донер» ішкі санаты сүзеді`);
  await page.getByTestId('cat-filter').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('cat-filter-sheet')), `[${tag}] санат: «Сүзгі» парағы`);
  await shot('cat-food');
  await page.goto('http://localhost:8090/search?kind=food', { waitUntil: 'networkidle' });
  ok(await vis(page.getByTestId('search-count').getByText(T(`${nFood} ұсыныс`, `${nFood} предложени`), { exact: false })), `[${tag}] іздеу Тағам сүзгісімен, ${nFood} ұсыныс`);
  await shot('14-kind-food');
  if (!full) { if (errs.length) { console.log('ERRORS', errs.slice(0, 3)); failures++; } await ctx.close(); return; }
  await page.getByTestId('search-sort-cheap').locator('visible=true').first().click();
  const cheapest = [...active].filter((o) => o.kind === 'food').sort((a, b) => a.price - b.price)[0];
  const firstCard = page.locator('[data-testid^="offer-"]').locator('visible=true').first();
  ok((await firstCard.getAttribute('data-testid')) === `offer-${cheapest.slug}`, `[${tag}] «Бағасы төмен» — ең арзан тағам бірінші (${cheapest.slug})`);
  await page.getByTestId('search-kind').locator('visible=true').first().click();
  ok(await vis(page.getByText(T('Танымал', 'Популярное'))), `[${tag}] санат сүзгісі алынды → бастапқы іздеу беті`);

  // ── Іздеу: пакет атауы, нәтиже жоқ, сұрыптау парағы
  await page.goto('http://localhost:8090/search', { waitUntil: 'networkidle' });
  await page.getByTestId('search-input').fill('ТОЙЫМДЫ');
  ok(await vis(page.getByTestId('offer-doner')), `[${tag}] іздеу «ТОЙЫМДЫ» → Тойымды (пакет атауы, регистрсіз)`);
  await page.getByTestId('search-input').fill('матча латте xyz');
  ok(await vis(page.getByText(T('Ештеңе табылмады', 'Ничего не найдено'))), `[${tag}] нәтиже жоқ (14-D)`);
  await shot('14-D');
  await page.getByTestId('search-input').fill('кофе');
  await page.getByTestId('search-sort-relevance').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('sort-sheet')), `[${tag}] сұрыптау парағы (14-E)`);
  await page.getByTestId('sort-cheap').locator('visible=true').first().click();
  await page.getByTestId('sort-apply').locator('visible=true').first().click();
  await page.waitForTimeout(400);
  ok(await vis(page.getByTestId('search-sort-cheap')), `[${tag}] «Бағасы төмен» таңдалды`);
  await page.getByTestId('search-cancel').locator('visible=true').first().click();

  // ── Таңдаулылар: қонақ → кіру беті (іздеу нәтижесіндегі ♥)
  await page.goto('http://localhost:8090/search', { waitUntil: 'networkidle' });
  await page.getByTestId('search-input').fill('тойымды');
  await page.getByTestId('fav-doner').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('login-telegram')), `[${tag}] қонақ ♥ басты → кіру беті`);

  // ── Кіру (телефон, тест коды) → пакет қосамыз → басты бет «пакеті бар»
  await toPhone(page);
  const phone = `702${String(Date.now()).slice(-7)}`;
  await page.getByTestId('phone-input').fill(phone);
  const startResp = page.waitForResponse((r) => r.url().includes('/v1/auth/phone/start'));
  await page.getByTestId('phone-submit').click();
  const sj = await (await startResp).json();
  const good = page.waitForResponse((r) => r.url().includes('/v1/auth/phone/verify'));
  await page.getByTestId('code-input').fill(sj.devCode);
  const gj = await (await good).json();
  ok(gj.ok === true, `[${tag}] кірді`);
  await page.waitForTimeout(900);
  const uid = gj.user.id;
  ok(await vis(page.getByTestId('search-input')), `[${tag}] кіргеннен кейін — іздеу бетіне оралды`);
  sql(`insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status) select '${uid}', id, 4, 1, price, now() + interval '2 days', 'active' from app.offers where slug = 'haircut'`);
  sql(`insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status) select '${uid}', id, 12, 8, price, now() + interval '21 days', 'active' from app.offers where slug = 'latte'`);
  // ♥ кіргеннен кейін (вебте сессия жадта — бетті қайта жүктемей, қосымша ішінде жүреміз)
  const favResp = page.waitForResponse((r) => r.url().includes('/v1/offers/doner/favorite'));
  await page.getByTestId('fav-doner').locator('visible=true').first().click();
  ok((await favResp).ok(), `[${tag}] ♥ сақталды (POST /favorite)`);
  const favs = await page.evaluate(async (tok) => (await (await fetch('http://localhost:8787/v1/favorites', { headers: { Authorization: `Bearer ${tok}` } })).json()).items.map((x) => x.slug), gj.session.accessToken);
  ok(favs.includes('doner'), `[${tag}] таңдаулыларда бар (GET /v1/favorites)`);

  // «Бізге ұсыныңыз» (кірген соң): атауы іздеу оқиғасы ретінде сақталады (Басқару → «нені таппайды»)
  await page.getByTestId('search-input').fill('матча латте xyz');
  await page.getByTestId('suggest-open').locator('visible=true').first().click();
  const venueName = `E2E Кофейня ${Date.now() % 100000}`;
  await page.getByTestId('suggest-input').locator('visible=true').first().fill(venueName);
  const evResp = page.waitForResponse((r) => r.url().includes('/v1/events'));
  await page.getByTestId('suggest-send').locator('visible=true').first().click();
  ok((await evResp).ok() && sql(`select count(*) from app.client_events where kind = 'search' and ref = '${venueName}' and meta->>'via' = 'suggest'`) === '1', `[${tag}] «Бізге ұсыныңыз» — сақталды`);
  await page.getByTestId('search-cancel').locator('visible=true').first().click();
  await page.waitForTimeout(400);

  await page.getByRole('tab', { name: T('Таңдаулы', 'Избранное') }).click();
  await page.waitForTimeout(500);
  await page.getByRole('tab', { name: T('Басты', 'Главная') }).click();
  await page.waitForTimeout(1200);
  ok(await vis(page.locator('[data-testid^="ring-"]')), `[${tag}] пакеті бар: сақиналар`);
  // Duet (27-блок · 04): басты беттегі сақина астында «2 күн қалды» (леп белгісіз, сары түспен)
  ok(await vis(page.getByText(T('2 күн қалды', 'Осталось 2 дня')).first()), `[${tag}] мерзімі жақын пакет — «2 күн қалды»`);
  ok(await vis(page.getByTestId('banner-save')), `[${tag}] ауыспалы жарнама`);

  await shot('02-1-home-packs');
  // ── 3-кезең: ұсыныс беті → төлем парағы → «Пакет сіздікі!»
  // Пакеті жоқ ұсыныс (донер): тізім реті базадағы сатылым санына қарай өзгереді, ал пакеті бар ұсыныста «Төлеу» емес, «Қолдану» тұрады
  await page.locator('[data-testid="offer-doner"]').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('offer-pay')), `[${tag}] ұсыныс беті ашылды («Төлеу» батырмасы)`);
  ok(await vis(page.getByTestId('offer-terms')), `[${tag}] «Пакет шарттары» блогы`);
  ok(!(await page.getByTestId('offer-gift').count()), `[${tag}] «Сыйлау» батырмасы жоқ (features.gifts өшірулі)`);
  await page.getByTestId('offer-pay').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('buy-sheet')), `[${tag}] төлем парағы ашылды`);
  ok(!(await page.getByText(T('Сынақ режимі · ақша алынбайды', 'Тестовый режим · деньги не списываются')).count()), `[${tag}] сынақ/ескерту жазуы жоқ`);
  // features өшірулі: бонус жолы жоқ, «Төлеу» үстінде мерзім ережесі тұр
  ok(!(await page.getByTestId('pay-bonus').count()) && !(await page.getByTestId('buy-sheet').getByText(T('Medeo бонусы', 'Бонус Medeo'), { exact: true }).count()), `[${tag}] Medeo бонусы жолы жоқ (features.bonus өшірулі)`);
  ok(await vis(page.getByTestId('pay-term').getByText(T('қалғаны жаңа пакетке көшеді', 'остаток перейдёт в новый пакет'), { exact: false })), `[${tag}] «Төлеу» үстінде: мерзімі, көшуі, күюі`);
  await page.waitForTimeout(500);
  await shot('08-pay-sheet');
  // Kaspi: нөмір → «Шот жіберу» → шот күтілуде (3 қадам) → «Пакет сіздікі!»
  await page.getByTestId('pay-submit').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('kaspi-phone')), `[${tag}] Kaspi: шот жіберілетін нөмір беті`);
  await page.getByTestId('kaspi-input').locator('visible=true').first().fill('7011234512');
  const buyResp = page.waitForResponse((r) => r.url().includes('/v1/purchases'));
  await page.getByTestId('kaspi-send').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('kaspi-wait')), `[${tag}] Kaspi: «Kaspi.kz қосымшасын ашыңыз» (3 қадам)`);
  const bj = await (await buyResp).json();
  ok(bj.status === 'paid', `[${tag}] сатып алу өтті (${bj.status})`);
  // Duet 2 · 26: төлем парағының ішінде «Төленді · N ₸» → «Кассада қазір қолдану» / «Кейін»
  ok(await vis(page.getByTestId('pay-paid')) && /^(Төленді|Оплачено)/.test((await page.getByTestId('pay-paid-title').locator('visible=true').first().textContent()) ?? ''), `[${tag}] «Төленді · N ₸» (төлем парағының ішінде)`);
  ok(await vis(page.getByTestId('pay-paid-use')) && await vis(page.getByTestId('pay-paid-later')), `[${tag}] «Кассада қазір қолдану» және «Кейін»`);
  await shot('08-pay-paid');
  await page.getByTestId('pay-paid-later').locator('visible=true').first().click();
  await page.waitForTimeout(600);
  ok(!(await page.getByTestId('buy-sheet').locator('visible=true').count()), `[${tag}] «Кейін» → парақ жабылды, ұсыныс беті қалды`);
  // ── Мекеме беті және «Хабарла» (рұқсат парағы → жазылу серверде)
  const vSlug = await page.evaluate(() => location.pathname.split('/').pop());
  const offerVenue = catalog.offers.find((o) => o.slug === vSlug)?.venueSlug;
  const vName = catalog.venues.find((v) => v.slug === offerVenue)?.name;
  ok(await vis(page.getByTestId('offer-venue').getByText(vName, { exact: false })), `[${tag}] «Орын» картасында мекеме атауы (${vName})`);
  await page.getByTestId('offer-venue-open').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('venue')), `[${tag}] мекеме беті ашылды (${offerVenue})`);
  await page.getByTestId('venue-follow').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('follow-ask')), `[${tag}] «Хабарла» → рұқсат парағы (A1)`);
  const fResp = page.waitForResponse((r) => r.url().includes(`/v1/venues/${offerVenue}/follow`));
  await page.getByTestId('follow-allow').locator('visible=true').first().click();
  ok((await fResp).ok(), `[${tag}] жазылу сақталды`);
  ok(await vis(page.getByText(T('Қосулы', 'Включено'))), `[${tag}] «Қосулы» күйі (A2)`);

  // ── 4-кезең: Пакеттерім → пакет беті; сканер (QR → растау → «Төленді!»); тапсырыс → билет; жоспар → бас тарту
  sql(`update app.branches set is_247 = true, closed_until = null`);
  sql(`update app.venues set accepts_preorder = true`);
  sql(`insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status) select '${uid}', id, 4, 3, price, now() + interval '20 days', 'active' from app.offers where slug = 'doner'`);
  const latteId = sql(`select p.id from app.packs p join app.offers o on o.id = p.offer_id where p.user_id = '${uid}' and o.slug = 'latte' limit 1`);
  const donerId = sql(`select p.id from app.packs p join app.offers o on o.id = p.offer_id where p.user_id = '${uid}' and o.slug = 'doner' and p.units_total = 4 order by p.created_at desc limit 1`);
  const hairId = sql(`select p.id from app.packs p join app.offers o on o.id = p.offer_id where p.user_id = '${uid}' and o.slug = 'haircut' limit 1`);
  const nav = async (path) => { await page.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(700); };
  await nav('/packs');
  ok(await vis(page.getByTestId(`pack-${latteId}`)), `[${tag}] Пакеттерім: латте пакеті көрінеді`);
  ok(await vis(page.getByTestId(`pack-${hairId}`)) && await vis(page.getByText(T('2 күн қалды', 'Осталось 2 дня')).first()), `[${tag}] мерзімі жақын пакет — «2 күн қалды»`);
  await shot('05-A-packs');
  // Карточканың жоғарғы сол жағын басамыз: орысшада «Использование» батырмасы ұзын, ортаны басса сканер ашылады
  await page.getByTestId(`pack-${latteId}`).locator('visible=true').first().click({ position: { x: 24, y: 24 } });
  ok(await vis(page.getByTestId('pack-main')) && ((await page.getByTestId('pack-left').locator('visible=true').first().getAttribute('aria-label')) ?? '').includes('8 / 12'), `[${tag}] пакет беті: «8 / 12»`);
  await shot('11-A-pack');
  // Сканер: сынақ режиміндегі динамикалық QR (кассир 1 стақан енгізді)
  const latteBranch = sql(`select b.id from app.branches b join app.offers o on o.venue_id = b.venue_id where o.slug = 'latte' order by b.created_at limit 1`);
  const qr = await page.evaluate(async ([br, tok]) => (await (await fetch('http://localhost:8787/dev/qr', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${tok}` }, body: JSON.stringify({ branchId: br, units: 1 }) })).json()).payload, [latteBranch, gj.session.accessToken]);
  ok(typeof qr === 'string' && qr.length > 10, `[${tag}] сынақ QR жасалды`);
  await nav(`/scanner?pack=${latteId}&qr=${encodeURIComponent(qr)}`);
  ok(await vis(page.getByTestId('scan-confirm')), `[${tag}] сканер: растау парағы (мекеме, кассир енгізгені, қалады)`);
  await shot('07-confirm');
  const rdResp = page.waitForResponse((r) => r.url().includes('/v1/redeem'));
  await page.getByTestId('scan-ok').locator('visible=true').first().click();
  ok((await rdResp).ok() && await vis(page.getByTestId('scan-paid')), `[${tag}] «Төленді!» экраны`);
  await shot('07-paid');
  ok(sql(`select units_left from app.packs where id = '${latteId}'`) === '7', `[${tag}] серверде бірлік шегерілді (8 → 7)`);
  // Duet 2 · 10 v2-c: «Кассирге көрсетіңіз» тірі сағаты «Дайын!» экранының өзінде (бөлек экран жоқ)
  const clk = page.getByTestId('scan-clock').locator('visible=true').first();
  const t0 = await vis(page.getByTestId('scan-proof')) ? await clk.textContent() : null;
  await page.waitForTimeout(1300);
  ok(t0 && /^\d\d:\d\d:\d\d$/.test(t0) && (await clk.textContent()) !== t0, `[${tag}] «Кассирге көрсетіңіз»: сағат тірі жүріп тұр (${t0})`);
  await page.getByTestId('paid-done').locator('visible=true').first().click();
  // Тапсырыс (қазір) → билет
  await nav(`/order/${donerId}`);
  await page.waitForTimeout(500);
  ok(await vis(page.getByTestId('order-now')), `[${tag}] тапсырыс беті (O1)`);
  const orResp = page.waitForResponse((r) => r.url().includes('/v1/orders') && r.request().method() === 'POST');
  await page.getByTestId('order-submit').locator('visible=true').first().click();
  ok((await orResp).ok() && await vis(page.getByTestId('ticket-code')), `[${tag}] тапсырыс жіберілді — 4 таңбалы код (O3)`);
  await shot('16-O3-ticket');
  ok(sql(`select units_left from app.packs where id = '${donerId}'`) === '2', `[${tag}] тапсырыс: бірлік шегерілді (3 → 2)`);
  // Жоспар (шаштараз) → бас тарту
  await nav(`/plan/${hairId}`);
  ok(await vis(page.getByTestId('plan-slots')), `[${tag}] жоспарлау: күнтізбе және уақыттар (P1)`);
  await shot('16-P1-plan');
  const plResp = page.waitForResponse((r) => r.url().includes('/v1/orders') && r.request().method() === 'POST');
  await page.getByTestId('plan-submit').locator('visible=true').first().click();
  ok((await plResp).ok() && await vis(page.getByTestId('ticket-plan')), `[${tag}] жоспарланды (P2)`);
  await page.getByTestId('plan-cancel').locator('visible=true').first().click();
  const cnResp = page.waitForResponse((r) => r.url().includes('/cancel'));
  await page.getByTestId('cancel-yes').locator('visible=true').first().click({ delay: 1700 }); // «басып ұстап растау»
  ok((await cnResp).ok() && sql(`select units_left from app.packs where id = '${hairId}'`) === '1', `[${tag}] жоспардан бас тарту — бірлік қайтты`);
  await nav('/packs');
  await page.getByRole('tab', { name: T('Тапсырыстар', 'Заказы') }).locator('visible=true').first().click();
  await page.waitForTimeout(700);
  ok(await vis(page.getByTestId('packs-orders').getByText(T('Кассирге айтатын код', 'Код для кассира'))), `[${tag}] «Тапсырыстар» қойындысы: белсенді тапсырыс коды`);
  await shot('05-orders');

  // ── Карта: тізім ↔ карта, мекеме таңдау
  await page.goto('http://localhost:8090/map', { waitUntil: 'networkidle' });
  await page.getByTestId('pin-damdi').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('map-card')), `[${tag}] белгі басылды → мекеме карточкасы`);
  await shot('21-A');
  await page.goto('http://localhost:8090/map', { waitUntil: 'networkidle' });
  await page.getByTestId('map-to-list').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('venue-damdi')), `[${tag}] тізімде: мекемелер (А–Я, орналасусыз)`);
  await shot('21-B');
  await page.getByTestId('map-kind-hair').locator('visible=true').first().click();
  ok(!(await page.getByTestId('venue-damdi').locator('visible=true').count()), `[${tag}] Шаштараз сүзгісі: тағам мекемесі жасырылды`);
  if (errs.length) { console.log('ERRORS', errs.slice(0, 3)); failures++; }
  await ctx.close();
}

// Орналасу рұқсаты берілген күй (браузер геолокациясы): карточкада «км», «Жақын» реті, карта тізімі қашықтық бойынша
async function runGeo() {
  const here = { latitude: 49.8065, longitude: 73.0880 };
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce', locale: 'kk-KZ', geolocation: here, permissions: ['geolocation'] });
  await ctx.addInitScript(() => { localStorage.setItem('medeo.onboarded', '1'); localStorage.setItem('medeo.lang', 'kk'); localStorage.setItem('medeo.locAsked', '1'); });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  const dist = (b) => { const r = (d) => d * Math.PI / 180; const h = Math.sin(r(b.lat - here.latitude) / 2) ** 2 + Math.cos(r(here.latitude)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - here.longitude) / 2) ** 2; return 6371 * 2 * Math.asin(Math.sqrt(h)); };
  const vKm = new Map(catalog.venues.map((v) => [v.slug, Math.min(...v.branches.filter((b) => b.lat != null).map(dist))]));
  const nearest = [...active].sort((a, b) => vKm.get(a.venueSlug) - vKm.get(b.venueSlug))[0];
  await page.goto('http://localhost:8090/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  ok(await vis(page.getByText(/\d,\d км/)), '[geo] басты бет карточкасында қашықтық («… км»)');
  const first = page.locator('[data-testid^="offer-"]').locator('visible=true').first();
  ok((await first.getAttribute('data-testid')) === `offer-${nearest.slug}`, `[geo] «Жақын» — ең жақыны бірінші (${nearest.slug})`);
  await page.screenshot({ path: `${out}/02-1-home-geo.png` });
  await page.goto('http://localhost:8090/map', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.getByTestId('map-to-list').locator('visible=true').first().click();
  // Duet 2: сұрыптау жолы «Жақыннан ▾», қашықтықтар өсу ретімен
  const kms = (await page.getByText(/^\d+,\d км$/).locator('visible=true').allTextContents()).map((x) => Number(x.replace(',', '.').replace(/[^\d.]/g, '')));
  ok(await vis(page.getByTestId('map-sort-row').getByText(/Жақыннан/)) && kms.length >= 3 && kms.every((x, i) => i === 0 || x >= kms[i - 1]), `[geo] карта тізімі — «Жақыннан», қашықтық өседі (${kms.join(' · ')})`);
  await page.screenshot({ path: `${out}/21-B-geo.png` });
  if (errs.length) { console.log('ERRORS', errs.slice(0, 3)); failures++; }
  await ctx.close();
}

await run({ scheme: 'light', lang: 'kk', full: true });
await runGeo();
await run({ scheme: 'dark', lang: 'kk', full: false });
await run({ scheme: 'light', lang: 'ru', full: true });
await browser.close();
restoreFeatures();
srv.close();
console.log(failures ? `\n${failures} тексеріс өтпеді` : '\nБарлығы өтті');
process.exit(failures ? 1 : 0);
