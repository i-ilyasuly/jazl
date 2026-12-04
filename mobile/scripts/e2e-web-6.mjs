// H7/H10 web e2e (Playwright, 393×852): тапсырыстағы таңдау (соус; кофеде сүт + көлем), жоспарлауға өткенде таңдау сақталады,
// кассир көретін orders.choice; профильден телефонды байлау (біріктірусіз, бөтен нөмір — түсінікті қате).
// Іске қосу: DATABASE_URL=postgres://… node scripts/e2e-web-6.mjs <скриншот-бумасы>  (бэкенд: SMS_PROVIDER=test, ALLOWED_ORIGINS=http://localhost:8090)
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'e2e-shots-6';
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

const browser = await chromium.launch();
let failures = 0;
const vis = (loc) => loc.locator('visible=true').first().waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false);
const ok = (cond, msg) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) failures++; };

const api = (p, b, h = {}) => fetch(`http://localhost:8787${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(b) }).then((r) => r.json());
const newUser = async (phone) => {
  const st = await api('/v1/auth/phone/start', { phone: `+7${phone}`, lang: 'kk' });
  const v = await api('/v1/auth/phone/verify', { phone: `+7${phone}`, code: st.devCode, client: { platform: 'web', device: 'e2e', appVersion: '1.0.0' } });
  return v.user?.id;
};
const addPack = (uid, slug) => sql(`insert into app.packs (user_id, offer_id, units_total, units_left, price_paid, valid_until, status) select '${uid}', id, 5, 5, price, now() + interval '20 days', 'active' from app.offers where slug = '${slug}' returning id`).split('\n')[0];
// Сынақ уақытқа тәуелді болмасын: барлық филиал тәулік бойы ашық
sql(`update app.branches set is_247 = true, closed_until = null`);
sql(`update app.venues set accepts_preorder = (slug <> 'bahandi')`); // Bahandi — тек жоспарлау (e2e-web-2 бәрін true етеді)

async function run(scheme) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, colorScheme: scheme, reducedMotion: 'reduce', locale: 'kk-KZ' });
  await ctx.addInitScript(() => { localStorage.setItem('medeo.onboarded', '1'); localStorage.setItem('medeo.lang', 'kk'); localStorage.setItem('medeo.locAsked', '1'); });
  const page = await ctx.newPage();
  let auth = '';
  page.on('request', (r) => { const h = r.headers().authorization; if (h?.startsWith('Bearer ')) auth = h; });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  const tag = scheme;
  const shot = async (n) => { await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${n}-${tag}.png`, fullPage: false }); };
  const nav = async (path) => { await page.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(900); };
  const tid = (id) => page.getByTestId(id).locator('visible=true').first();

  // ── Аккаунт (API) + пакеттер, сосын UI арқылы кіру
  const phone = `705${String(Date.now()).slice(-7)}`;
  const uid = await newUser(phone);
  ok(Boolean(uid), `[${tag}] аккаунт жасалды`);
  const burger = addPack(uid, 'burger');
  const latte = addPack(uid, 'latte');
  sql(`update app.otp_codes set created_at = now() - interval '10 minutes' where phone = '+7${phone}'`);
  await page.goto('http://localhost:8090/phone', { waitUntil: 'networkidle' });
  await page.getByTestId('phone-input').fill(phone);
  const startResp = page.waitForResponse((r) => r.url().includes('/v1/auth/phone/start'));
  await page.getByTestId('phone-submit').click();
  const sj = await (await startResp).json();
  const good = page.waitForResponse((r) => r.url().includes('/v1/auth/phone/verify'));
  await page.getByTestId('code-input').fill(sj.devCode);
  ok((await (await good).json()).user?.id === uid, `[${tag}] UI арқылы кірді`);
  await page.waitForTimeout(1200);

  // ── H10: бургер (Bahandi — «қазір» тапсырысын қабылдамайды): «Соус» чиптері, «Қазір» сөнік, жоспарлауға таңдау сақталып өтеді
  await nav(`/order/${burger}`);
  ok(await vis(page.getByTestId('choice-sauce')), `[${tag}] тапсырыс: «Соус» тобы`);
  ok(await vis(page.getByTestId('choice-sauce-0').getByText('Сырлы')), `[${tag}] соус нұсқалары (Сырлы…)`);
  ok(await vis(page.getByText('Мекеме тек алдын ала жоспарланған тапсырыс қабылдайды — күнін таңдаңыз')), `[${tag}] «қазір» қабылданбайтын мекеме — «Қазір» сөнік, түсіндірмесі бар`);
  ok(await page.getByTestId('order-submit').locator('visible=true').first().evaluate((el) => el.getAttribute('aria-disabled') === 'true' || el.disabled === true).catch(() => false), `[${tag}] «Тапсырыс беру» сөнік`);
  await tid('choice-sauce-1').click();
  await shot('16-order-sauce');
  await tid('order-plan').click(); await page.waitForTimeout(900);
  ok(await vis(page.getByTestId('plan')), `[${tag}] жоспарлау беті`);
  const sel = (id) => page.getByTestId(id).locator('visible=true').first().evaluate((el) => el.getAttribute('aria-checked') ?? el.getAttribute('aria-selected') ?? el.getAttribute('aria-pressed')).catch(() => null);
  ok(await sel('choice-sauce-1') === 'true', `[${tag}] жоспарда таңдау сақталды (Барбекю)`);
  // Ең жақын бос күн мен слот
  const days = page.locator('[data-testid^="day-"]:not([aria-disabled="true"])').locator('visible=true');
  if (await days.count()) await days.first().click();
  await page.waitForTimeout(600);
  const slots = page.locator('[data-testid^="slot-"]:not([aria-disabled="true"])').locator('visible=true');
  if (await slots.count()) await slots.first().click();
  await shot('16-plan-sauce');
  const pr = page.waitForResponse((r) => r.url().includes('/v1/orders') && r.request().method() === 'POST', { timeout: 8000 }).catch(() => null);
  await tid('plan-submit').click();
  const prr = await pr; const pj = prr ? await prr.json().catch(() => ({})) : {};
  if (!pj.ok) console.log('  plan resp:', JSON.stringify(pj));
  ok(pj.ok === true, `[${tag}] жоспарланған тапсырыс жіберілді`);
  ok(sql(`select choice->>'sauce' from app.orders where pack_id = '${burger}' order by created_at desc limit 1`) === 'Барбекю', `[${tag}] orders.choice = { sauce: Барбекю } (кассир көреді)`);

  // ── Кофе: «Сүт» + «Көлемі» екі тобы, «қазір» тапсырысы
  await nav(`/order/${latte}`);
  ok(await vis(page.getByTestId('choice-milk')) && await vis(page.getByTestId('choice-size')), `[${tag}] латте: «Сүт» және «Көлемі» топтары`);
  await tid('choice-milk-2').click(); // Сұлы сүті
  await tid('choice-size-1').click(); // M
  await shot('16-order-coffee');
  const or1 = page.waitForResponse((r) => r.url().includes('/v1/orders') && r.request().method() === 'POST', { timeout: 8000 }).catch(() => null);
  await tid('order-submit').click();
  const or1r = await or1; const oj = or1r ? await or1r.json().catch(() => ({})) : {};
  if (!oj.ok) console.log('  order resp:', JSON.stringify(oj));
  ok(oj.ok === true, `[${tag}] тапсырыс жіберілді`);
  ok(sql(`select choice->>'milk' || '/' || (choice->>'size') from app.orders where pack_id = '${latte}' order by created_at desc limit 1`) === 'Сұлы сүті/M', `[${tag}] orders.choice = { milk: Сұлы сүті, size: M }`);
  ok(await vis(page.getByTestId('ticket-order')), `[${tag}] тапсырыс билеті ашылды`);
  // Бөтен мән — сервер қабылдамайды
  const bad = await fetch('http://localhost:8787/v1/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: auth },
    body: JSON.stringify({ packId: latte, type: 'now', idempotencyKey: `bad-${Date.now()}`, choice: { milk: 'Түйе сүті' } }) }).then((r) => r.json()).catch(() => ({}));
  ok(bad.error === 'bad_choice', `[${tag}] бөтен таңдау қабылданбайды (${bad.error})`);

  // ── H7: телефонды байлау. Аккаунттан телефонды алып тастаймыз (Telegram-мен кірген клиент сияқты)
  sql(`delete from app.user_identities where user_id = '${uid}' and provider = 'phone'`);
  sql(`update app.users set phone = null where id = '${uid}'`);
  // Профильді сақтау /v1/me жауабын қайта алады (вебте сессия жадта, бетті қайта жүктеуге болмайды)
  await nav('/profile-edit');
  await page.getByTestId('edit-first').locator('visible=true').first().fill('Байлау');
  await tid('profile-save').click(); await page.waitForTimeout(900);
  await nav('/profile-edit');
  ok(await vis(page.getByTestId('link-phone')), `[${tag}] профиль: «Байланбаған · Байлау ›»`);
  await shot('06-link-phone');
  // Алдымен бөтен аккаунттың нөмірі → түсінікті қате, біріктіру жоқ
  const other = `706${String(Date.now()).slice(-7)}`;
  const otherUid = await newUser(other);
  sql(`update app.otp_codes set created_at = now() - interval '10 minutes' where phone = '+7${other}'`);
  await tid('link-phone').click(); await page.waitForTimeout(600);
  await shot('10-link-phone-page');
  await page.getByTestId('phone-input').locator('visible=true').first().fill(other);
  let st = page.waitForResponse((r) => r.url().includes('/identities/phone/start'));
  await page.getByTestId('phone-submit').click();
  let sj2 = await (await st).json();
  let lk = page.waitForResponse((r) => /\/identities\/phone$/.test(r.url()));
  await page.getByTestId('code-input').fill(sj2.devCode);
  const lr = await lk;
  ok(lr.status() === 409, `[${tag}] бөтен нөмір — 409 identity_in_use`);
  await page.waitForTimeout(500);
  ok(sql(`select count(*) from app.users where id in ('${uid}', '${otherUid}') and deleted_at is null`) === '2', `[${tag}] аккаунттар біріктірілмеді`);
  await shot('10-link-in-use');
  // Жаңа нөмір → байланды
  const fresh = `707${String(Date.now()).slice(-7)}`;
  await nav('/profile-edit');
  await tid('link-phone').click(); await page.waitForTimeout(600);
  await page.getByTestId('phone-input').fill(fresh);
  st = page.waitForResponse((r) => r.url().includes('/identities/phone/start'));
  await page.getByTestId('phone-submit').click();
  sj2 = await (await st).json();
  lk = page.waitForResponse((r) => /\/identities\/phone$/.test(r.url()));
  await page.getByTestId('code-input').fill(sj2.devCode);
  ok((await lk).status() === 200, `[${tag}] жаңа нөмір байланды`);
  await page.waitForTimeout(800);
  ok(sql(`select phone from app.users where id = '${uid}'`) === `+7${fresh}`, `[${tag}] users.phone жаңартылды, аккаунт сол`);
  await nav('/profile-edit');
  ok(!(await page.getByTestId('link-phone').count()) || !(await vis(page.getByTestId('link-phone'))), `[${tag}] байланғаннан кейін «Байлау» жолы жоқ`);

  // ── H4: Telegram-ды бот арқылы байлау (ботта «Растау» — psql арқылы сол кілттің жолы расталады)
  ok(await vis(page.getByTestId('link-telegram')), `[${tag}] профиль: Telegram «Байлау ›»`);
  page.on('popup', (p) => void p.close().catch(() => undefined));
  const ls = page.waitForResponse((r) => r.url().includes('/v1/auth/telegram/link'));
  await tid('link-telegram').click();
  await ls; await page.waitForTimeout(500);
  const tgId = 7000000 + Math.floor(Math.random() * 999999);
  sql(`update app.tg_logins set tg_user = '{"id": ${tgId}, "first_name": "Тест"}'::jsonb, confirmed_at = now() where id = (select id from app.tg_logins order by created_at desc limit 1)`);
  ok(await vis(page.getByText('Telegram байланды')), `[${tag}] «Telegram байланды» хабары`);
  ok(sql(`select telegram_id from app.users where id = '${uid}'`) === String(tgId), `[${tag}] Telegram байланды (users.telegram_id), аккаунт сол`);
  await shot('06-link-telegram-done');

  if (errs.length) { console.log('PAGE ERRORS', errs.slice(0, 5)); failures++; }
  await ctx.close();
}

try { await run('light'); await run('dark'); } finally { await browser.close(); srv.close(); }
console.log(failures ? `\n✗ ${failures} сәтсіз` : '\n✓ барлығы өтті');
process.exit(failures ? 1 : 0);
