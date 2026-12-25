// 5-кезеңнің web e2e тексерісі (Playwright, 393×852): Профиль (Figma 06) және ішкі беттері (17–20, 22, 23).
// Бэкенд: жергілікті (SMS_PROVIDER=test, ALLOWED_ORIGINS=http://localhost:8090). Деректер psql арқылы қосылады (DATABASE_URL).
// Іске қосу: DATABASE_URL=postgres://… node scripts/e2e-web-5.mjs <скриншот-бумасы>
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';

import { setFeatures } from './e2e-features.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'e2e-shots-5';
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

// Сыйлық, бонус, ұзарту экрандары тек қосқыштары қосулы кезде ашылады: осы сценарий — «қосулы» күйі (өшірулі күйі — e2e-web-2)
const restoreFeatures = await setFeatures(sql, { gifts: true, bonus: true, extendPaid: true, extendFree: true });

const browser = await chromium.launch();
let failures = 0;
const vis = (loc) => loc.locator('visible=true').first().waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false);
const ok = (cond, msg) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) failures++; };

// Кіру бетінде телефон батырмасы жоқ (Патша, 2026-12-23), тест сервері тек SMS кодын біледі: Telegram беті → «SMS арқылы кіру»
const toPhone = async (p) => { for (const id of ['login-telegram', 'tg-sms']) await p.getByTestId(id).locator('visible=true').first().click(); };
async function run(scheme) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, colorScheme: scheme, reducedMotion: 'reduce', locale: 'kk-KZ' });
  await ctx.addInitScript(() => { localStorage.setItem('medeo.onboarded', '1'); localStorage.setItem('medeo.lang', 'kk'); localStorage.setItem('medeo.locAsked', '1'); });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  const tag = scheme;
  const shot = async (n) => { await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${n}-${tag}.png`, fullPage: false }); };
  const nav = async (path) => { await page.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(700); };
  const tid = (id) => page.getByTestId(id).locator('visible=true').first();

  // ── Қонақ: профиль — «Кіру», баптаулар бар, жеке жолдар жоқ
  await page.goto('http://localhost:8090/profile', { waitUntil: 'networkidle' });
  ok(await vis(page.getByTestId('profile-login')), `[${tag}] қонақ: «Кіру» батырмасы`);
  ok(await vis(page.getByTestId('row-lang')) && !(await page.getByTestId('row-savings').count()), `[${tag}] қонақ: тіл бар, үнем жолы жоқ`);
  await shot('06-guest');

  // ── Аккаунт алдын ала (API арқылы) жасалады да, деректер қосылады; содан кейін UI арқылы сол нөмірмен кіреміз
  const phone = `705${String(Date.now()).slice(-7)}`;
  const api = (p, b) => fetch(`http://localhost:8787${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
  const st0 = await api('/v1/auth/phone/start', { phone: `+7${phone}`, lang: 'kk' });
  const v0 = await api('/v1/auth/phone/verify', { phone: `+7${phone}`, code: st0.devCode, client: { platform: 'web', device: 'e2e', appVersion: '1.0.0' } });
  const uid = v0.user?.id;
  ok(Boolean(uid), `[${tag}] аккаунт жасалды`);
  sql(`update app.users set first_name = 'Айгерім', last_name = 'Нұрланова' where id = '${uid}'`);
  const pack = sql(`insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status) select '${uid}', id, 4, 3, price, now() + interval '20 days', 'active' from app.offers where slug = 'doner' returning id`).split('\n')[0];
  sql(`insert into app.redemptions (pack_id, branch_id, units, amount) select '${pack}', b.id, 1, f.regular_unit_price - 500 from app.offers f join app.branches b on b.venue_id = f.venue_id where f.slug = 'doner' limit 1`);
  sql(`insert into app.payments (user_id, pack_id, provider, amount, status, method, paid_at, meta) values ('${uid}', '${pack}', 'test', 5600, 'paid', 'kaspi', now(), '{"bonus":{"used":400}}')`);
  sql(`insert into app.payments (user_id, pack_id, provider, amount, status, method, paid_at, refunded) values ('${uid}', '${pack}', 'test', 4000, 'refunded', 'kaspi', now() - interval '40 days', 4000)`);
  sql(`insert into app.bonuses (user_id, kind, amount, "left", expires_at) values ('${uid}', 'manual', 1200, 1200, now() + interval '30 days')`);
  sql(`insert into app.user_inbox (user_id, text_kk, text_ru, start) values ('${uid}', '⏰ «Тойымды» пакетінің мерзімі 3 күннен кейін бітеді. 3 дана қалды.', '⏰ Срок пакета истекает через 3 дня.', 'pk_${pack}'), ('${uid}', '💰 1 200 ₸ Medeo бонусыңның мерзіміне 7 күн қалды.', '💰 Бонус', 'p_bonus')`);
  sql(`insert into app.favorites (user_id, offer_id) select '${uid}', id from app.offers where slug in ('doner', 'latte')`);

  sql(`update app.otp_codes set created_at = now() - interval '10 minutes' where phone = '+7${phone}'`); // қайта сұрау шегін айналып өту (тек сынақта)
  await tid('profile-login').click();
  await toPhone(page);
  await page.getByTestId('phone-input').fill(phone);
  const startResp = page.waitForResponse((r) => r.url().includes('/v1/auth/phone/start'));
  await page.getByTestId('phone-submit').click();
  const sj = await (await startResp).json();
  const good = page.waitForResponse((r) => r.url().includes('/v1/auth/phone/verify'));
  await page.getByTestId('code-input').fill(sj.devCode);
  const gj = await (await good).json();
  ok(gj.ok === true && gj.user.id === uid, `[${tag}] UI арқылы сол аккаунтқа кірді`);
  await page.waitForTimeout(1200);
  await nav('/profile');
  ok(await vis(page.getByTestId('profile-name').getByText('Айгерім Нұрланова')), `[${tag}] профиль: аты-жөні`);
  ok(await vis(page.getByText(/\+7 705 ••• \d\d \d\d/)), `[${tag}] профиль: жасырын телефон`);
  ok(await vis(page.getByTestId('row-savings').getByText('500 ₸')), `[${tag}] «Осы айдағы үнем» — 500 ₸`);
  ok(await vis(page.getByTestId('row-bonus').getByText('1 200 ₸')), `[${tag}] «Medeo бонусы» — 1 200 ₸`);
  ok(await vis(page.getByTestId('quick-inbox').getByText('2')), `[${tag}] «Хабарлар» — оқылмаған 2`);
  ok(!(await page.getByTestId('row-favorites').count()), `[${tag}] Duet 07: «Таңдаулы» жолы жоқ (навигацияда бар)`);
  await shot('06-profile');
  await page.mouse.wheel(0, 1200); await page.waitForTimeout(300);
  await shot('06-profile-bottom');

  // Тіл парағы → орысша → профиль орысша → қайта қазақша
  await tid('row-lang').click();
  ok(await vis(page.getByTestId('lang-sheet')), `[${tag}] тіл парағы`);
  await shot('23-p6-lang');
  await tid('lang-ru').click(); await page.waitForTimeout(600);
  // Үнем жолы (Патша, 20.12): «Осы айдағы үнем» → «Экономия в этом месяце»
  ok(await vis(page.getByTestId('row-savings').getByText('Экономия в этом месяце', { exact: true })), `[${tag}] тіл ауысты: «Экономия в этом месяце»`);
  ok(sql(`select lang from app.users where id = '${uid}'`) === 'ru', `[${tag}] тіл серверге жазылды (users.lang = ru)`);
  await tid('row-lang').click(); await tid('lang-kk').click(); await page.waitForTimeout(600);
  // Қала, тақырып
  await tid('row-city').click();
  ok(await vis(page.getByTestId('city-sheet')) && await vis(page.getByText('жуырда')), `[${tag}] қала парағы, «жуырда» белгісі`);
  await shot('23-p7-city');
  await page.keyboard.press('Escape'); await page.mouse.click(200, 100); await page.waitForTimeout(400);
  await tid('row-theme').click();
  ok(await vis(page.getByTestId('theme-sheet')), `[${tag}] тақырып парағы`);
  await shot('23-p8-theme');
  await page.mouse.click(200, 100); await page.waitForTimeout(400);

  // P1 — профильді өзгерту
  await tid('profile-edit').click();
  ok(await vis(page.getByTestId('profile-edit-page')), `[${tag}] P1 ашылды`);
  await page.getByTestId('edit-last').fill('Нұрланқызы');
  await shot('23-p1-edit');
  await tid('profile-save').click(); await page.waitForTimeout(800);
  ok(sql(`select last_name from app.users where id = '${uid}'`) === 'Нұрланқызы', `[${tag}] P1: тегі сақталды`);
  sql(`update app.users set last_name = 'Нұрланова' where id = '${uid}'`);

  // P2 — төлем тәсілдері
  await nav('/cards');
  ok(await vis(page.getByText('Kaspi Pay')) && await vis(page.getByTestId('card-add')), `[${tag}] P2: Kaspi Pay, «Карта қосу»`);
  await shot('23-p2-cards');
  // P4 — сатып алу тарихы
  await nav('/purchases');
  ok(await vis(page.getByText('6 000 ₸')) && await vis(page.getByText('−400 ₸ бонус')), `[${tag}] P4: 6 000 ₸, −400 ₸ бонус`);
  ok(await vis(page.getByText('Қайтарылды')), `[${tag}] P4: «Қайтарылды» жолы`);
  await shot('23-p4-purchases');
  // P5, P9
  await nav('/how');
  ok(await vis(page.getByTestId('how-page').getByText('Кассада сканерлеңіз')), `[${tag}] P5: 3 қадам`);
  await shot('23-p5-how');
  await nav('/terms');
  ok(await vis(page.getByTestId('doc-offer')) && await vis(page.getByTestId('doc-privacy')), `[${tag}] P9: құжаттар тізімі`);
  await shot('23-p9-terms');
  // 17 — үнем, бонус
  await nav('/savings');
  ok(await vis(page.locator('[data-testid="savings-total"][aria-label="500 ₸"]')) && await vis(page.getByText('Ең тиімді пакеттеріңіз')), `[${tag}] 17-B: үнем 500 ₸, «Ең тиімді пакеттеріңіз» (Duet 2)`);
  await shot('17-b-savings');
  await nav('/bonus');
  ok(await vis(page.locator('[data-testid="bonus-balance"][aria-label="1 200 ₸"]')) && await vis(page.getByText('кез келген мекемеде', { exact: false })), `[${tag}] 17-C: бонус 1 200 ₸, «кез келген мекемеде»`);
  await shot('17-c-bonus');
  // 18 — таңдаулы
  await nav('/favorites');
  ok(await vis(page.getByTestId('favorites-page').getByTestId('offer-doner')), `[${tag}] 18-A: таңдаулыда донер`);
  await shot('18-a-favorites');
  // 19 — хабарлар → оқылды; баптаулар
  await nav('/notifications');
  ok(await vis(page.getByText('Пакетті ашу')) && await vis(page.getByText('Бонусты көру')), `[${tag}] 19-B: хабар карточкалары, әрекет батырмалары`);
  await shot('19-b-inbox');
  // Duet 2: хабар өздігінен оқылмайды — «Бәрін оқылды» не беттен шыққанда белгіленеді
  await tid('inbox-read-all').click(); await page.waitForTimeout(1200);
  ok(sql(`select count(*) from app.user_inbox where user_id = '${uid}' and read_at is null`) === '0', `[${tag}] 19-B: бәрі оқылды деп белгіленді`);
  await tid('inbox-settings').click();
  ok(await vis(page.getByTestId('notify-settings')), `[${tag}] 19-C: баптаулар`);
  // «Акциялар» жолы 46-құжаттың 4-кезеңінде алынды — «Жаңа ұсыныстар» ауыстырғышымен тексереміз
  await tid('notify-offers').click(); await page.waitForTimeout(700);
  ok(sql(`select notify->>'offers' from app.users where id = '${uid}'`) === 'false', `[${tag}] 19-C: «Жаңа ұсыныстар» өшірілді (users.notify)`);
  await shot('19-c-settings');
  // 22 — қауіпсіздік (PIN қою), көмек
  await nav('/security');
  await tid('sec-pin').click();
  ok(await vis(page.getByTestId('pin-setup')), `[${tag}] 22-A: PIN қою парағы`);
  await page.getByTestId('pin-setup-input').fill('1234'); await page.waitForTimeout(300);
  await page.getByTestId('pin-setup-input').fill('1234'); await page.waitForTimeout(1200);
  ok(sql(`select pin_hash is not null from app.users where id = '${uid}'`) === 't', `[${tag}] 22-A: PIN серверде қойылды`);
  await shot('22-a-security');
  await nav('/help');
  await tid('faq-2').click();
  ok(await vis(page.getByText('Ақшаны қайтару', { exact: false })), `[${tag}] 22-D: сұрақ ашылды`);
  await shot('22-d-help');
  await nav('/gifts');
  ok(await vis(page.getByTestId('gifts-page')), `[${tag}] 20-G4: сыйлықтарым`);
  await shot('20-g4-gifts');

  // ── 6-кезең: сыйлық (G1 → төлем → G2), алушы (G3) қабылдайды; чек (19-F)
  const rp = `706${String(Date.now()).slice(-7)}`;
  const rs = await api('/v1/auth/phone/start', { phone: `+7${rp}`, lang: 'kk' });
  const rv = await api('/v1/auth/phone/verify', { phone: `+7${rp}`, code: rs.devCode, client: { platform: 'web' } });
  sql(`update app.users set first_name = 'Әсем', last_name = 'Төлеуова' where id = '${rv.user.id}'`);
  await nav('/gift?slug=doner&units=4');
  ok(await vis(page.getByTestId('gift-page')), `[${tag}] G1: «Пакетті сыйлау» беті`);
  await page.getByTestId('gift-phone').fill(rp);
  ok(await vis(page.getByTestId('gift-found').getByText('Әсем Т.')), `[${tag}] G1-C: нөмір табылды — «Әсем Т.»`);
  await page.getByTestId('gift-msg').fill('Туған күніңізбен!');
  await shot('20-g1c-found');
  await tid('gift-submit').click();
  ok(await vis(page.getByTestId('buy-sheet')), `[${tag}] G1 → төлем парағы`);
  // Kaspi нөмірі алдыңғы сатып алудан сақталған болса, «Төлеу» шотты бірден жібереді (нөмір беті ашылмайды)
  const gb = page.waitForResponse((r) => r.request().method() === 'POST' && /\/v1\/purchases$/.test(new URL(r.url()).pathname));
  await tid('pay-submit').click();
  const kIn = page.getByTestId('kaspi-input').locator('visible=true').first();
  if (await kIn.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) { await kIn.fill('7011234512'); await tid('kaspi-send').click(); }
  const gj2 = await (await gb).json();
  ok(gj2.status === 'paid' && Boolean(gj2.gift?.code), `[${tag}] сыйлық сатып алынды, код бар`);
  ok(await vis(page.getByTestId('gift-sent')), `[${tag}] G2: «Сілтеме дайын»`);
  await shot('20-g2-sent');
  const gcode = gj2.gift.code;
  ok(sql(`select to_phone from app.gifts where code = '${gcode}'`) === `+7${rp}`, `[${tag}] сыйлық нөмірге байланған`);
  // Бөгде нөмір — табылмады
  await nav('/gift?slug=doner&units=4');
  await page.getByTestId('gift-phone').fill('7009998877');
  ok(await vis(page.getByTestId('gift-none')), `[${tag}] G1-D: «Medeo-да табылмады»`);
  await shot('20-g1d-none');
  // Чек
  const rcNo = sql(`select no from app.receipts where user_id = '${uid}' order by created_at desc limit 1`);
  await nav(`/receipt/${rcNo}`);
  ok(await vis(page.getByTestId('receipt-main')), `[${tag}] 19-F: чек беті (MD-${rcNo})`);
  await shot('19-f-receipt');
  // Алушы: жаңа контекст, кіреді, сыйлықты ашады
  {
    const ctx2 = await browser.newContext({ viewport: { width: 393, height: 852 }, colorScheme: scheme, reducedMotion: 'reduce' });
    await ctx2.addInitScript(() => { localStorage.setItem('medeo.onboarded', '1'); localStorage.setItem('medeo.lang', 'kk'); localStorage.setItem('medeo.locAsked', '1'); });
    const p2 = await ctx2.newPage();
    sql(`update app.otp_codes set created_at = now() - interval '10 minutes' where phone = '+7${rp}'`);
    await p2.goto(`http://localhost:8090/gift-open/${gcode}`, { waitUntil: 'networkidle' });
    ok(await vis(p2.getByTestId('gift-login')), `[${tag}] G3: қонақ — «Кіру»`);
    await p2.getByTestId('gift-login').locator('visible=true').first().click();
    await toPhone(p2);
    await p2.getByTestId('phone-input').fill(rp);
    const s3 = p2.waitForResponse((r) => r.url().includes('/v1/auth/phone/start'));
    await p2.getByTestId('phone-submit').click();
    const j3 = await (await s3).json();
    await p2.getByTestId('code-input').fill(j3.devCode);
    await p2.waitForTimeout(1500);
    ok(await vis(p2.getByTestId('gift-accept')) && await vis(p2.getByText('«Туған күніңізбен!»')), `[${tag}] G3: «Сізге сыйлық!», құттықтау, «Сыйлықты алу»`);
    await p2.screenshot({ path: `${out}/20-g3-open-${tag}.png` });
    await p2.getByTestId('gift-accept').locator('visible=true').first().click();
    await p2.waitForTimeout(1500);
    ok(sql(`select status from app.gifts where code = '${gcode}'`) === 'accepted', `[${tag}] G3: сыйлық қабылданды`);
    await ctx2.close();
  }

  // ── Қайта алу (Figma 20 R1 → төлем → R2): қалған 3 бірлік жаңа пакетке көшеді
  sql(`update app.packs set valid_until = now() + interval '2 days' where id = '${pack}'`);
  await nav(`/rebuy/${pack}`);
  ok(await vis(page.getByTestId('rebuy-sum').getByText('Қалған донер жоғалмайды')) && await page.getByTestId('rebuy-sum').getByTestId('rebuy-cell-left').count() === 3 && await page.getByTestId('rebuy-sum').getByTestId('rebuy-cell-new').count() === 4, `[${tag}] R1: «Қалған донер жоғалмайды», 3 + 4 = 7 (Duet 2 · 18)`);
  await shot('20-r1-rebuy');
  await tid('rebuy-submit').click();
  const rb = page.waitForResponse((r) => r.url().includes('/v1/purchases'));
  await tid('pay-submit').click(); // Kaspi нөмірі сыйлықта сақталған — шот бірден жіберіледі
  if (await page.getByTestId('kaspi-input').locator('visible=true').count()) { await page.getByTestId('kaspi-input').locator('visible=true').first().fill('7011234512'); await tid('kaspi-send').click(); }
  const rbj = await (await rb).json();
  ok(rbj.status === 'paid' && rbj.carried === 3, `[${tag}] қайта алу өтті, көшкені: ${rbj.carried}`);
  ok(await vis(page.getByTestId('rebuy-done')) && await vis(page.getByText('7 / 7', { exact: false })), `[${tag}] R2: «Пакет қайта алынды», 7 / 7`);
  await shot('20-r2-done');

  // Шығу парағы (шықпаймыз), жою — PIN-мен
  await nav('/profile');
  await page.mouse.wheel(0, 1500); await page.waitForTimeout(300);
  await tid('row-logout').click();
  ok(await vis(page.getByTestId('logout-sheet')), `[${tag}] P11: шығу парағы`);
  await shot('23-p11-logout');
  await page.mouse.click(200, 100); await page.waitForTimeout(400);
  // Duet 07: «Аккаунтты жою» — «Қауіпсіздік» ішінде
  await nav('/security');
  await page.mouse.wheel(0, 1500); await page.waitForTimeout(300);
  await tid('row-delete').click();
  ok(await vis(page.getByTestId('delete-sheet').getByText(/^• 1 белсенді пакет \(7 бірлік\) жабылады$/)), `[${tag}] 06: жою парағы — не жоғалатыны (қайта алынған 7 бірлік)`);
  await shot('06-delete');
  await tid('delete-confirm').click(); await page.waitForTimeout(600); // жай басу — ештеңе болмайды
  ok(sql(`select deleted_at is null from app.users where id = '${uid}'`) === 't' && await vis(page.getByTestId('delete-sheet')), `[${tag}] «басып ұстап растау»: жай басу аккаунтты жоймайды`);
  await page.getByTestId('delete-confirm').locator('visible=true').first().hover();
  await page.mouse.down(); await page.waitForTimeout(900);
  await shot('06-delete-holding');
  await page.waitForTimeout(1400); await page.mouse.up(); // «басып ұстап растау» (2 с)
  ok(await vis(page.getByTestId('pin-sheet')), `[${tag}] жою: PIN сұралды`);
  await page.getByTestId('pin-input').fill('1234'); await page.waitForTimeout(1500);
  ok(sql(`select deleted_at is not null from app.users where id = '${uid}'`) === 't', `[${tag}] аккаунт жойылды`);
  ok(await vis(page.getByTestId('profile-login')), `[${tag}] жойылғаннан кейін — қонақ`);

  if (errs.length) { console.log('PAGE ERRORS', errs.slice(0, 5)); failures++; }
  await ctx.close();
}

try { await run('light'); await run('dark'); } finally { await browser.close(); restoreFeatures(); srv.close(); }
console.log(failures ? `\n✗ ${failures} сәтсіз` : '\n✓ барлығы өтті');
process.exit(failures ? 1 : 0);
