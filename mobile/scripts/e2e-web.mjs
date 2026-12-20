// 1-кезеңнің web e2e тексерісі (Playwright, 393×852): сәлемдесу (интро → баптау 1/2 → шарттар 2/2) → басты бет (қонақ) → профиль → кіру → телефон → код (қате, сосын дұрыс) → кірді → шығу.
// Бэкенд: жергілікті, SMS_PROVIDER=test (devCode жауапта келеді), ALLOWED_ORIGINS=http://localhost:8090.
// Экспорт: EXPO_PUBLIC_API_URL=http://localhost:8787 npx expo export -p web --output-dir dist-web
// Іске қосу: node scripts/e2e-web.mjs <скриншот-бумасы>
// Ескерту: бұл веб — орналасу мен логиканы тексереді; шыны, діріл, серіппе, SecureStore, Telegram қайтуы — тек құрылғыда.
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'e2e-shots';
const root = new URL('../dist-web/', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json' };
const srv = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  for (const t of [p, p + '.html', join(p, 'index.html'), '/index.html']) {
    try { const b = await readFile(join(root, t)); res.writeHead(200, { 'Content-Type': types[extname(t)] ?? 'application/octet-stream' }); return res.end(b); } catch { /* келесі */ }
  }
  res.writeHead(404); res.end();
}).listen(8090);
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
let failures = 0;
// Көрінетін (DOM-дағы жасырын стек көшірмелері емес) элементті 5 с күтеміз
const vis = (loc) => loc.locator('visible=true').first().waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
const ok = (cond, msg) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) failures++; };

async function run({ scheme, lang, full }) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, colorScheme: scheme, reducedMotion: 'reduce', locale: lang === 'ru' ? 'ru-RU' : 'kk-KZ' });
  if (lang === 'ru') await ctx.addInitScript(() => localStorage.setItem('medeo.lang', 'ru'));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  const tag = `${lang}-${scheme}`;
  const shot = async (n) => { await page.waitForTimeout(450); await page.screenshot({ path: `${out}/${n}-${tag}.png` }); };
  const T = (kk, ru) => (lang === 'ru' ? ru : kk);

  await page.goto('http://localhost:8090/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  ok(await vis(page.getByText(T('Пакетті алдын ала алыңыз', 'Купите пакет заранее'))), `[${tag}] бірінші ашылу → сәлемдесу 1-слайды`);
  await shot('09-B1');
  await page.getByTestId('onboarding-next').click(); await shot('09-B2');
  ok(await vis(page.getByText(T('Кассада сканерлеңіз', 'Сканируйте на кассе'))), `[${tag}] 2-слайд`);
  await page.getByTestId('onboarding-next').click(); await shot('09-B3');
  await page.getByTestId('onboarding-next').click();
  // Duet 2 · 03 v2-b: интродан кейін хабарландыру рұқсаты → «Кейінірек»
  ok(await vis(page.getByTestId('intro-notify')), `[${tag}] хабарландыру рұқсаты (Duet 2 · 03 v2-b)`);
  await shot('03-notify');
  await page.getByTestId('intro-notify-later').locator('visible=true').first().click();
  // Duet 02 (v1-b): тіл мен қала бір экранда (1 / 2)
  ok(await vis(page.getByText(T('Medeo-ны баптайық', 'Настроим Medeo'))), `[${tag}] баптау: тіл мен қала (1/2)`);
  ok(await vis(page.getByTestId('setup-lang-kk')) && await vis(page.getByTestId('setup-city-karaganda')), `[${tag}] тіл ауыстырғыш пен қалалар тізімі`);
  await shot('09-5-setup');
  await page.getByTestId('setup-continue').click();
  ok(await vis(page.getByText(T('Бастау алдында', 'Перед началом'))), `[${tag}] шарттар (2/2)`);
  await shot('09-7-terms');
  if (!full) { if (errs.length) console.log('ERRORS', errs.slice(0, 3)); await ctx.close(); return; }

  await page.getByTestId('terms-start').click();
  ok(await vis(page.getByText(T('Жалғастыру үшін шарттармен келісіңіз', 'Чтобы продолжить, примите условия'))), `[${tag}] белгісіз — қате мәтіні, ары өтпейді`);
  await shot('09-7-terms-error');
  await page.getByTestId('terms-agree').click();
  await page.getByTestId('terms-start').click();
  await page.waitForTimeout(800);
  ok(await vis(page.getByRole('tab', { name: T('Басты', 'Главная') })), `[${tag}] шарттан кейін — Басты бет (қонақ)`);

  await page.getByRole('tab', { name: T('Профиль', 'Профиль') }).click();
  await page.getByTestId('profile-login').locator('visible=true').first().click();
  ok(await vis(page.getByTestId('login-telegram')), `[${tag}] кіру беті: Telegram батырмасы`);
  ok(!(await vis(page.getByTestId('login-google')).catch(() => false)), `[${tag}] Google — конфигте өшірулі, көрінбейді`);
  await shot('10-login');
  await page.getByTestId('login-phone-field').click();
  await page.waitForTimeout(500);
  await shot('10-E1-phone');
  await page.getByTestId('phone-submit').click();
  ok(await vis(page.getByText(T('10 цифр керек, мысалы: 701 234 45 12', 'Нужно 10 цифр, например: 701 234 45 12'))), `[${tag}] толық емес нөмір — қате мәтіні`);
  const phone = `701${String(Date.now()).slice(-7)}`;
  await page.getByTestId('phone-input').fill(phone);
  const startResp = page.waitForResponse((r) => r.url().includes('/v1/auth/phone/start'));
  await page.getByTestId('phone-submit').click();
  const sj = await (await startResp).json();
  ok(/^\d{6}$/.test(sj.devCode ?? ''), `[${tag}] сервер 6 таңбалы код жіберді (арнасы: ${sj.channel})`);
  await page.waitForTimeout(600);
  ok(await vis(page.getByText(T('Кодты енгізіңіз', 'Введите код'))), `[${tag}] код беті (E2)`);
  await shot('10-E2-code');
  const wrong = sj.devCode === '000000' ? '111111' : '000000';
  const bad = page.waitForResponse((r) => r.url().includes('/v1/auth/phone/verify'));
  await page.getByTestId('code-input').fill(wrong);
  await bad;
  await page.waitForTimeout(400);
  ok(await vis(page.getByText(T('Код қате. Тағы 4 рет енгізуге болады', 'Неверный код. Можно ввести ещё 4 раза'))), `[${tag}] қате код — E3 (қалған әрекет саны серверден)`);
  await shot('10-E3-wrong');
  const good = page.waitForResponse((r) => r.url().includes('/v1/auth/phone/verify'));
  await page.getByTestId('code-input').fill(sj.devCode);
  const gj = await (await good).json();
  ok(gj.ok === true && !!gj.session?.accessToken, `[${tag}] дұрыс код — сессия берілді`);
  await page.waitForTimeout(900);
  ok(await vis(page.getByTestId('profile-name')), `[${tag}] кірген соң — профиль (кіру беттері жабылды)`);
  await shot('profile-signed');
  const patched = await page.evaluate(async (tok) => (await (await fetch('http://localhost:8787/v1/me', { headers: { Authorization: `Bearer ${tok}` } })).json()).user, gj.session.accessToken);
  ok(patched.lang === lang && patched.city === 'karaganda', `[${tag}] тіл (${patched.lang}) мен қала (${patched.city}) аккаунтқа жазылды`);
  // 5-кезеңнен бері: «Шығу» жолы → «Шығасыз ба?» парағы (Figma 23 P11) → «Шығу»
  await page.mouse.wheel(0, 2000); await page.waitForTimeout(300);
  await page.getByTestId('row-logout').locator('visible=true').first().click();
  await page.getByTestId('logout-confirm').locator('visible=true').first().click();
  await page.waitForTimeout(800);
  ok(await vis(page.getByTestId('profile-login')), `[${tag}] шығу — қонақ күйіне оралды`);
  if (errs.length) { console.log('ERRORS', errs.slice(0, 3)); failures++; }
  await ctx.close();
}

await run({ scheme: 'light', lang: 'kk', full: true });
await run({ scheme: 'dark', lang: 'kk', full: false });
await run({ scheme: 'light', lang: 'ru', full: true });
await browser.close();
srv.close();
console.log(failures ? `\n${failures} тексеріс өтпеді` : '\nБарлығы өтті');
process.exit(failures ? 1 : 0);
