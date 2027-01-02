// Бөлісу беттері, «Қосымшада ашу» беті және аккаунтты жою беті (Патша, 2026-11-30: «Apple әзірлеуші аккаунты керек болмайтын тұстар»).
//
// 1) /o/<ұсыныс>, /v/<мекеме>, /gift/<код> — қосымша орнатылса Universal Links / App Links арқылы бірден қосымшада ашылады (applinks.ts APP_PATHS),
//    орнатылмаса — осы веб-бет: WhatsApp/Telegram алдын ала көрінісі (og:title, og:description, og:image) + «Қосымшада ашу» (medeo://)
//    және дүкен батырмалары (APP_STORE_URL / PLAY_STORE_URL берілсе). Сыйлық бетінде хабарламасы мен алушысы көрсетілмейді.
//    /app/<кілт> — боттың, чектің, жапсырманың барлық сілтемесі осында келеді (links.ts): қызметкердің кілті панельге, ұсыныс, мекеме, сыйлық өз бетіне,
//    қалғаны (пакет, тапсырыс, чек, жапсырма) — «Қосымшада ашу» батырмасы бар бетке.
// 2) /account/delete — Google Play «Data safety» талабы: аккаунтты қосымшасыз, веб арқылы жою. Telegram бот арқылы растау → (PIN болса — 4 санды PIN) → жою.
//    Логика — бар API: /v1/auth/telegram/link, /v1/auth/telegram/link/poll (existingOnly: true, platform: web), /v1/me/pin/verify, DELETE /v1/me, /v1/auth/logout.
import { Hono, type Context } from "hono";
import { sql } from "drizzle-orm";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import { featureOn } from "../core/settings.js";
import { botUrl, panelPath, panelUrl } from "../core/links.js";
import { MARK_SVG } from "../core/brand.js";
import { sourceKey } from "../core/source.js";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
const money = (n: number) => n.toLocaleString("ru-RU").replace(/[\s,]/g, " ") + " ₸";
const SLUG = /^[a-z0-9-]{1,80}$/;
const CODE = /^[A-Za-z0-9]{6,32}$/;
const START = /^[A-Za-z0-9_-]{1,80}$/;
/** /app/<кілт> бетінің тақырыбы мен түсіндірмесі: [қазақша, орысша] */
const HEAD: Record<string, { t: [string, string]; m: [string, string] }> = {
  pk: { t: ["Пакетіңіз", "Ваш пакет"], m: ["Пакетіңіз Medeo қосымшасында ашылады.", "Пакет откроется в приложении Medeo."] },
  or: { t: ["Тапсырысыңыз", "Ваш заказ"], m: ["Уақыты мен коды Medeo қосымшасында.", "Время и код — в приложении Medeo."] },
  rc: { t: ["Medeo чегі", "Чек Medeo"], m: ["Чекті иесі Medeo қосымшасынан ашады.", "Владелец чека открывает его в приложении Medeo."] },
  pay: { t: ["Төлеміңіз", "Ваш платёж"], m: ["Төлемнің күйі Medeo қосымшасында көрінеді.", "Статус платежа — в приложении Medeo."] },
  b: { t: ["Пакетпен төлеу", "Оплата пакетом"], m: ["Medeo қосымшасы ашылып, осы мекемедегі пакетіңіз шығады. Қосымшаның ішіндегі сканермен де сканерлей аласыз.", "Откроется приложение Medeo с вашим пакетом в этом заведении. Можно отсканировать и сканером внутри приложения."] },
  // Жарнамадан келген адам Medeo-ны бірінші рет көріп тұр: не екенін айтамыз (мәтіні — боттың таныстыруы; көзін санау — source.ts)
  ad: { t: ["Бірден алсаңыз, арзанырақ", "Сразу несколько — дешевле"], m: ["Сүйікті кафе, кофе мен шаштаразға Medeo пакетімен төлеңіз.", "Платите пакетами Medeo в любимых кафе, кофейнях и барбершопах."] },
  "": { t: ["Medeo қосымшасы", "Приложение Medeo"], m: ["Сүйікті кафе мен шаштаразға пакетпен төлеу.", "Оплата пакетами в любимых кафе и барбершопах."] },
};

function page(o: { title: string; desc: string; image?: string | null; url: string; body: string; noindex?: boolean }) {
  return `<!doctype html><html lang="kk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(o.title)}</title><meta name="description" content="${esc(o.desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Medeo"><meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.desc)}"><meta property="og:url" content="${esc(o.url)}">${o.image ? `<meta property="og:image" content="${esc(o.image)}"><meta name="twitter:card" content="summary_large_image">` : ""}
${o.noindex ? '<meta name="robots" content="noindex">' : ""}
<style>:root{color-scheme:light dark;--bg:#f4f4f2;--card:#fff;--ink:#0b0b0c;--ink3:#6b6b70;--accent:#111;--on:#fff;--line:#e6e6e3}
@media (prefers-color-scheme:dark){:root{--bg:#0b0b0c;--card:#17171a;--ink:#f4f4f2;--ink3:#a0a0a6;--accent:#f4f4f5;--on:#111;--line:#2a2a2e}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:440px;margin:0 auto;padding:24px 16px 40px}.card{background:var(--card);border:1px solid var(--line);border-radius:20px;overflow:hidden}
.ph{width:100%;aspect-ratio:16/10;object-fit:cover;display:block;background:var(--line)}.in{padding:18px}h1{font-size:22px;margin:0 0 6px}.m{color:var(--ink3);font-size:14px;margin:0}
.p{font-size:26px;font-weight:700;margin:14px 0 2px}.btn{display:block;text-align:center;text-decoration:none;font-weight:600;border-radius:14px;padding:14px;margin-top:10px;border:0;width:100%;font-size:16px;cursor:pointer}
.pri{background:var(--accent);color:var(--on)}.sec{background:transparent;color:var(--ink);border:1px solid var(--line)}.logo{display:flex;align-items:center;gap:8px;font-weight:700;font-size:18px;margin-bottom:16px}.logo svg{width:28px;height:28px}
input{width:100%;padding:13px 14px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-size:16px;margin-top:8px}.err{color:#d93025;font-size:14px;min-height:20px;margin-top:8px}.hide{display:none}</style>
</head><body><main><div class="logo" aria-label="Medeo">${MARK_SVG}medeo</div>${o.body}</main></body></html>`;
}

export function shareRoutes(cfg: Config, db: Db) {
  const r = new Hono();
  const base = (u: string) => (cfg.PUBLIC_URL ?? new URL(u).origin).replace(/\/$/, "");
  const abs = (b: string, p: string | null | undefined) => (!p ? null : /^https?:\/\//.test(p) ? p : `${b}${p.startsWith("/") ? "" : "/"}${p}`);
  // Кілтсіз medeo://open қосымшада жоқ бетке түседі — сондықтан әрқашан кілтпен (home → басты бет)
  const deep = (start: string) => `${cfg.APP_SCHEME}://open?start=${encodeURIComponent(start || "home")}`;
  /** Google Play сілтемесіне жарнаманың кодын қосамыз (referrer): орнатылған қосымша оны бірінші ашылғанда оқиды. App Store-да мұндай жол жоқ */
  const play = (start: string) => { const k = sourceKey(start); if (!k || !cfg.PLAY_STORE_URL) return cfg.PLAY_STORE_URL ?? ""; const u = new URL(cfg.PLAY_STORE_URL); u.searchParams.set("referrer", k); return u.toString(); };
  const stores = (start: string) => [cfg.APP_STORE_URL ? `<a class="btn sec" href="${esc(cfg.APP_STORE_URL)}">App Store</a>` : "", cfg.PLAY_STORE_URL ? `<a class="btn sec" href="${esc(play(start))}">Google Play</a>` : ""].join("")
    || `<p class="m" style="margin-top:12px">Қосымша App Store мен Google Play дүкендерінде жақында шығады · Приложение скоро появится в App Store и Google Play</p><a class="btn sec" href="${esc(cfg.SITE_URL)}">Medeo туралы · О Medeo</a>`;
  /** «Қосымшада ашу» батырмасы және дүкендер */
  const open = (start: string, label = "Қосымшада ашу · Открыть в приложении") => `<a class="btn pri" id="open" href="${esc(deep(start))}">${label}</a>${stores(start)}${sourceKey(start) && (cfg.APP_STORE_URL || cfg.PLAY_STORE_URL) ? `<p class="m" style="margin-top:12px">Қосымшаны орнатқан соң осы бетке оралып, «Қосымшада ашу» батырмасын басыңыз · После установки вернитесь на эту страницу и нажмите «Открыть в приложении»</p>` : ""}`;
  const html = (c: Context, h: string, status: 200 | 404 = 200) => { c.header("Cache-Control", status === 200 ? "public, max-age=300" : "no-store"); return c.html(h, status); };
  const notFound = (url: string) => page({ title: "Medeo", desc: "Бет табылмады · Страница не найдена", url, noindex: true,
    body: `<div class="card"><div class="in"><h1>Бет табылмады</h1><p class="m">Страница не найдена</p>${open("")}</div></div>` });

  r.get("/app", (c) => c.redirect("/app/home", 302));
  r.get("/app/:start", (c) => {
    const raw = c.req.param("start"); const start = START.test(raw) ? raw : "home";
    const panel = panelPath(start);
    if (panel) return c.redirect(panelUrl(cfg, panel), 302);
    const [, kind = "", rest = ""] = /^(offer|venue|gift|pk|or|rc|pay|b|ad)_(.+)$/.exec(start) ?? [];
    if (kind === "offer") return c.redirect(`/o/${rest.toLowerCase()}`, 302);
    if (kind === "venue") return c.redirect(`/v/${rest.toLowerCase()}`, 302);
    if (kind === "gift") return c.redirect(`/gift/${rest}`, 302);
    const x = HEAD[kind];
    c.header("Cache-Control", "no-store"); c.header("X-Robots-Tag", "noindex");
    // Қосымша тек батырмамен ашылады: схеманы өздігінен ашу қосымшасы жоқ телефонда (iPhone, Telegram-ның ішкі браузері) қате терезесін шығаруы мүмкін
    return c.html(page({ title: `${x.t[0]} · ${x.t[1]}`, desc: `${x.m[0]} · ${x.m[1]}`, url: c.req.url, noindex: true, body: `<div class="card"><div class="in">
      <h1>${x.t[0]}</h1><p class="m">${x.t[1]}</p><p style="margin:14px 0 0">${x.m[0]}</p><p class="m">${x.m[1]}</p>${open(start)}</div></div>` }));
  });

  const MONTH = sql`(date_trunc('month', now() at time zone 'Asia/Almaty') at time zone 'Asia/Almaty')`;
  const HOLDS = sql`p.status <> 'refunded' and p.source <> 'carry' and p.created_at >= ${MONTH}
    and (p.status <> 'pending_payment' or (p.created_at > now() - interval '2 hours'
      and exists (select 1 from app.payments y where (y.pack_id = p.id or (y.meta->'packIds') @> to_jsonb(p.id::text)) and y.status in ('created','pending'))))`;
  const SELLABLE = sql`f.status = 'active'
    and (f.rules->>'saleUntil' is null or (f.rules->>'saleUntil')::date >= (now() at time zone 'Asia/Almaty')::date)
    and (case when jsonb_typeof(f.rules->'monthlyLimit') = 'number' and (f.rules->>'monthlyLimit')::int > 0
         then (select count(*) from app.packs p where p.offer_id = f.id and ${HOLDS}) + coalesce(case when v.demo and jsonb_typeof(f.details->'demo'->'month') = 'number' then (f.details->'demo'->>'month')::int end, 0) < (f.rules->>'monthlyLimit')::int
         else true end)`;

  r.get("/o/:slug", async (c) => {
    const slug = c.req.param("slug"); const url = c.req.url;
    if (!SLUG.test(slug)) return html(c, notFound(url), 404);
    const [o] = (await db.execute(sql`select f.slug, f.title, f.title_ru, f.price, f.units, f.unit_name, f.regular_unit_price, f.photos[1] as photo,
        case when ${SELLABLE} then 'active' else 'ended' end as status, v.name as venue
      from app.offers f join app.venues v on v.id = f.venue_id where f.slug = ${slug} and f.status in ('active', 'ended') and v.status = 'active' limit 1`)).rows as { slug: string; title: string; title_ru: string | null; price: number; units: number; unit_name: string; regular_unit_price: number; photo: string | null; status: string; venue: string }[];
    if (!o) return html(c, notFound(url), 404);
    const regular = o.regular_unit_price * o.units, pct = regular > 0 ? Math.max(0, Math.round((1 - o.price / regular) * 100)) : 0;
    const desc = `${o.venue} · ${money(o.price)}${pct ? ` (−${pct}%)` : ""} · ${o.units} ${o.unit_name}`;
    const img = abs(base(url), o.photo);
    return html(c, page({ title: `${o.title} — ${o.venue}`, desc, image: img, url, body: `<div class="card">${img ? `<img class="ph" src="${esc(img)}" alt="">` : ""}<div class="in">
      <h1>${esc(o.title)}</h1><p class="m">${esc(o.venue)}${o.title_ru ? ` · ${esc(o.title_ru)}` : ""}</p>
      <div class="p">${esc(money(o.price))}</div><p class="m">${pct ? `−${pct}% · ` : ""}${o.units} ${esc(o.unit_name)} · ${o.status === "ended" ? "Сатылым аяқталды · Продажи завершены" : "Medeo-да алдын ала сатылады"}</p>
      ${open(`offer_${o.slug}`)}</div></div>` }));
  });

  r.get("/v/:slug", async (c) => {
    const slug = c.req.param("slug"); const url = c.req.url;
    if (!SLUG.test(slug)) return html(c, notFound(url), 404);
    const [v] = (await db.execute(sql`select v.slug, v.name, v.kind, v.rating, v.reviews_count, v.cover_url, v.city,
        (select count(*) from app.offers f where f.venue_id = v.id and ${SELLABLE})::int as offers,
        (select min(f.price) from app.offers f where f.venue_id = v.id and ${SELLABLE})::int as from_price
      from app.venues v where v.slug = ${slug} and v.status = 'active' limit 1`)).rows as { slug: string; name: string; kind: string; rating: number | null; reviews_count: number; cover_url: string | null; city: string | null; offers: number; from_price: number | null }[];
    if (!v) return html(c, notFound(url), 404);
    const star = v.rating && v.rating >= 4.6 ? `★ ${String(v.rating).replace(".", ",")} · ${v.reviews_count} пікір · ` : "";
    const desc = `${star}${v.offers} ұсыныс${v.from_price ? ` · ${money(v.from_price)}-ден` : ""}${v.city ? ` · ${v.city}` : ""}`;
    const img = abs(base(url), v.cover_url);
    return html(c, page({ title: `${v.name} — Medeo`, desc, image: img, url, body: `<div class="card">${img ? `<img class="ph" src="${esc(img)}" alt="">` : ""}<div class="in">
      <h1>${esc(v.name)}</h1><p class="m">${esc(desc)}</p>${open(`venue_${v.slug}`)}</div></div>` }));
  });

  r.get("/gift/:code", async (c) => {
    const code = c.req.param("code"); const url = c.req.url;
    // Сыйлау өшірулі (settings.features.gifts): ескі сілтеме бейтарап бетке апарады
    if (!(await featureOn(db, "gifts"))) {
      c.header("X-Robots-Tag", "noindex");
      return html(c, page({ title: "Medeo", desc: "Бұл сілтеме жұмыс істемейді · Эта ссылка не работает", url: base(url), noindex: true,
        body: `<div class="card"><div class="in"><h1>Бұл сілтеме жұмыс істемейді</h1><p class="m">Эта ссылка не работает</p>${open("")}</div></div>` }), 404);
    }
    if (!CODE.test(code)) return html(c, notFound(url), 404);
    const [g] = (await db.execute(sql`select g.status, g.expires_at, f.title, f.photos[1] as photo, v.name as venue from app.gifts g join app.packs p on p.id = g.pack_id
      join app.offers f on f.id = p.offer_id join app.venues v on v.id = f.venue_id where g.code = ${code} limit 1`)).rows as { status: string; expires_at: Date; title: string; photo: string | null; venue: string }[];
    if (!g) return html(c, notFound(url), 404);
    const live = g.status === "sent" && new Date(g.expires_at).getTime() > Date.now();
    const img = abs(base(url), g.photo);
    c.header("X-Robots-Tag", "noindex");
    return html(c, page({ title: "🎁 Сізге сыйлық · Вам подарок", desc: `${g.title} — ${g.venue}`, image: img, url, noindex: true, body: `<div class="card">${img ? `<img class="ph" src="${esc(img)}" alt="">` : ""}<div class="in">
      <h1>🎁 Сізге сыйлық</h1><p class="m">Вам подарок · ${esc(g.title)} — ${esc(g.venue)}</p>
      ${live ? open(`gift_${code}`, "Сыйлықты ашу · Открыть подарок") : `<p class="m" style="margin-top:12px">Сыйлық бұрын қабылданған не мерзімі өткен · Подарок уже принят или истёк</p>`}</div></div>` }));
  });

  // Аккаунтты жою (Google Play). Бет статикалық; барлық тексеріс — серверде (API арқылы). Кілттер/токендер бетте сақталмайды (тек жадта).
  r.get("/account/delete", async (c) => {
    const bonus = await featureOn(db, "bonus").catch(() => false);
    const gift = await featureOn(db, "gifts").catch(() => false);
    const pvExtra = `${gift ? `if(pv.pendingGifts&&pv.pendingGifts.count)t.push("Сыйлық: "+pv.pendingGifts.count);` : ""}${bonus ? `if(pv.bonus)t.push("Бонус: "+pv.bonus+" ₸");` : ""}`;
    c.header("Cache-Control", "no-store");
    return c.html(page({ title: "Medeo аккаунтын жою · Удаление аккаунта", desc: "Medeo аккаунтын және барлық деректерін жою", url: c.req.url, noindex: true, body: `
<div class="card"><div class="in">
<h1>Аккаунтты жою</h1><p class="m">Удаление аккаунта Medeo</p>
<p class="m" style="margin-top:12px">Жойылғанда: пакеттер,${bonus ? " бонустар," : ""} таңдаулылар, кіру жолдары өшеді, ақша қайтарылмайды. Чек жазбалары заң бойынша аты-жөнсіз сақталады.<br>
При удалении: пакеты,${bonus ? " бонусы," : ""} избранное и способы входа удаляются, деньги не возвращаются. Чеки по закону хранятся обезличенно.</p>
<p class="m" style="margin-top:8px">Тек Google не Apple арқылы кірген болсаңыз — Medeo қосымшасында: Профиль → Қауіпсіздік → «Аккаунтты жою». Қосымшаңыз жоқ болса, <a href="${botUrl(cfg)}?start=support">қолдауға жазыңыз</a>.<br>Если вы входили только через Google или Apple — в приложении Medeo: Профиль → Безопасность → «Удалить аккаунт». Нет приложения — <a href="${botUrl(cfg)}?start=support">напишите в поддержку</a>.</p>
<div id="s1"><button class="btn pri" id="b1">Telegram арқылы растау · Подтвердить через Telegram</button></div>
<div id="s2" class="hide"><p class="m" style="margin:8px 0">Telegram ботын ашып, «Иә, кіремін» батырмасын басыңыз. Расталған соң осы бет өзі жалғасады.<br>Откройте бота в Telegram и нажмите «Да, войти». После подтверждения страница продолжится сама.</p><a class="btn pri" id="tglink" href="#" target="_blank" rel="noopener noreferrer">Telegram-ды ашу · Открыть Telegram</a><button class="btn sec" id="c2">Болдырмау · Отмена</button></div>
<div id="s3" class="hide"><input id="pin" type="password" inputmode="numeric" maxlength="4" placeholder="PIN (4 цифр)"><button class="btn pri" id="b3">PIN растау · Подтвердить PIN</button><button class="btn sec" id="c3">Болдырмау · Отмена</button></div>
<div id="s4" class="hide"><p id="pv" class="m" style="margin:8px 0"></p><button class="btn pri" id="b4" style="background:#d93025;color:#fff">Иә, жою · Да, удалить</button><button class="btn sec" id="c4">Болдырмау · Отмена</button></div>
<div id="ok" class="hide"><h1 style="margin-top:12px">Аккаунт жойылды</h1><p class="m">Аккаунт удалён</p></div>
<div class="err" id="err"></div></div></div>
<script>
(function(){var S=null,R=null,P=null,T=null,busyPoll=false;var $=function(i){return document.getElementById(i)};
function stopPoll(){if(T){clearInterval(T);T=null}busyPoll=false}
function logout(keep){stopPoll();var rt=R;S=null;R=null;P=null;if(rt){try{fetch("/v1/auth/logout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({refreshToken:rt}),keepalive:!!keep}).catch(function(){})}catch(e){}}}
function show(i){["s1","s2","s3","s4","ok"].forEach(function(x){$(x).classList.toggle("hide",x!==i)});$("err").textContent=""}
var M={too_many:"Тым көп әрекет · Слишком много попыток",too_many_requests:"Тым көп әрекет · Слишком много попыток",
expired:"Сілтеменің мерзімі өтті · Ссылка устарела",network:"Байланыс жоқ. Қайталап көріңіз · Нет сети. Попробуйте ещё раз",
locked:"PIN уақытша бұғатталды. Кейінірек қайталаңыз · PIN временно заблокирован. Попробуйте позже",
venue_staff:"Мекеменің жалғыз иесі алдымен рөлін береді · Сначала передайте роль владельца",
active_orders:"Алдымен белсенді тапсырысты аяқтаңыз · Сначала завершите активный заказ",
pending_refunds:"Банк қайтаруы өңделуде, аяқталғанша күтіңіз · Возврат ещё обрабатывается",
admin:"Басқару аккаунты · Аккаунт администратора",
account_not_found:"Бұл Telegram-ға Medeo аккаунты табылмады. Google не Apple арқылы кірген болсаңыз — қосымшадан немесе қолдау арқылы жойыңыз · Аккаунт Medeo для этого Telegram не найден. Если входили через Google или Apple — удалите в приложении или через поддержку",
pin_bad:"PIN қате · Неверный PIN"};
function err(e){$("err").textContent=M[e]||("Қате · Ошибка: "+e)}
function api(p,b,m,h){return fetch(p,{method:m||"POST",headers:Object.assign({"Content-Type":"application/json"},S?{Authorization:"Bearer "+S}:{},h||{}),body:b?JSON.stringify(b):undefined}).then(function(r){return r.json().catch(function(){return{ok:false,error:"network"}}).then(function(j){if(typeof j.status==="undefined")j._status=r.status;return j})}).catch(function(){return{ok:false,error:"network"}})}
function loadPv(){api("/v1/me/delete-preview",null,"GET").then(function(pv){if(!pv||!pv.ok)return;var t=[];if(pv.activePacks&&pv.activePacks.count)t.push("Пакет: "+pv.activePacks.count+" ("+pv.activePacks.value+" ₸)");if(pv.carryPacks&&pv.carryPacks.count)t.push("Көшіруде: "+pv.carryPacks.count+" ("+pv.carryPacks.value+" ₸)");${pvExtra}if(pv.blockers&&pv.blockers.length){err(pv.blockers[0]);$("b4").disabled=true}else{$("b4").disabled=false}$("pv").textContent=t.join(" · ")})}
window.addEventListener("pagehide",function(){logout(true)});
$("b1").onclick=function(){$("b1").disabled=true;api("/v1/auth/telegram/link",{}).then(function(j){$("b1").disabled=false;if(!j||!j.ok)return err((j&&j.error)||"network");var tk=j.token;$("tglink").href=j.url;show("s2");window.open(j.url,"_blank","noopener");stopPoll();
  T=setInterval(function(){if(busyPoll)return;busyPoll=true;api("/v1/auth/telegram/link/poll",{token:tk,existingOnly:true,client:{platform:"web",device:"account-delete"}}).then(function(p){busyPoll=false;if(p._status===202||p.error==="pending")return;
    if(p._status===410||p.error==="expired"){stopPoll();show("s1");err("expired");return}
    if(p._status===404||p.error==="account_not_found"){stopPoll();show("s1");err("account_not_found");return}
    if(!p.ok||!p.session){if(p.error==="network")return;stopPoll();show("s1");err(p.error);return}
    stopPoll();S=p.session.accessToken;R=p.session.refreshToken;
    api("/v1/me",null,"GET").then(function(m){if(m.user&&m.user.hasPin){show("s3")}else{show("s4");loadPv()}})})},2000)})};
$("c2").onclick=function(){stopPoll();show("s1")};
$("c3").onclick=function(){logout(false);show("s1")};
$("c4").onclick=function(){logout(false);show("s1")};
$("b3").onclick=function(){api("/v1/me/pin/verify",{pin:$("pin").value}).then(function(j){if(!j.ok)return err(j.error==="bad_pin"?"pin_bad":j.error);P=j.pinToken;show("s4");loadPv()})};
$("b4").onclick=function(){api("/v1/me",{confirm:"DELETE"},"DELETE",P?{"X-Pin-Token":P}:{}).then(function(j){if(j.ok){stopPoll();S=null;R=null;P=null;show("ok")}else if(j.error==="pin_required"){show("s3")}else err(j.error)})};
})();
</script>` }));
  });

  return r;
}
