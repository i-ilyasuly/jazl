// Бот хабарламалары (Figma «16 · Бот хабарламалары (мекеме)» 14045:11127 және «Бот хабарламалары (клиент)» 14044:12950).
// Хабар Medeo ботынан (@Mmedeo_bot) жіберіледі. Батырмадағы кілт (start) → мекенжай: links.ts startUrl — клиентке «Қосымшада ашу»,
// мекеме қызметкеріне мекеме панелі. Қосымшасы бар клиентке push барады, кілт сол күйінде беріледі (mobile/src/lib/start.ts).
// Хабар жіберілмесе (бот бұғатталған, желі) — тек журналға жазылады: негізгі әрекет (тапсырыс, шағым) ешқашан құламайды.
import { creditBreakage } from "./bonus.js";
import { branchOpenFor } from "./hours.js";
import { limitsOf, soldThisMonth } from "./limits.js";
import { CARRY_DAYS, rebuyClosed } from "./rebuy.js";
import { featureOn, getSettings } from "./settings.js";
import { sql } from "drizzle-orm";
import type { Config } from "./config.js";
import { panelPath, startUrl } from "./links.js";
import type { Db } from "./db/client.js";
import type { Push } from "./push.js";
import { langOf as langOfValue, loc, MON_EN, MONTH_EN, moneyIn, unitEn, type Lang } from "./i18n.js";

export interface Msg { chatId: number; text: string; button?: { text: string; start?: string; url?: string };
  /** Бір қатар callback батырмалары (бот өзі өңдейді: bot/handler.ts) — мысалы, пилот сұрағы «pv:<пакет>:n» */
  choices?: { text: string; data: string }[] }
export type Sender = (m: Msg) => Promise<boolean | void>;

/** Telegram Bot API арқылы жіберу. Токен журналға ешқашан жазылмайды. */
export function telegramSender(cfg: Config): Sender {
  // Тек Medeo боты (@Mmedeo_bot). Ескі @oylarbot өшірілді (Патша, 2026-11-18) — қосалқы жіберу жолы жоқ.
  const token = cfg.MINIAPP_BOT_TOKEN || cfg.BOT_TOKEN;
  return async (m) => {
    const body = {
      chat_id: m.chatId, text: m.text, link_preview_options: { is_disabled: true },
      // style: батырма түсі (Bot API 9.4, «primary» — көк); ескі клиенттер елемейді. Мәтін кәдімгі (parse_mode жоқ): атауларды экрандау қажет емес
      ...(m.choices?.length ? { reply_markup: { inline_keyboard: [m.choices.map((c) => ({ text: c.text, callback_data: c.data }))] } }
        : m.button ? { reply_markup: { inline_keyboard: [[{ text: m.button.text, url: m.button.url ?? startUrl(cfg, m.button.start ?? ""), style: "primary" }]] } } : {}),
    };
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000) });
    if (!r.ok) {
      console.warn(`notify: telegram ${r.status} ${(await r.text().catch(() => "")).slice(0, 160)}`);
      return false;
    }
    return true;
  };
}
export const noopSender: Sender = async () => {};

const tz = { timeZone: "Asia/Almaty" } as const;
const hm = (d: Date) => d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", ...tz });
const ymd = (d: Date) => d.toLocaleDateString("sv-SE", tz);
const MON = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const MON_RU = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
/** Хабарлама тілі (Патша, 2026-11-18: орыс тілі; 2026-12-23: ағылшын тілі): алушының users.lang мәні бойынша.
 *  Мәтін — қазақша не {kk, ru, en?}. Ағылшыншасы жоқ хабар (мекеме қызметкеріне, басқаруға) ағылшын тілді алушыға орысша барады. */
export type { Lang };
export type Txt = string | { kk: string; ru: string; en?: string };
export const L = (kk: string, ru: string, en?: string): Txt => ({ kk, ru, ...(en ? { en } : {}) });
const pick = (t: Txt, l: Lang) => (typeof t === "string" ? t : l === "en" ? t.en ?? t.ru : t[l]);
/** «бүгін 14:30», «ертең 14:00», «21 қараша 10:00» (орысша: «сегодня 14:30», «21 ноября 10:00»; ағылшынша: «today 14:30», «Nov 21 10:00») */
export function when(d: Date, now = new Date(), l: Lang = "kk") {
  const day = ymd(d); const t = hm(d);
  const word = (kk: string, ru: string, en: string) => (l === "en" ? en : l === "ru" ? ru : kk);
  if (day === ymd(now)) return `${word("бүгін", "сегодня", "today")} ${t}`;
  if (day === ymd(new Date(now.getTime() + 86400_000))) return `${word("ертең", "завтра", "tomorrow")} ${t}`;
  const m = Number(day.slice(5, 7)) - 1, dd = Number(day.slice(8, 10));
  return l === "en" ? `${MON_EN[m]} ${dd} ${t}` : `${dd} ${(l === "ru" ? MON_RU : MON)[m]} ${t}`;
}
/** Үш тілде бірден: уақыт мәтіні */
const whenL = (d: Date) => ({ kk: when(d, new Date(), "kk"), ru: when(d, new Date(), "ru"), en: when(d, new Date(), "en") });
/** «26.12» (Алматы) — пакет бетіндегі пішінмен бірдей; ағылшынша «Dec 26» */
const dm = (d: Date) => { const x = ymd(d); const en = `${MON_EN[Number(x.slice(5, 7)) - 1]} ${Number(x.slice(8, 10))}`; const n = `${x.slice(8, 10)}.${x.slice(5, 7)}`; return { kk: n, ru: n, en }; };
/** Ағылшынша хабардағы ұсыныс атауы: title_en ?? title_ru ?? қазақша атау (i18n.loc ережесі) */
const titleEn = (title: string, ru?: string | null, en?: string | null) => loc("en", head(title), ru, en);
const moneyEn = (n: number) => moneyIn("en", n);
export const money = (n: number) => n.toLocaleString("ru-RU").replace(/[\s,]/g, " ") + " ₸";
const short = (f: string, l: string | null) => (l ? `${f} ${l.slice(0, 1)}.` : f);
const head = (t: string) => t.split(" · ")[0];
/** Алматы уақыты бойынша сағат (0–23) */
const hourAt = (d: Date) => Number(d.toLocaleString("en-GB", { hour: "2-digit", hour12: false, ...tz })) % 24;

/** Мекеме қызметкерінің хабарландыру баптаулары (Figma «Баптаулар»); жоқ кілт — әдепкі мән */
export const venuePrefDefaults = { newOrder: true, newReview: true, daily: true, paymentSent: true, orderFailed: true, offerEnding: false, pin: false };
type VenuePref = keyof typeof venuePrefDefaults;
/** Клиенттің баптаулары (Figma «Хабарландырулар»): мерзім ескертуі т.б. */
export const clientPrefDefaults = { expiry: true, rating: true, offers: true, promo: false };

type Row = Record<string, unknown>;
export type Notifier = ReturnType<typeof makeNotifier>;

/** Басқару иесінің баптаулары (Figma «18 · Хабарлама баптаулары»). Шұғыл: complaint, payFail, pos, priceDrop. */
export const adminPrefDefaults = { complaint: true, payFail: true, pos: true, priceDrop: true, application: true, moderation: true, daily: true, weekly: false, quiet: true };
export type AdminPref = keyof typeof adminPrefDefaults;
const URGENT: AdminPref[] = ["complaint", "payFail", "pos", "priceDrop"];


export function makeNotifier(db: Db, rawSend: Sender, opts: { adminIds?: string; adminUrl?: string; panelUrl?: string; feePct?: number; push?: Push } = {}) {
  const adminTg = (opts.adminIds ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const adminUrl = (path: string) => `${(opts.adminUrl ?? "").replace(/\/$/, "")}${path}`;
  const venueUrlOf = (start?: string, venueId?: string) => {
    if (!start || !opts.panelUrl) return undefined;
    const p = panelPath(start, venueId);
    return p ? `${opts.panelUrl.replace(/\/+$/, "")}${p}` : undefined;
  };
  const rows = async <T = Row>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];
  /** Алушының тілі (users.lang): қосымшада тіл таңдалғанда PATCH /v1/me арқылы жаңартады */
  const langOf = async (chatId: number, userId?: string): Promise<Lang> => langOfValue((await rows<{ lang: string }>(userId ? sql`select lang from app.users where id = ${userId}` : sql`select lang from app.users where telegram_id = ${chatId}`))[0]?.lang);
  /** userId — аккаунт; audience: client (әдепкі) / venue (мекеме панелі) / admin (#27) */
  type Recipient = number | { chatId: number; userId?: string };
  type LMsg = { chatId: number; userId?: string; audience?: "client" | "venue" | "admin"; venueId?: string; text: Txt; button?: { text: Txt; start?: string; url?: string }; choices?: { text: Txt; data: string }[] };
  const send = async (m: LMsg) => {
    const aud = m.audience ?? "client";
    // Хабарламалар жәшігі (0046, 0063 audience): userId берілген әр хабар (сұрақ-батырмаларсыз) сақталады
    if (m.userId && !m.choices?.length) {
      const kk = typeof m.text === "string" ? m.text : m.text.kk, ru = typeof m.text === "string" ? m.text : m.text.ru, en = typeof m.text === "string" ? null : m.text.en ?? null;
      await db.execute(sql`insert into app.user_inbox (user_id, audience, venue_id, text_kk, text_ru, text_en, start, url) values (${m.userId}, ${aud}, ${m.venueId ?? null}, ${kk}, ${ru}, ${en}, ${m.button?.start ?? null}, ${m.button?.url ?? null})`)
        .catch((e) => console.warn(`notify inbox: ${(e as Error).message}`));
    }
    const plain = typeof m.text === "string" && (!m.button || typeof m.button.text === "string") && !m.choices?.some((c) => typeof c.text !== "string");
    const l = plain ? "kk" : await langOf(m.chatId, m.userId);
    const btnUrl = m.button?.url ?? (aud === "venue" ? venueUrlOf(m.button?.start, m.venueId) : undefined);

    // Мекеме қызметкері (#27): Telegram бар болса Telegram-ға (панель сілтемесімен); Telegram жоқ не қате берсе → Expo Push (Medeo Бизнес)
    if (aud === "venue") {
      let tgOk = false;
      if (m.chatId) {
        try {
          const ok = await rawSend({ chatId: m.chatId, text: pick(m.text, l), ...(m.button ? { button: { text: pick(m.button.text, l), start: m.button.start, ...(btnUrl ? { url: btnUrl } : {}) } } : {}),
            ...(m.choices ? { choices: m.choices.map((c) => ({ text: pick(c.text, l), data: c.data })) } : {}) });
          tgOk = ok !== false;
        } catch (e) { console.warn(`notify venue tg: ${(e as Error).message}`); }
      }
      if (!tgOk && m.userId && opts.push && !m.choices?.length && await opts.push.has(m.userId).catch(() => false)) {
        const data: Record<string, string> | undefined = btnUrl ? { url: btnUrl } : m.button?.start ? { start: m.button.start } : undefined;
        await opts.push.send(m.userId, { title: "Medeo Бизнес", body: pick(m.text, l), ...(data ? { data } : {}) }).catch((e) => console.warn(`notify venue push: ${(e as Error).message}`));
      }
      return;
    }

    // Клиент (#28): push сәтсіз болса (0 не қате) — Telegram-ға fallback!
    if (m.userId && opts.push && !m.choices?.length && await opts.push.has(m.userId).catch(() => false)) {
      const data: Record<string, string> | undefined = m.button?.start ? { start: m.button.start } : m.button?.url ? { url: m.button.url } : undefined;
      const pushed = await opts.push.send(m.userId, { body: pick(m.text, l), ...(data ? { data } : {}) })
        .catch((e) => { console.warn(`notify push: ${(e as Error).message}`); return 0; });
      if (pushed > 0) return;
    }
    if (!m.chatId) return;
    await rawSend({ chatId: m.chatId, text: pick(m.text, l), ...(m.button ? { button: { text: pick(m.button.text, l), start: m.button.start, url: m.button.url } } : {}),
      ...(m.choices ? { choices: m.choices.map((c) => ({ text: pick(c.text, l), data: c.data })) } : {}) });
  };
  const safe = async (what: string, f: () => Promise<void>) => { try { await f(); } catch (e) { console.warn(`notify ${what}: ${(e as Error).message}`); } };
  /** Кілт бойынша бір рет: журналда бар болса — false */
  const once = async (key: string) => (await rows(sql`insert into app.notify_log (key) values (${key}) on conflict do nothing returning key`)).length > 0;
  const sendAll = async (recs: Recipient[], m: Omit<LMsg, "chatId" | "userId">) => {
    const seen = new Set<string>();
    const list: { chatId: number; userId?: string }[] = [];
    for (const r of recs) {
      const obj = typeof r === "number" ? { chatId: r } : r;
      const k = obj.userId ? `u:${obj.userId}` : `c:${obj.chatId}`;
      if (seen.has(k)) continue;
      seen.add(k);
      list.push(obj);
    }
    await Promise.all(list.map((r) => send({ ...m, chatId: r.chatId, ...(r.userId ? { userId: r.userId } : {}) }).catch((e) => console.warn(`notify send: ${(e as Error).message}`))));
  };

  /** Мекеменің белсенді қызметкерлері: рөл, филиал, баптау бойынша сүзгі. Телефонмен тіркелгендер де (tg=null) uid арқылы кіреді (#27) */
  const staff = async (venueId: string, roles: string[], opt: { branchId?: string; pref?: VenuePref } = {}): Promise<{ chatId: number; userId: string }[]> => {
    const list = await rows<{ tg: string | null; uid: string; role: string; branch_id: string | null; prefs: Partial<Record<VenuePref, boolean>> | null }>(sql`
      select u.telegram_id as tg, u.id as uid, s.role, s.branch_id, s.prefs from app.venue_staff s join app.users u on u.id = s.user_id
      where s.venue_id = ${venueId} and s.status = 'active' and u.deleted_at is null`);
    return list.filter((x) => roles.includes(x.role) && (!opt.branchId || !x.branch_id || x.branch_id === opt.branchId)
      && (!opt.pref || ({ ...venuePrefDefaults, ...(x.prefs ?? {}) })[opt.pref])).map((x) => ({ chatId: x.tg ? Number(x.tg) : 0, userId: x.uid }));
  };

  /** Хабарға керек тапсырыс мәліметі: ұсыныс, мекеме, клиент */
  const orderOf = async (id: string) => (await rows<{ id: string; no: string; type: string; scheduled_at: Date | null; courier: boolean; choice: Record<string, string> | null; title: string; title_ru: string | null; title_en: string | null; kind: string; venue: string; venue_id: string;
    branch_id: string; address: string; pack_id: string; tg: string | null; uid: string; first_name: string; last_name: string | null }>(sql`
    select o.id, o.no, o.type, o.scheduled_at, o.courier, o.choice, f.title, f.title_ru, f.title_en, v.kind, v.name as venue, v.id as venue_id, o.branch_id, b.address, o.pack_id, u.telegram_id as tg, u.id as uid, u.first_name, u.last_name
    from app.orders o join app.packs p on p.id = o.pack_id join app.offers f on f.id = p.offer_id join app.venues v on v.id = f.venue_id join app.branches b on b.id = o.branch_id join app.users u on u.id = o.user_id where o.id = ${id}`))[0];

  /** Басқару иесіне (иелеріне): баптау және тыныш уақыт (23:00–08:00, шұғылдан басқасы жіберілмейді — таңғы қорытындыға кіреді) */
  const toAdmins = async (kind: AdminPref, text: string, button?: { text: string; path: string }, now = new Date()) => {
    if (!adminTg.length) return;
    const list = await rows<{ tg: string; uid?: string; prefs: Partial<Record<AdminPref, boolean>> | null }>(sql`select u.telegram_id as tg, u.id as uid, a.prefs from app.users u left join app.admins a on a.user_id = u.id where u.telegram_id::text in (${sql.join(adminTg.map((x) => sql`${x}`), sql`, `)})`);
    const h = hourAt(now);
    const to = list.filter((x) => { const p = { ...adminPrefDefaults, ...(x.prefs ?? {}) }; return p[kind] && (URGENT.includes(kind) || !p.quiet || (h >= 8 && h < 23)); }).map((x) => Number(x.tg));
    await sendAll(to, { audience: "admin", text, ...(button ? { button: { text: button.text, url: adminUrl(button.path) } } : {}) });
  };
  const n = {
    /** 🛒 Жаңа тапсырыс / 🗓 Жаңа жазылу → филиал кассирлері, басқарушы, иесі. movedFrom — клиент жоспарын осы уақыттан ауыстырды */
    order: (orderId: string, movedFrom?: Date) => safe("order", async () => {
      const o = await orderOf(orderId);
      if (!o) return;
      const at = o.scheduled_at ? whenL(new Date(o.scheduled_at)) : { kk: "қазір (~15 мин)", ru: "сейчас (~15 мин)" };
      const was = movedFrom ? whenL(movedFrom) : null;
      const who = short(o.first_name, o.last_name);
      const ch = o.choice && Object.keys(o.choice).length ? ` (${Object.values(o.choice).join(", ")})` : "";
      const text = was
        ? o.kind === "hair" ? L(`🔁 Жазылу ауыстырылды: ${head(o.title)}, ${at.kk} (бұрын: ${was.kk}) • ${who}`, `🔁 Запись перенесена: ${head(o.title)}, ${at.ru} (было: ${was.ru}) • ${who}`)
          : L(`🔁 Жоспар ауыстырылды, тапсырыс № ${o.no}: ${head(o.title)} ×1${ch}, алу ${at.kk} (бұрын: ${was.kk}) • ${who}`, `🔁 План перенесён, заказ № ${o.no}: ${head(o.title)} ×1${ch}, получение ${at.ru} (было: ${was.ru}) • ${who}`)
        : o.kind === "hair" && o.type === "plan"
        ? L(`🗓 Жаңа жазылу: ${head(o.title)}, ${at.kk} • ${who}`, `🗓 Новая запись: ${head(o.title)}, ${at.ru} • ${who}`)
        : L(`🛒 Жаңа тапсырыс № ${o.no}: ${head(o.title)} ×1${ch}, ${o.type === "plan" ? "алу " + at.kk : "қазір алады (~15 мин)"}${o.courier ? ", курьер" : ""} • ${who}`,
          `🛒 Новый заказ № ${o.no}: ${head(o.title)} ×1${ch}, ${o.type === "plan" ? "получение " + at.ru : "заберёт сейчас (~15 мин)"}${o.courier ? ", курьер" : ""} • ${who}`);
      await sendAll(await staff(o.venue_id, ["owner", "manager", "cashier"], { branchId: o.branch_id, pref: "newOrder" }), { audience: "venue", venueId: o.venue_id, text, button: { text: L("Ашу", "Открыть"), start: `vo_${orderId}` } });
    }),
    /** ↩️ Клиент бас тартты → сол филиалдың қызметкерлеріне: уақыт босады, дайындаудың қажеті жоқ */
    orderCancelled: (orderId: string) => safe("orderCancelled", async () => {
      const o = await orderOf(orderId);
      if (!o) return;
      const at = o.scheduled_at ? whenL(new Date(o.scheduled_at)) : null; const who = short(o.first_name, o.last_name);
      const text = o.kind === "hair" && at
        ? L(`↩️ Клиент жазылудан бас тартты: ${head(o.title)}, ${at.kk} • ${who}. Бұл уақыт босады.`, `↩️ Клиент отменил запись: ${head(o.title)}, ${at.ru} • ${who}. Это время свободно.`)
        : L(`↩️ Клиент № ${o.no} тапсырыстан бас тартты: ${head(o.title)} ×1${at ? ", " + at.kk : ""} • ${who}. Дайындаудың қажеті жоқ.`, `↩️ Клиент отменил заказ № ${o.no}: ${head(o.title)} ×1${at ? ", " + at.ru : ""} • ${who}. Готовить не нужно.`);
      await sendAll(await staff(o.venue_id, ["owner", "manager", "cashier"], { branchId: o.branch_id, pref: "newOrder" }), { audience: "venue", venueId: o.venue_id, text, button: { text: L("Ашу", "Открыть"), start: `vo_${orderId}` } });
    }),
    /** Клиентке: мекеме жоспарланған уақытты жауып тастады (orders.ts markClosedPlans) */
    planClosed: (orderId: string) => safe("planClosed", async () => {
      const o = await orderOf(orderId);
      if (!o?.scheduled_at) return;
      const at = whenL(new Date(o.scheduled_at));
      await send({ chatId: Number(o.tg ?? 0), userId: o.uid, text: L(`🚪 ${o.venue} ${at.kk} жабық болады. Жоспарыңызды басқа уақытқа тегін ауыстырыңыз не бас тартыңыз. Ештеңе істемесеңіз де, бірлігіңіз пакетке қайтады.`,
        `🚪 ${o.venue}: ${at.ru} будет закрыто. Бесплатно перенесите план на другое время или отмените его. Даже если ничего не делать, единица вернётся в пакет.`,
        `🚪 ${o.venue} will be closed ${at.en}. Move your plan to another time for free or cancel it. Even if you do nothing, the unit goes back to your pack.`), button: { text: L("Ашу", "Открыть", "Open"), start: `or_${orderId}` } });
    }),
    /** Клиентке: филиал қайта ашылды, жоспары күшінде (#12, Option A) */
    planReopened: (orderId: string) => safe("planReopened", async () => {
      const o = await orderOf(orderId);
      if (!o?.scheduled_at) return;
      const at = whenL(new Date(o.scheduled_at));
      await send({ chatId: Number(o.tg ?? 0), userId: o.uid, text: L(`✅ ${o.venue} қайта ашылды — ${at.kk} жоспарыңыз күшінде. Еске салғыштар қайта қосылды.`,
        `✅ ${o.venue} снова открылось — ваш план на ${at.ru} в силе. Напоминания снова включены.`,
        `✅ ${o.venue} reopened — your booking for ${at.en} is still active. Reminders are back on.`), button: { text: L("Ашу", "Открыть", "Open"), start: `or_${orderId}` } });
    }),
    /** Клиентке: филиал жабылды, «қазір» тапсырысын тегін бас тартуға болады (#12) */
    orderClosed: (orderId: string) => safe("orderClosed", async () => {
      const o = await orderOf(orderId);
      if (!o) return;
      await send({ chatId: Number(o.tg ?? 0), userId: o.uid, text: L(`🚪 ${o.venue} жабылды. № ${o.no} тапсырыстан тегін бас тарта аласыз — бірлігіңіз пакетке қайтады.`,
        `🚪 ${o.venue} закрылось. Заказ № ${o.no} можно отменить бесплатно — единица вернётся в пакет.`,
        `🚪 ${o.venue} closed. You can cancel order #${o.no} for free — the unit goes back to your pack.`), button: { text: L("Ашу", "Открыть", "Open"), start: `or_${orderId}` } });
    }),
    /** Мекеме қызметкерлеріне және Басқаруға: iiko-ға жіберу қатесі (#15c) */
    iikoError: (iikoOrderId: string) => safe("iikoError", async () => {
      if (!(await once(`iiko_err:${iikoOrderId}`))) return;
      const [x] = await rows<{ venue_id: string; name: string; kind: string; last_error: string | null }>(sql`
        select i.venue_id, v.name, i.kind, i.last_error from app.iiko_orders i join app.venues v on v.id = i.venue_id where i.id = ${iikoOrderId} limit 1`);
      if (!x) return;
      const err = x.last_error ? ` (${x.last_error.slice(0, 120)})` : "";
      const text = L(`⚠️ iiko-ға ${x.kind === "order" ? "тапсырыс" : "QR-қолдану"} жіберілмеді${err}. Баптауды тексеріп, қайта жіберіңіз.`,
        `⚠️ Не удалось отправить ${x.kind === "order" ? "заказ" : "использование QR"} в iiko${err}. Проверьте настройки и повторите отправку.`,
        `⚠️ Could not send ${x.kind === "order" ? "order" : "QR redemption"} to iiko${err}. Please check settings and retry.`);
      await sendAll(await staff(x.venue_id, ["owner"], { pref: "orderFailed" }), { audience: "venue", venueId: x.venue_id, text, button: { text: L("iiko баптауы", "Настройки iiko"), start: "v_iiko" } });
      await toAdmins("pos", `⚠️ iiko қатесі · ${x.name}${err}`);
    }),
    /** Клиентке: мекеме тапсырысты орындамады, бірлік қайтты (orders.ts closeStaleOrders) */
    orderFailed: (orderId: string) => safe("orderFailed", async () => {
      const o = await orderOf(orderId);
      if (!o) return;
      await send({ chatId: Number(o.tg ?? 0), userId: o.uid, text: L(`↩️ ${o.venue} № ${o.no} тапсырысыңызды орындамады. 1 бірлік пакетіңізге қайтты.`, `↩️ ${o.venue} не выполнило заказ № ${o.no}. 1 единица вернулась в ваш пакет.`, `↩️ ${o.venue} didn’t fulfil order #${o.no}. 1 unit is back in your pack.`),
        button: { text: L("Пакетті ашу", "Открыть пакет", "Open pack"), start: `pk_${o.pack_id}` } });
    }),
    /** Клиентке: дайын тапсырыс алынбады (missed) (#28) */
    orderMissed: (orderId: string) => safe("orderMissed", async () => {
      const o = await orderOf(orderId);
      if (!o) return;
      await send({ chatId: Number(o.tg ?? 0), userId: o.uid, text: L(`⏰ № ${o.no} тапсырыс (${o.venue}) уақытында алынбады. Бірлік есептелді.`, `⏰ Заказ № ${o.no} (${o.venue}) не забрали вовремя. Единица списана.`, `⏰ Order #${o.no} at ${o.venue} was not picked up in time. The unit was counted.`),
        button: { text: L("Тапсырысты ашу", "Открыть заказ", "Open order"), start: `or_${orderId}` } });
    }),
    /** Клиентке: кассир не Басқару қолдануды болдырмады, бірлік қайтты (#28) */
    redemptionCancelled: (packId: string, units: number) => safe("redemptionCancelled", async () => {
      const [p] = await rows<{ tg: string | null; uid: string; venue: string; title: string; title_ru: string | null; title_en: string | null; unit_name: string }>(sql`
        select u.telegram_id as tg, u.id as uid, v.name as venue, f.title, f.title_ru, f.title_en, f.unit_name
        from app.packs p join app.offers f on f.id = p.offer_id join app.venues v on v.id = f.venue_id join app.users u on u.id = p.user_id where p.id = ${packId}`);
      if (!p) return;
      const uName = p.unit_name || "дана";
      await send({ chatId: Number(p.tg ?? 0), userId: p.uid, text: L(`↩️ ${p.venue}: «${head(p.title)}» қолдануы болдырылмады. ${units} ${uName} пакетіңізге қайтты.`,
        `↩️ ${p.venue}: списание по «${p.title_ru ?? head(p.title)}» отменено. ${units} ед. вернулось в пакет.`,
        `↩️ ${p.venue}: your “${titleEn(p.title, p.title_ru, p.title_en)}” use was cancelled. ${units} ${unitEn(uName, units)} returned to your pack.`),
        button: { text: L("Пакетті ашу", "Открыть пакет", "Open pack"), start: `pk_${packId}` } });
    }),
    /** Мекемеге: тапсырыс орындалмай автоматты жабылды (#27, #28) */
    venueOrderFailed: (orderId: string) => safe("venueOrderFailed", async () => {
      const o = await orderOf(orderId);
      if (!o) return;
      const text = L(`⚠️ Тапсырыс № ${o.no} (${head(o.title)}) мерзімінде орындалмады — автоматты жабылып, 1 бірлік клиентке қайтты.`,
        `⚠️ Заказ № ${o.no} (${head(o.title)}) не выполнен вовремя — закрыт автоматически, 1 единица вернулась клиенту.`);
      await sendAll(await staff(o.venue_id, ["owner", "manager"], { branchId: o.branch_id, pref: "orderFailed" }), { audience: "venue", venueId: o.venue_id, text, button: { text: L("Ашу", "Открыть"), start: `vo_${orderId}` } });
    }),
    /** Клиентке: Басқару пакетті ұзартты, бонус берді не қолдануды қайтарды (#28) */
    adminPackChanged: (packId: string, kind: "extend" | "bonus" | "refund_use", info: { days?: number; amount?: number; units?: number }) => safe("adminPackChanged", async () => {
      const [p] = await rows<{ tg: string | null; uid: string; title: string; title_ru: string | null; title_en: string | null; unit_name: string }>(sql`
        select u.telegram_id as tg, u.id as uid, f.title, f.title_ru, f.title_en, f.unit_name
        from app.packs p join app.offers f on f.id = p.offer_id join app.users u on u.id = p.user_id where p.id = ${packId}`);
      if (!p) return;
      const t = head(p.title), tr = p.title_ru ?? t, te = titleEn(p.title, p.title_ru, p.title_en);
      if (kind === "extend") {
        const d = info.days ?? 0;
        await send({ chatId: Number(p.tg ?? 0), userId: p.uid, text: L(`📅 Қолдау қызметі «${t}» пакетіңіздің мерзімін +${d} күнге ұзартты.`, `📅 Поддержка продлила ваш пакет «${tr}» на +${d} дн.`, `📅 Support extended your “${te}” pack by +${d} days.`),
          button: { text: L("Пакетті ашу", "Открыть пакет", "Open pack"), start: `pk_${packId}` } });
      } else if (kind === "bonus") {
        const a = info.amount ?? 0;
        await send({ chatId: Number(p.tg ?? 0), userId: p.uid, text: L(`🎁 Сізге ${money(a)} Medeo бонусы берілді!`, `🎁 Вам начислен бонус Medeo: ${money(a)}!`, `🎁 You received a ${moneyEn(a)} Medeo bonus!`),
          button: { text: L("Бонусты көру", "Посмотреть бонус", "View bonus"), start: "p_bonus" } });
      } else {
        const u = info.units ?? 0, un = p.unit_name || "дана";
        await send({ chatId: Number(p.tg ?? 0), userId: p.uid, text: L(`↩️ Қолдау қызметі «${t}» қолдануын болдырмады: ${u} ${un} пакетіңізге қайтты.`, `↩️ Поддержка отменила списание по «${tr}»: ${u} ед. вернулось в пакет.`, `↩️ Support cancelled a use on “${te}”: ${u} ${unitEn(un, u)} returned to your pack.`),
          button: { text: L("Пакетті ашу", "Открыть пакет", "Open pack"), start: `pk_${packId}` } });
      }
    }),
    /** Клиентке: мекеме пікіріңізге жауап берді (#28) */
    reviewReplied: (venueId: string, userId: string, reply: string) => safe("reviewReplied", async () => {
      const [x] = await rows<{ tg: string | null; uid: string; name: string; slug: string }>(sql`select u.telegram_id as tg, u.id as uid, v.name, v.slug from app.users u, app.venues v where u.id = ${userId} and v.id = ${venueId} and u.deleted_at is null`);
      if (!x) return;
      await send({ chatId: Number(x.tg ?? 0), userId: x.uid, text: L(`💬 ${x.name} пікіріңізге жауап берді: «${reply.slice(0, 200)}».`, `💬 ${x.name} ответило на ваш отзыв: «${reply.slice(0, 200)}».`, `💬 ${x.name} replied to your review: “${reply.slice(0, 200)}”.`),
        button: { text: L("Мекемені ашу", "Открыть заведение", "Open place"), start: `venue_${x.slug}` } });
    }),
    /** Жіберушіге: сыйлық қабылданды не мерзімі өтіп қайтты (#28) */
    giftUpdated: (giftId: string, kind: "accepted" | "returned") => safe("giftUpdated", async () => {
      if (!(await featureOn(db, "gifts"))) return;
      const [g] = await rows<{ tg: string | null; uid: string; code: string; pack_id: string; days: number; title: string; title_ru: string | null; title_en: string | null; first_name: string | null; last_name: string | null }>(sql`
        select s.telegram_id as tg, s.id as uid, g.code, g.pack_id, greatest(1, round(extract(epoch from (g.expires_at - g.created_at)) / 86400))::int as days,
          f.title, f.title_ru, f.title_en, r.first_name, r.last_name
        from app.gifts g join app.users s on s.id = g.from_user_id join app.packs p on p.id = g.pack_id join app.offers f on f.id = p.offer_id
        left join app.users r on r.id = g.to_user_id where g.id = ${giftId} and s.deleted_at is null`);
      if (!g) return;
      const t = head(g.title), tr = g.title_ru ?? t, te = titleEn(g.title, g.title_ru, g.title_en);
      if (kind === "accepted") {
        const who = g.first_name ? short(g.first_name, g.last_name) : null;
        await send({ chatId: Number(g.tg ?? 0), userId: g.uid, text: L(`🎉 ${who ?? "Алушы"} сыйлығыңызды қабылдады: «${t}».`, `🎉 ${who ?? "Получатель"} принял ваш подарок: «${tr}».`, `🎉 ${who ?? "The recipient"} accepted your gift: “${te}”.`),
          button: { text: L("Сыйлықты ашу", "Открыть подарок", "Open gift"), start: `gift_${g.code}` } });
      } else {
        const d = Number(g.days || 7);
        await send({ chatId: Number(g.tg ?? 0), userId: g.uid, text: L(`↩️ «${t}» сыйлығы ${d} күнде қабылданбады — пакет өзіңізге қайтты.`, `↩️ Подарок «${tr}» не приняли за ${d} дней — пакет вернулся к вам.`, `↩️ Your “${te}” gift wasn’t accepted within ${d} days — the pack is back in your account.`),
          button: { text: L("Пакетті ашу", "Открыть пакет", "Open pack"), start: `pk_${g.pack_id}` } });
      }
    }),
    /** Клиентке: қайтару нәтижесі (вебхуктан done/failed) (#28) */
    refundResolved: (paymentId: string, status: "done" | "failed") => safe("refundResolved", async () => {
      const [p] = await rows<{ tg: string | null; uid: string; amount: number; last_refund: number | null; pack_id: string | null }>(sql`
        select u.telegram_id as tg, u.id as uid, pay.amount, (pay.meta->>'lastRefund')::int as last_refund, pay.pack_id
        from app.payments pay join app.users u on u.id = pay.user_id where pay.id = ${paymentId} and u.deleted_at is null`);
      if (!p) return;
      const sum = Number(p.last_refund ?? p.amount);
      if (status === "done") {
        await send({ chatId: Number(p.tg ?? 0), userId: p.uid, text: L(`✅ ${money(sum)} картаңызға қайтарылды.`, `✅ ${money(sum)} возвращено на вашу карту.`, `✅ ${moneyEn(sum)} has been refunded to your card.`),
          ...(p.pack_id ? { button: { text: L("Пакетті ашу", "Открыть пакет", "Open pack"), start: `pk_${p.pack_id}` } } : {}) });
      } else {
        await send({ chatId: Number(p.tg ?? 0), userId: p.uid, text: L(`⚠️ ${money(sum)} қайтаруы өтпеді. Қолдау қызметі тексеріп жатыр.`, `⚠️ Возврат ${money(sum)} не прошёл. Поддержка уже проверяет.`, `⚠️ The ${moneyEn(sum)} refund didn’t go through. Support is checking it.`),
          ...(p.pack_id ? { button: { text: L("Пакетті ашу", "Открыть пакет", "Open pack"), start: `pk_${p.pack_id}` } } : {}) });
      }
    }),

    /** Клиентке: тапсырыс дайын */
    orderReady: (orderId: string) => safe("orderReady", async () => {
      const [o] = await rows<{ tg: string; uid?: string; no: string; code: string; name: string; pack_id: string }>(sql`
        select u.telegram_id as tg, u.id as uid, o.no, o.code, v.name, o.pack_id from app.orders o join app.users u on u.id = o.user_id join app.branches b on b.id = o.branch_id join app.venues v on v.id = b.venue_id where o.id = ${orderId}`);
      if (o) await send({ chatId: Number(o.tg), userId: o.uid, text: L(`🍽 Тапсырыс № ${o.no} дайын — ${o.name}. Кассаға кодыңызды айтыңыз: ${o.code}.`, `🍽 Заказ № ${o.no} готов — ${o.name}. Назовите на кассе код: ${o.code}.`, `🍽 Order #${o.no} is ready at ${o.name}. Tell the cashier your code: ${o.code}.`), button: { text: L("Кодты көру", "Показать код", "Show code"), start: `or_${orderId}` } });
    }),

    /** Жіберушіге: алушы сыйлыққа «Рақмет» айтты (Duet 2 · 18, алушы беті) */
    giftThanks: (giftId: string) => safe("giftThanks", async () => {
      if (!(await getSettings(db)).features.gifts) return;
      const [g] = await rows<{ tg: string | null; uid: string; title: string; title_ru: string | null; title_en: string | null; first_name: string | null; last_name: string | null }>(sql`
        select s.telegram_id as tg, s.id as uid, f.title, f.title_ru, f.title_en, r.first_name, r.last_name from app.gifts g join app.users s on s.id = g.from_user_id
        join app.packs p on p.id = g.pack_id join app.offers f on f.id = p.offer_id left join app.users r on r.id = g.thanked_by where g.id = ${giftId}`);
      if (!g) return;
      const who = g.first_name ? short(g.first_name, g.last_name) : null;
      await send({ chatId: Number(g.tg ?? 0), userId: g.uid,
        text: L(`🙏 ${who ?? "Алушы"} сыйлығыңызға рақмет айтты: «${head(g.title)}».`, `🙏 ${who ?? "Получатель"} благодарит вас за подарок: «${g.title_ru ?? head(g.title)}».`, `🙏 ${who ?? "The recipient"} thanked you for your gift: “${titleEn(g.title, g.title_ru, g.title_en)}”.`) });
    }),
    /** Клиентке: ✅ Қолданылды (Figma клиент хабарламасы) */
    used: (redemptionId: string, receiptNo: string) => safe("used", async () => {
      const [x] = await rows<{ tg: string; uid?: string; name: string; units: number; left: number; unit_name: string }>(sql`
        select u.telegram_id as tg, u.id as uid, v.name, r.units, p.units_left as left, f.unit_name from app.redemptions r join app.packs p on p.id = r.pack_id
        join app.offers f on f.id = p.offer_id join app.venues v on v.id = f.venue_id join app.users u on u.id = p.user_id where r.id = ${redemptionId}`);
      if (x) await send({ chatId: Number(x.tg), userId: x.uid, text: L(`✅ Қолданылды: ${x.name} · ${x.units} ${x.unit_name || "дана"}. Пакетте ${x.left} ${x.unit_name || "дана"} қалды. Чек ${receiptNo}.`,
        `✅ Использовано: ${x.name} · ${x.units} ед. В пакете осталось ${x.left} ед. Чек ${receiptNo}.`,
        `✅ Used: ${x.name} · ${x.units} ${unitEn(x.unit_name || "дана", x.units)}. ${x.left} ${unitEn(x.unit_name || "дана", x.left)} left in your pack. Receipt ${receiptNo}.`) });
    }),

    /** ⚠️ Жаңа шағым → иесі мен басқарушы (complaintHours ішінде жауап) */
    complaint: (id: string, hours?: number) => safe("complaint", async () => {
      const [x] = await rows<{ venue_id: string; reason: string | null; created_at: Date; used_at: Date | null }>(sql`
        select c.venue_id, c.reason, c.created_at, coalesce(r.created_at, od.done_at, od.scheduled_at, od.created_at) as used_at
        from app.complaints c left join app.redemptions r on r.id = c.redemption_id left join app.orders od on od.id = c.order_id where c.id = ${id}`);
      if (!x) return;
      const h = hours ?? (await getSettings(db)).complaintHours;
      const reason = x.reason === "refused" ? { kk: "мекеме қабылдамады", ru: "заведение не приняло" } : { kk: (x.reason ?? "шағым").toLowerCase(), ru: (x.reason ?? "жалоба").toLowerCase() };
      const used = x.used_at ? whenL(new Date(x.used_at)) : null;
      await sendAll(await staff(x.venue_id, ["owner", "manager"]), { audience: "venue", venueId: x.venue_id, text: L(`⚠️ Жаңа шағым: ${reason.kk}${used ? ` (${used.kk})` : ""}. ${h} сағат ішінде жауап беріңіз.`, `⚠️ Новая жалоба: ${reason.ru}${used ? ` (${used.ru})` : ""}. Ответьте в течение ${h} часов.`), button: { text: L("Қарау", "Посмотреть"), start: `vc_${id}` } });
    }),

    /** Клиентке: шағымға жауап */
    complaintDone: (id: string, returned: number) => safe("complaintDone", async () => {
      const [x] = await rows<{ tg: string; uid?: string; status: string; reply: string | null; name: string; pack_id: string }>(sql`
        select u.telegram_id as tg, u.id as uid, c.status, c.reply, v.name, c.pack_id from app.complaints c join app.users u on u.id = c.user_id join app.venues v on v.id = c.venue_id where c.id = ${id}`);
      if (!x) return;
      const text = x.status === "refunded"
        ? L(`✅ ${x.name} шағымыңызды қанағаттандырды: ${returned} дана пакетіңізге қайтарылды.${x.reply ? ` Жауабы: «${x.reply}»` : ""}`, `✅ ${x.name} удовлетворило вашу жалобу: ${returned} ед. возвращено в пакет.${x.reply ? ` Ответ: «${x.reply}»` : ""}`,
          `✅ ${x.name} accepted your complaint: ${returned} ${unitEn("бірлік", returned)} returned to your pack.${x.reply ? ` Their reply: “${x.reply}”` : ""}`)
        : L(`💬 ${x.name} шағымыңызға жауап берді: «${x.reply ?? ""}». Келіспесеңіз — Medeo қолдауына жазыңыз.`, `💬 ${x.name} ответило на вашу жалобу: «${x.reply ?? ""}». Если не согласны — напишите в поддержку Medeo.`,
          `💬 ${x.name} replied to your complaint: “${x.reply ?? ""}”. If you disagree, write to Medeo support.`);
      await send({ chatId: Number(x.tg), userId: x.uid, text, button: { text: L("Пакетті ашу", "Открыть пакет", "Open pack"), start: `pk_${x.pack_id}` } });
    }),

    /** 👤 Жаңа қызметкер шақыру кодымен кірді → иесі растайды */
    staffRequest: (venueId: string, userId: string) => safe("staffRequest", async () => {
      const [u] = await rows<{ first_name: string; last_name: string | null }>(sql`select first_name, last_name from app.users where id = ${userId}`);
      if (u) await sendAll(await staff(venueId, ["owner"]), { audience: "venue", venueId, text: L(`👤 ${short(u.first_name, u.last_name)} командаға қосылуды сұрайды. Растасаңыз, кассир режимі ашылады.`, `👤 ${short(u.first_name, u.last_name)} просит добавить его в команду. После подтверждения откроется режим кассира.`), button: { text: L("Қарау", "Посмотреть"), start: "v_team" } });
    }),
    /** Қызметкерге: иесі растады */
    staffApproved: (venueId: string, userId: string) => safe("staffApproved", async () => {
      const [x] = await rows<{ tg: string; uid?: string; name: string }>(sql`select u.telegram_id as tg, u.id as uid, v.name from app.users u, app.venues v where u.id = ${userId} and v.id = ${venueId}`);
      if (x) await send({ chatId: Number(x.tg ?? 0), userId: x.uid, audience: "venue", venueId, text: L(`✅ Сізді «${x.name}» командасына қабылдады. Кассир режимі ашық.`, `✅ Вас приняли в команду «${x.name}». Режим кассира открыт.`), button: { text: L("Ашу", "Открыть"), start: "v_home" } });
    }),

    /** ⭐ Жаңа пікір → иесі мен басқарушы («Жаңа пікір» баптауы) */
    review: (venueId: string, stars: number, text: string | null) => safe("review", async () => {
      await sendAll(await staff(venueId, ["owner", "manager"], { pref: "newReview" }), { audience: "venue", venueId, text: L(`⭐ Жаңа пікір: ${"★".repeat(stars)}${"☆".repeat(5 - stars)}${text ? ` — «${text.slice(0, 200)}»` : ""}`, `⭐ Новый отзыв: ${"★".repeat(stars)}${"☆".repeat(5 - stars)}${text ? ` — «${text.slice(0, 200)}»` : ""}`), button: { text: L("Жауап беру", "Ответить"), start: "v_reviews" } });
    }),

    /** Өтінім нәтижесі (мақұлданды / түзету керек / қабылданбады) — күй өзгерген соң бір рет */
    application: (appId: string) => safe("application", async () => {
      const [a] = await rows<{ status: string; note: string | null; tg: string | null; uid?: string; name: string | null; venue_id: string | null }>(sql`
        select a.status, a.note, u.telegram_id as tg, u.id as uid, coalesce(v.name, a.data->>'name') as name, a.venue_id from app.venue_applications a join app.users u on u.id = a.user_id left join app.venues v on v.id = a.venue_id where a.id = ${appId}`);
      if (!a || !["approved", "need_info", "rejected"].includes(a.status) || !(await once(`app:${appId}:${a.status}`))) return;
      const nm = a.name ? `«${a.name}» ` : "";
      const m = a.status === "approved" ? { text: L(`🎉 Өтінім мақұлданды! ${nm}Medeo-ға қосылды. Енді бірінші ұсынысты жариялаңыз.`, `🎉 Заявка одобрена! ${nm}подключено к Medeo. Теперь опубликуйте первое предложение.`), button: { text: L("Мекемеге өту", "Перейти к заведению"), start: "v_home" } }
        : a.status === "need_info" ? { text: L(`✏️ Өтінімге түзету керек${a.note ? `: ${a.note}` : "."}`, `✏️ Заявку нужно исправить${a.note ? `: ${a.note}` : "."}`), button: { text: L("Түзету", "Исправить"), start: "v_apply" } }
        : { text: L(`Өтінім қабылданбады${a.note ? `: ${a.note}` : "."} Сұрағыңыз болса — қолдауға жазыңыз.`, `Заявка отклонена${a.note ? `: ${a.note}` : "."} Если есть вопросы — напишите в поддержку.`), button: { text: L("Толығырақ", "Подробнее"), start: "v_apply" } };
      await send({ chatId: Number(a.tg ?? 0), userId: a.uid, audience: "venue", ...(a.venue_id ? { venueId: a.venue_id } : {}), ...m });
    }),

    /** Medeo Басқару «Хабарлама жазу»: мекеме иесіне (иелеріне) не нақты пайдаланушыға */
    /** Автожаңарту (Патша, 2026-11-18): жаңа пакет алынды не тоқтады (себебі) → клиентке */
    autoRenew: (userId: string, title: string, titleRu: string | null, r: { ok: true; amount: number; packId: string } | { ok: false; why: "card" | "price" | "unavailable" | "payment" | "limit" }, titleEnRaw?: string | null) => safe("autoRenew", async () => {
      const [u] = await rows<{ tg: string; uid?: string }>(sql`select telegram_id as tg, id as uid from app.users where id = ${userId}`);
      if (!u) return;
      const t = head(title), tr = titleRu ?? head(title), te = titleEn(title, titleRu, titleEnRaw);
      if (r.ok) { await send({ chatId: Number(u.tg), userId: u.uid, text: L(`🔁 «${t}» пакеті автоматты жаңарды: картаңыздан ${money(r.amount)} алынды. Қалған бірліктер жаңа пакетке көшті. Автожаңартуды пакет бетінде өшіруге болады.`, `🔁 Пакет «${tr}» продлён автоматически: с карты списано ${money(r.amount)}. Оставшиеся единицы перенесены в новый пакет. Автопродление можно отключить на странице пакета.`,
        `🔁 Your “${te}” pack renewed automatically: ${moneyEn(r.amount)} was charged to your card. What was left moved to the new pack. You can turn off auto-renewal on the pack page.`), button: { text: L("Пакетті ашу", "Открыть пакет", "Open pack"), start: `pk_${r.packId}` } }); return; }
      const why = { card: { kk: "сақталған карта өшірілген", ru: "сохранённая карта удалена", en: "your saved card was removed" }, price: { kk: "мекеме бағаны көтерген", ru: "заведение повысило цену", en: "the place raised the price" }, unavailable: { kk: "ұсыныс қазір сатылмайды", ru: "предложение сейчас не продаётся", en: "the offer isn't on sale right now" }, payment: { kk: "банк төлемді өткізбеді (растау не қаражат керек)", ru: "банк не провёл платёж (нужно подтверждение или средства)", en: "the bank didn't process the payment (it needs confirmation or funds)" },
        limit: { kk: "мекеменің осы айғы пакет лимиті таусылды (не бір адамға шекке жеттіңіз)", ru: "лимит пакетов заведения на этот месяц исчерпан (или достигнут лимит на человека)", en: "the place's pack limit for this month has run out (or you've reached the per-person limit)" } }[r.why];
      if (r.why === "limit") { await send({ chatId: Number(u.tg), userId: u.uid, text: L(`⏳ «${t}» пакетін бұл айда жаңарта алмадық: ${why.kk}. Ақша алынған жоқ. Автожаңарту өшпеді — келесі айдың 1-інде өзі қайта көреді.`,
        `⏳ Пакет «${tr}» не удалось продлить в этом месяце: ${why.ru}. Деньги не списаны. Автопродление не отключено — 1-го числа следующего месяца попробуем снова.`,
        `⏳ We couldn't renew your “${te}” pack this month: ${why.en}. You weren't charged. Auto-renewal is still on, and we'll try again on the 1st of next month.`), button: { text: L("Пакеттерім", "Мои пакеты", "My packs"), start: "p_packs" } }); return; }
      await send({ chatId: Number(u.tg), userId: u.uid, text: L(`⏸ «${t}» пакетінің автожаңартуы тоқтады: ${why.kk}. Ақша алынған жоқ. Қаласаңыз, пакетті қолмен қайта алыңыз.`, `⏸ Автопродление пакета «${tr}» остановлено: ${why.ru}. Деньги не списаны. При желании купите пакет заново вручную.`,
        `⏸ Auto-renewal for your “${te}” pack has stopped: ${why.en}. You weren't charged. You can buy the pack again yourself anytime.`), button: { text: L("Қайта алу", "Купить снова", "Buy again"), start: "p_packs" } });
    }),
    /** Комиссия деңгейі өзгерді (рейтинг өсті не түсті) → иесіне (Патша, 2026-11-18) */
    feeTier: (venueId: string, pct: number, prev: number, rating: number) => safe("feeTier", async () => {
      const r = rating.toFixed(1);
      const text = pct < prev
        ? L(`🎉 Құттықтаймыз! Рейтингіңіз ${r} — Medeo комиссиясы ${prev}%-дан ${pct}%-ға түсті. Жаңа қолданулар осы комиссиямен есептеледі.`, `🎉 Поздравляем! Ваш рейтинг ${r} — комиссия Medeo снижена с ${prev}% до ${pct}%. Новые использования считаются по этой ставке.`)
        : L(`ℹ️ Рейтингіңіз ${r} — комиссия ${pct}%-ға оралды. Рейтинг қайта өссе, комиссия қайта азаяды.`, `ℹ️ Ваш рейтинг ${r} — комиссия вернулась к ${pct}%. Когда рейтинг снова вырастет, комиссия снова снизится.`);
      await sendAll(await staff(venueId, ["owner"]), { audience: "venue", venueId, text, button: { text: L("Ашу", "Открыть"), start: "v_home" } });
    }),
    toVenue: async (venueId: string, text: string, opt?: { pref?: VenuePref }) => { const to = await staff(venueId, ["owner"], opt?.pref ? { pref: opt.pref } : {}); await sendAll(to, { audience: "venue", venueId, text: `✉️ Medeo: ${text}`, button: { text: L("Ашу", "Открыть"), start: "v_home" } }); return to.length; },
    toUser: async (userId: string, text: string, start?: string) => {
      const [u] = await rows<{ tg: string; uid?: string }>(sql`select telegram_id as tg, id as uid from app.users where id = ${userId}`);
      if (u) await send({ chatId: Number(u.tg), userId: u.uid, text: `✉️ Medeo: ${text}`, ...(start ? { button: { text: L("Ашу", "Открыть", "Open"), start } } : {}) }).catch(() => null);
    },
    /** Клиентке: қолдау қызметі PIN-кодты тастады */
    pinReset: (userId: string) => safe("pinReset", async () => {
      const [u] = await rows<{ tg: string | null; uid: string }>(sql`select telegram_id as tg, id as uid from app.users where id = ${userId}`);
      if (u) await send({ chatId: Number(u.tg ?? 0), userId: u.uid, text: L("🔓 Қолдау қызметі өтінішіңіз бойынша PIN-кодыңызды тастады. Қаласаңыз, «Қауіпсіздік» бөлімінде жаңасын қоя аласыз. Бұл сіз емес болсаңыз — қолдауға хабарласыңыз.",
        "🔓 Поддержка сбросила ваш PIN-код по вашему обращению. При желании задайте новый в разделе «Безопасность». Если это были не вы — свяжитесь с поддержкой.",
        "🔓 Support reset your PIN as requested. You can set a new one in Security anytime. If this wasn't you, please contact support.") });
    }),
    /** Мекемеге: ұсыныс тексерілді (жарияланды / түзету керек / тоқтатылды) */
    offerReviewed: (offerId: string, result: "approved" | "fix" | "stopped", note?: string) => safe("offerReviewed", async () => {
      const [o] = await rows<{ venue_id: string; title: string }>(sql`select venue_id, title from app.offers where id = ${offerId}`);
      if (!o) return;
      const t = head(o.title);
      const text = result === "approved" ? L(`✅ «${t}» ұсынысы тексеруден өтіп, жарияланды.`, `✅ Предложение «${t}» прошло проверку и опубликовано.`)
        : result === "fix" ? L(`✏️ «${t}» ұсынысына түзету керек: ${note ?? ""}`, `✏️ Предложение «${t}» нужно исправить: ${note ?? ""}`)
        : L(`⛔ «${t}» ұсынысын Medeo тоқтатты${note ? `: ${note}` : "."}`, `⛔ Medeo приостановил предложение «${t}»${note ? `: ${note}` : "."}`);
      await sendAll(await staff(o.venue_id, ["owner", "manager"]), { audience: "venue", venueId: o.venue_id, text, button: { text: L("Ашу", "Открыть"), start: "v_home" } });
    }),
    /** Мекемеге: Medeo тоқтатты / қайта қосты */
    venueStatus: (venueId: string, paused: boolean, note?: string) => safe("venueStatus", async () => {
      await sendAll(await staff(venueId, ["owner", "manager"]), { audience: "venue", venueId, text: paused ? L(`⛔ Мекеме уақытша тоқтатылды${note ? `: ${note}` : "."} Сатылған пакеттерге қызмет көрсету жалғасады.`, `⛔ Заведение временно приостановлено${note ? `: ${note}` : "."} Обслуживание проданных пакетов продолжается.`)
        : L("✅ Мекеме қайта іске қосылды. Жаңа пакеттер сатылады.", "✅ Заведение снова работает. Новые пакеты продаются."), button: { text: L("Ашу", "Открыть"), start: "v_home" } });
    }),

    /** Басқаруға: жаңа мекеме өтінімі (Figma 18) */
    adminApplication: (appId: string) => safe("adminApplication", async () => {
      const [a] = await rows<{ name: string | null; kind: string | null; docs: number }>(sql`select a.data->>'name' as name, a.data->>'kind' as kind, (select count(distinct kind) from app.venue_docs d where d.application_id = a.id)::int as docs from app.venue_applications a where a.id = ${appId}`);
      if (!a) return;
      const kinds: Record<string, string> = { food: "Тағамдар", coffee: "Кофе", hair: "Шаштараз" };
      await toAdmins("application", `🏪 Жаңа мекеме өтінімі\n${a.name ?? "Атаусыз"} · ${kinds[a.kind ?? ""] ?? "—"}. Құжаттар: ${a.docs} / 4 жүктелген.`, { text: "Өтінімді ашу", path: `/applications/${appId}` });
    }),
    /** Басқаруға: сайттағы «Өтінім қалдырыңыз» формасы (мекеме иесі хабарласуды сұрады) */
    adminSiteLead: (l: { no: number; venue: string; kind: string; name: string; phone: string; pos: string | null; lang: string }) => safe("adminSiteLead", async () => {
      const kinds: Record<string, string> = { food: "Тағам", coffee: "Кофехана", hair: "Шаштараз" };
      await toAdmins("application", `🌐 Сайттан өтінім №${l.no}\n${l.venue} · ${kinds[l.kind] ?? l.kind}\n${l.name} · ${l.phone}${l.pos ? `\nКасса: ${l.pos}` : ""} · ${l.lang === "ru" ? "орысша" : l.lang === "en" ? "ағылшынша" : "қазақша"}\nХабарласып, 15 минутта көрсетіңіз.`);
    }),
    /** Басқаруға: жаңа шағым (шұғыл) */
    adminComplaint: (id: string, hours: number) => safe("adminComplaint", async () => {
      const [x] = await rows<{ no: number; first_name: string; last_name: string | null; venue: string; reason: string | null; created_at: Date }>(sql`select (select count(*) from app.complaints c2 where c2.created_at <= c.created_at)::int as no, u.first_name, u.last_name, v.name as venue, c.reason, c.created_at
        from app.complaints c join app.users u on u.id = c.user_id join app.venues v on v.id = c.venue_id where c.id = ${id}`);
      if (!x) return;
      await toAdmins("complaint", `💬 Жаңа шағым №${x.no}\n${short(x.first_name, x.last_name)} · ${x.venue}${x.reason ? ` · ${x.reason.toLowerCase()}` : ""}. Шешім мерзімі: ${when(new Date(new Date(x.created_at).getTime() + hours * 3600_000))}.`, { text: "Шағымды ашу", path: `/complaints/${id}` });
    }),
    /** Басқаруға: ұсыныс модерацияға түсті */
    adminModeration: (offerId: string) => safe("adminModeration", async () => {
      const [o] = await rows<{ title: string; venue: string; price: number }>(sql`select o.title, v.name as venue, o.price from app.offers o join app.venues v on v.id = o.venue_id where o.id = ${offerId}`);
      if (o) await toAdmins("moderation", `🏷 Модерацияға ұсыныс түсті\n${o.title} · ${o.venue} · ${money(o.price)}`, { text: "Тексеру", path: `/offers/${offerId}` });
    }),
    /** Басқаруға: мекеме «қабылдамады» шағымдарынан автоматты тоқтатылды (шұғыл) */
    adminAutoPause: (venueId: string, users: number) => safe("adminAutoPause", async () => {
      const [v] = await rows<{ name: string }>(sql`select name from app.venues where id = ${venueId}`);
      if (v) await toAdmins("complaint", `⛔ ${v.name} автоматты тоқтатылды: 30 күнде ${users} клиент «мекеме қабылдамады» деп шағымданды. Тексеріп, қайта қосыңыз не жабыңыз.`, { text: "Мекемені ашу", path: `/venues/${venueId}` });
    }),

    /** Басқаруға: бағаның күрт түсуі (30%-дан артық, шұғыл) */
    adminPriceDrop: (offerId: string, from: number, to: number) => safe("adminPriceDrop", async () => {
      const [o] = await rows<{ title: string; venue: string }>(sql`select o.title, v.name as venue from app.offers o join app.venues v on v.id = o.venue_id where o.id = ${offerId}`);
      if (o) await toAdmins("priceDrop", `📉 Баға күрт түсті: ${head(o.title)} · ${o.venue}\n${money(from)} → ${money(to)} (−${Math.round((1 - to / from) * 100)}%)`, { text: "Ұсынысты ашу", path: `/offers/${offerId}` });
    }),

    /** Жоспарлы жұмыс (Cloud Scheduler, 15 минут сайын): өтінім нәтижелері, 22:00 күндік қорытынды, 10:00 мерзім ескертуі */
    tick: async (now = new Date()) => {
      const out = { applications: 0, daily: 0, expiry: 0, expiry5: 0, priorAsked: 0, bonus: 0, bonusSoon: 0, venueAsked: 0, soldOut: 0, restock: 0, lastUnit: 0, idle: 0, savings: 0, saleEnded: 0, expiry1: 0, expired: 0, burned: 0, offerClosed: 0, giftPhone: 0, follow: 0, pushDead: 0, planRemind: 0, rating: 0 };
      const settings = await getSettings(db); const feat = settings.features;
      // 🎁 Күйген бірлік → клиентке Medeo бонусы (мекемеге үлес жоқ — Патша, 2026-11-17). Бонус өшірулі болса — дерекқорға жазылады, хабар бармайды
      for (const b of await creditBreakage(db, now, Number(opts.feePct ?? 10)).catch((e) => { console.error("creditBreakage", e); return []; })) {
        if (!feat.bonus || b.amount <= 0 || !(await once(`bonus:${b.packId}`))) continue;
        const [u] = await rows<{ tg: string; uid?: string }>(sql`select telegram_id as tg, id as uid from app.users where id = ${b.userId}`);
        if (u) await send({ chatId: Number(u.tg), userId: u.uid, text: L(`🎁 «${head(b.title)}» пакетінің ${b.units} бірлігі пайдаланылмай қалды. Ақшаңыз күйген жоқ: ${money(b.amount)} Medeo бонусы болып қайтты. ${b.onlyAt ? `Бонус ${b.months} ай жарамды, «${b.onlyAt}» мекемесінде келесі сатып алуға жұмсалады.` : `Бонус ${b.months} ай жарамды, кез келген мекемеде келесі сатып алуға жұмсалады.`}`,
          `🎁 В пакете «${b.titleRu ?? head(b.title)}» осталось неиспользованных единиц: ${b.units}. Деньги не сгорели: ${money(b.amount)} вернулись бонусом Medeo. ${b.onlyAt ? `Бонус действует ${b.months} мес., его можно потратить на следующую покупку в «${b.onlyAt}».` : `Бонус действует ${b.months} мес., его можно потратить на следующую покупку в любом заведении.`}`,
          `🎁 ${b.units} ${unitEn("бірлік", b.units)} from your “${titleEn(b.title, b.titleRu, b.titleEn)}” pack went unused. Your money isn't lost: ${moneyEn(b.amount)} came back as a Medeo bonus. ${b.onlyAt ? `The bonus is valid for ${b.months} ${b.months === 1 ? "month" : "months"} and can be used on your next purchase at ${b.onlyAt}.` : `The bonus is valid for ${b.months} ${b.months === 1 ? "month" : "months"} and can be used on your next purchase at any place.`}`), button: { text: L("Бонусты көру", "Посмотреть бонус", "View bonus"), start: "p_bonus" } }).catch(() => null);
        out.bonus++;
      }
      // ⌛ Сатылым соңы (мекеме қойған күн, Алматы бойынша сол күн қоса): өткен ұсыныс «аяқталды» болады — каталог, сатып алу, «Хабарла», автожаңарту өзі тоқтайды
      await safe("saleEnd", async () => {
        const ended = await rows(sql`update app.offers set status = 'ended', ended_at = now() where status = 'active' and (rules->>'saleUntil') is not null
          and (rules->>'saleUntil')::date < (now() at time zone 'Asia/Almaty')::date returning id`);
        out.saleEnded += ended.length;
      });
      // 🔔 Сату лимиті: таусылса — мекемеге (айына бір рет); қайта ашылса (жаңа ай, лимит көбейді, ұсыныс қайта қосылды) — күткен клиенттерге
      await safe("limits", async () => {
        const lim = await rows<{ id: string; title: string; venue_id: string; rules: unknown }>(sql`select id, title, venue_id, rules from app.offers where status = 'active' and (rules->>'monthlyLimit') is not null`);
        const sold = await soldThisMonth(db, lim.map((o) => o.id));
        const ym = ymd(now).slice(0, 7);
        for (const o of lim) {
          const max = limitsOf(o.rules).monthlyLimit; if (!max || (sold.get(o.id) ?? 0) < max) continue;
          if (!(await once(`soldout:${o.id}:${ym}:${max}`))) continue;
          await sendAll(await staff(o.venue_id, ["owner", "manager"]), { audience: "venue", venueId: o.venue_id, text: L(`🔥 «${head(o.title)}» осы айдың лимиті (${max}) түгел сатылды. Келесі айдың 1-інде қайта ашылады. Қазір көбейтсеңіз — күтіп тұрған клиенттерге бірден хабар барады.`,
            `🔥 Лимит этого месяца по «${head(o.title)}» (${max}) распродан. Продажи откроются 1-го числа следующего месяца. Если увеличите лимит сейчас — ожидающим клиентам сразу придёт уведомление.`), button: { text: L("Лимитті өзгерту", "Изменить лимит"), start: "v_offers" } });
          out.soldOut++;
        }
        const waits = await rows<{ user_id: string; tg: string; uid?: string; offer_id: string; slug: string; title: string; title_ru: string | null; title_en: string | null; rules: unknown; demo_month: number }>(sql`select w.user_id, u.telegram_id as tg, u.id as uid, o.id as offer_id, o.slug, o.title, o.title_ru, o.title_en, o.rules,
            coalesce(case when v.demo and jsonb_typeof(o.details->'demo'->'month') = 'number' then (o.details->'demo'->>'month')::int end, 0) as demo_month
          from app.offer_waits w join app.users u on u.id = w.user_id join app.offers o on o.id = w.offer_id join app.venues v on v.id = o.venue_id
          where o.status = 'active' and v.status = 'active' limit 500`);
        const wSold = await soldThisMonth(db, [...new Set(waits.map((w) => w.offer_id))]);
        for (const w of waits) {
          const max = limitsOf(w.rules).monthlyLimit;
          if (max && (wSold.get(w.offer_id) ?? 0) + w.demo_month >= max) continue; // әлі таусылған
          const del = await rows(sql`delete from app.offer_waits where user_id = ${w.user_id} and offer_id = ${w.offer_id} returning user_id`);
          if (!del.length) continue;
          await send({ chatId: Number(w.tg), userId: w.uid, text: L(`🔔 «${head(w.title)}» қайта сатылымда! Орын шектеулі — үлгеріп алыңыз.`, `🔔 «${w.title_ru ?? head(w.title)}» снова в продаже! Мест немного — успейте.`, `🔔 “${titleEn(w.title, w.title_ru, w.title_en)}” is back on sale! Spots are limited, so don't wait.`),
            button: { text: L("Ашу", "Открыть", "Open"), start: `offer_${w.slug}` } }).catch(() => null);
          out.restock++;
        }
      });
      // Өтінім күйі қолмен (дерекқорда) өзгерсе де хабар кетеді
      for (const a of await rows<{ id: string }>(sql`select a.id from app.venue_applications a where a.status in ('approved','need_info','rejected')
          and coalesce(a.decided_at, a.submitted_at, a.created_at) > now() - interval '14 days'
          and not exists (select 1 from app.notify_log l where l.key = 'app:' || a.id || ':' || a.status)`)) { await n.application(a.id); out.applications++; }

      // 🗓 Жоспар туралы еске салу (клиентке). Біріншісі — уақытына 3 сағат қалғанда: әлі тегін ауыстыруға болады (2 сағат ережесі);
      // ол сәт 09:00-ге дейінгі ерте уақытқа түссе — алдыңғы күні 20:00-де. Екіншісі — шығар алдында (30–45 минут). Жаңа ғана жоспарлағанға бірден жазбаймыз.
      await safe("planRemind", async () => {
        const list = await rows<{ id: string; at: Date; made: Date; active: boolean; hours: unknown; is_247: boolean; closed_until: Date | null; holidays: unknown; details: unknown }>(sql`select o.id, o.scheduled_at as at, o.created_at as made, b.active, b.hours, b.is_247, b.closed_until, b.holidays, f.details
          from app.orders o join app.branches b on b.id = o.branch_id join app.packs p on p.id = o.pack_id join app.offers f on f.id = p.offer_id
          where o.type = 'plan' and o.status in ('sent','accepted','ready')
          and o.scheduled_at > ${now}::timestamptz and o.scheduled_at < ${now}::timestamptz + interval '27 hours' and not exists (select 1 from app.notify_log l where l.key = 'pclosed:' || o.id) order by o.scheduled_at limit 500`);
        for (const p of list) {
          const atDate = new Date(p.at);
          const durMs = (() => { const po = (p.details as { portion?: { value?: number; unit?: string } | null } | null)?.portion; return po?.unit === "min" && Number(po.value) >= 5 ? Math.min(480, Math.round(Number(po.value))) * 60_000 : 30 * 60_000; })();
          if (!p.active || !branchOpenFor({ hours: p.hours, is247: p.is_247, closedUntil: p.closed_until ? new Date(p.closed_until) : null, holidays: p.holidays }, atDate, durMs)) continue;
          const at = atDate.getTime(), made = new Date(p.made).getTime(), t = now.getTime();
          let early = at - 3 * 3600_000;
          if (hourAt(new Date(early)) < 9) early = new Date(`${ymd(new Date(early))}T00:00:00+05:00`).getTime() - 4 * 3600_000;
          const near = at - t <= 45 * 60_000 && at - made >= 90 * 60_000;
          const soon = !near && t >= early && at - t > 125 * 60_000 && early - made >= 2 * 3600_000;
          if (!near && !soon) continue;
          if (!(await once(`${near ? "plan1" : "plan3"}:${p.id}`))) continue;
          const o = await orderOf(p.id); if (!o) continue;
          const w = { kk: when(new Date(at), now, "kk"), ru: when(new Date(at), now, "ru"), en: when(new Date(at), now, "en") };
          const name = { kk: head(o.title), ru: o.title_ru ?? head(o.title), en: titleEn(o.title, o.title_ru, o.title_en) };
          const tail = near ? { kk: ` Мекенжайы: ${o.address}.`, ru: ` Адрес: ${o.address}.`, en: ` Address: ${o.address}.` }
            : { kk: " Келе алмасаңыз, уақытына 2 сағат қалғанша тегін ауыстыра аласыз.", ru: " Если не успеваете, перенести можно бесплатно, пока до начала больше 2 часов.", en: " Can’t make it? You can move it for free until 2 hours before." };
          await send({ chatId: Number(o.tg ?? 0), userId: o.uid, text: o.kind === "hair"
            ? L(`🗓 Жазылуыңыз ${w.kk}: ${o.venue}, ${name.kk}.${tail.kk}`, `🗓 Ваша запись ${w.ru}: ${o.venue}, ${name.ru}.${tail.ru}`, `🗓 Your booking is ${w.en}: ${o.venue}, ${name.en}.${tail.en}`)
            : L(`🗓 Жоспарыңыз ${w.kk}: ${o.venue}, ${name.kk}.${tail.kk}`, `🗓 Ваш план ${w.ru}: ${o.venue}, ${name.ru}.${tail.ru}`, `🗓 Your plan is ${w.en}: ${o.venue}, ${name.en}.${tail.en}`),
            button: { text: L("Ашу", "Открыть", "Open"), start: `or_${o.id}` } }).catch(() => null);
          out.planRemind++;
        }
      });

      const h = hourAt(now); const day = ymd(now);
      if (h >= 22) {
        // 📊 Бүгінгі қорытынды → иесі («Күндік қорытынды» баптауы); бүгін қолдану не тапсырыс болған мекемелерге ғана
        const from = new Date(`${day}T00:00:00+05:00`);
        const stats = await rows<{ venue_id: string; uses: number; orders: number; amount: number }>(sql`
          with u as (select b.venue_id, sum(r.units)::int as uses, sum(r.amount)::int as amount from app.redemptions r
              join app.branches b on b.id = r.branch_id join app.packs p on p.id = r.pack_id where r.created_at >= ${from} and r.cancelled_at is null group by b.venue_id),
            o as (select b.venue_id, count(*)::int as orders, sum(o.amount)::int as amount from app.orders o join app.branches b on b.id = o.branch_id
              join app.packs p on p.id = o.pack_id where o.created_at >= ${from} and o.status in ('done','missed') group by b.venue_id)
          select coalesce(u.venue_id, o.venue_id) as venue_id, coalesce(u.uses, 0) as uses, coalesce(o.orders, 0) as orders, coalesce(u.amount, 0) + coalesce(o.amount, 0) as amount
          from u full join o on o.venue_id = u.venue_id`);
        for (const s of stats) {
          if (!(await once(`daily:${s.venue_id}:${day}`))) continue;
          await sendAll(await staff(s.venue_id, ["owner"], { pref: "daily" }), { audience: "venue", venueId: s.venue_id, text: L(`📊 Бүгінгі қорытынды: ${s.uses} қолдану • ${s.orders} тапсырыс • ${money(s.amount)}.`, `📊 Итоги дня: использований ${s.uses} • заказов ${s.orders} • ${money(s.amount)}.`), button: { text: L("Есеп", "Отчёт"), start: "v_report" } });
          out.daily++;
        }
      }
      if (h >= 9 && adminTg.length && (await once(`adm-daily:${day}`))) {
        // 📊 Басқаруға кешегі қорытынды (Figma 18 «Күндік қорытынды · 13 қараша»), дүйсенбіде — апталық есеп
        const y = new Date(new Date(`${day}T00:00:00+05:00`).getTime() - 86400_000); const t = new Date(`${day}T00:00:00+05:00`);
        const sum = async (from: Date) => (await rows<{ sales: number; fee: number; packs: number; uses: number; complaints: number }>(sql`select
          coalesce((select sum(p.price_paid) from app.packs p where p.status <> 'pending_payment' and p.source <> 'carry' and p.created_at >= ${from} and p.created_at < ${t}), 0)::int as sales,
          coalesce((select sum(round(p.price_paid * coalesce(v.fee_pct, v.auto_fee_pct, ${sql.raw(String(Number(opts.feePct ?? 10)))}) / 100.0)) from app.packs p join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id where p.status <> 'pending_payment' and p.source <> 'carry' and p.created_at >= ${from} and p.created_at < ${t}), 0)::int as fee,
          (select count(*) from app.packs where status <> 'pending_payment' and source <> 'carry' and created_at >= ${from} and created_at < ${t})::int as packs,
          coalesce((select sum(units) from app.redemptions where cancelled_at is null and created_at >= ${from} and created_at < ${t}), 0)::int as uses,
          (select count(*) from app.complaints where created_at >= ${from} and created_at < ${t})::int as complaints`))[0];
        const d = await sum(y);
        const label = `${Number(ymd(y).slice(8, 10))} ${MON[Number(ymd(y).slice(5, 7)) - 1]}`;
        await toAdmins("daily", `📊 Күндік қорытынды · ${label}\nСатылым ${money(d.sales)} · комиссия ${money(d.fee)} · ${d.packs} пакет · ${d.uses} қолдану · ${d.complaints} шағым.`, { text: "Пульсті ашу", path: "/" }, now);
        if (new Date(`${day}T12:00:00+05:00`).getUTCDay() === 1) {
          const w = await sum(new Date(t.getTime() - 7 * 86400_000));
          await toAdmins("weekly", `🗓 Апталық есеп\nСатылым ${money(w.sales)} · комиссия ${money(w.fee)} · ${w.packs} пакет · ${w.uses} қолдану · ${w.complaints} шағым.`, { text: "Пульсті ашу", path: "/" }, now);
        }
      }
      if (h >= 10 && h < 21) {
        const pref = (x: Partial<typeof clientPrefDefaults> | null, k: keyof typeof clientPrefDefaults) => ({ ...clientPrefDefaults, ...(x ?? {}) })[k];
        // Пакет мерзімі туралы ескертулер («Мерзім ескертулері» баптауы): 5 күн, 3 күн, 1 күн қалғанда және мерзімі біткенде — әрқайсысы бір пакетке бір рет.
        // «Қайта алсаңыз, көшеді» деген сөз тек дәл қазір қайта алу ашық болса айтылады (rebuy.ts)
        type Exp = { id: string; offer_id: string; user_id: string; tg: string; uid?: string; title: string; title_ru: string | null; title_en: string | null; left: number; unit_name: string; valid_until: Date; can_extend: boolean; notify: Partial<typeof clientPrefDefaults> | null };
        const expiring = async (key: string, cond: ReturnType<typeof sql>) => rows<Exp>(sql`
          select p.id, p.offer_id, p.user_id, u.telegram_id as tg, u.id as uid, f.title, f.title_ru, f.title_en, p.units_left as left, f.unit_name, p.valid_until, u.notify,
            (not p.free_extend_used
              and coalesce((p.offer_snapshot->>'extend')::boolean, (f.rules->>'extend')::boolean, true)
              and coalesce((select sum((e.meta->>'days')::int) from app.pack_events e where e.pack_id = p.id and e.type = 'extend' and e.meta->>'via' is null), 0) + 7 <= ${settings.extendMaxDays}) as can_extend
          from app.packs p join app.offers f on f.id = p.offer_id join app.users u on u.id = p.user_id
          where p.status = 'active' and p.units_left > 0 and ${cond}
            and not exists (select 1 from app.notify_log l where l.key = ${key + ":"} || p.id || ':' || to_char(p.valid_until at time zone 'Asia/Almaty', 'YYYY-MM-DD')) limit 500`);
        const closedOf = (list: Exp[]) => rebuyClosed(db, settings, list.map((p) => ({ id: p.id, offerId: p.offer_id, userId: p.user_id })));
        const leftOf = (p: Exp) => ({ kk: `${p.left} ${p.unit_name || "дана"}`, ru: `${p.left} ед.`, en: `${p.left} ${unitEn(p.unit_name || "дана", p.left)}` });
        const nameOf = (p: Exp) => ({ kk: head(p.title), ru: p.title_ru ?? head(p.title), en: titleEn(p.title, p.title_ru, p.title_en) });
        const openPack = (p: Exp) => ({ text: L("Пакетті ашу", "Открыть пакет", "Open pack"), start: `pk_${p.id}` });

        // ⏰ 3 күн қалды
        const soon = await expiring("exp", sql`p.valid_until between now() + interval '2 days' and now() + interval '3 days'`);
        const soonClosed = await closedOf(soon);
        for (const p of soon) {
          if (!pref(p.notify, "expiry") || !(await once(`exp:${p.id}:${ymd(new Date(p.valid_until))}`))) continue;
          const t = nameOf(p), l = leftOf(p), d = dm(new Date(p.valid_until));
          const tail = soonClosed.has(p.id)
            ? { kk: `Қайта алу жабық. ${d.kk} дейін пайдаланып үлгеріңіз.`, ru: `Купить снова нельзя. Успейте использовать до ${d.ru}.`, en: `This offer is closed. Use what’s left by ${d.en}.` }
            : { kk: "Қайта алсаңыз, қалғаны жаңа пакетке көшеді.", ru: "Если купите снова, остаток перейдёт в новый пакет.", en: "If you buy it again, what’s left moves to your new pack." };
          await send({ chatId: Number(p.tg), userId: p.uid, text: L(`⏰ «${t.kk}» пакетінің мерзімі 3 күннен кейін бітеді. ${l.kk} қалды. ${tail.kk}`, `⏰ Срок пакета «${t.ru}» истекает через 3 дня. Осталось ${l.ru} ${tail.ru}`,
            `⏰ Your “${t.en}” pack expires in 3 days. ${l.en} left. ${tail.en}`), button: { text: L("Пакеттерім", "Мои пакеты", "My packs"), start: `pk_${p.id}` } }).catch(() => null);
          out.expiry++;
        }
        // ⏳ 5 күн қалды: бірлігі бар әр пакетке. Тегін ұзарту қосулы (features.extendFree) және бұл пакетте әлі қолданылмаса — соны да ұсынамыз
        for (const p of await expiring("exp5", sql`p.valid_until between now() + interval '4 days' and now() + interval '5 days'`)) {
          if (!pref(p.notify, "expiry") || !(await once(`exp5:${p.id}:${ymd(new Date(p.valid_until))}`))) continue;
          const t = nameOf(p), l = leftOf(p); const ext = feat.extendFree && p.can_extend;
          const tail = ext ? { kk: " Бір рет 7 күнге тегін ұзартуға болады.", ru: " Один раз можно бесплатно продлить на 7 дней.", en: " You can extend it once by 7 days for free." } : { kk: "", ru: "", en: "" };
          await send({ chatId: Number(p.tg), userId: p.uid, text: L(`⏳ «${t.kk}» пакетінің мерзіміне 5 күн қалды. ${l.kk} бар.${tail.kk}`, `⏳ До конца срока пакета «${t.ru}» 5 дней. Осталось ${l.ru}${tail.ru}`,
            `⏳ Your “${t.en}” pack expires in 5 days. ${l.en} left.${tail.en}`), button: ext ? { text: L("Тегін ұзарту", "Продлить бесплатно", "Extend for free"), start: `pk_${p.id}` } : openPack(p) }).catch(() => null);
          out.expiry5++;
        }
        // ⏰ Мерзімі ертең бітеді (Алматы күні бойынша)
        for (const p of await expiring("exp1", sql`p.valid_until > now() and (p.valid_until at time zone 'Asia/Almaty')::date = (now() at time zone 'Asia/Almaty')::date + 1`)) {
          if (!pref(p.notify, "expiry") || !(await once(`exp1:${p.id}:${ymd(new Date(p.valid_until))}`))) continue;
          const t = nameOf(p), l = leftOf(p);
          await send({ chatId: Number(p.tg), userId: p.uid, text: L(`⏰ «${t.kk}» пакетінің мерзімі ертең бітеді. ${l.kk} қалды.`, `⏰ Пакет «${t.ru}» заканчивается завтра. Осталось ${l.ru}`, `⏰ Your “${t.en}” pack expires tomorrow. ${l.en} left.`), button: openPack(p) }).catch(() => null);
          out.expiry1++;
        }
        // ⌛ Мерзімі бітті, көшіру терезесі ашық (CARRY_DAYS). Автожаңарту қосулы пакетті сол тапсырма өзі шешеді — оған жазбаймыз
        const over = await expiring("expd", sql`not p.auto_renew and p.valid_until between now() - make_interval(days => ${CARRY_DAYS - 1}) and now()`);
        const overClosed = await closedOf(over);
        for (const p of over) {
          if (!pref(p.notify, "expiry") || !(await once(`expd:${p.id}:${ymd(new Date(p.valid_until))}`))) continue;
          const t = nameOf(p), l = leftOf(p);
          await send({ chatId: Number(p.tg), userId: p.uid, text: overClosed.has(p.id)
            ? L(`⌛ «${t.kk}» пакетінің мерзімі бітті. Қайта алу қазір жабық.`, `⌛ Срок пакета «${t.ru}» истёк. Купить снова сейчас нельзя.`, `⌛ Your “${t.en}” pack has expired. It can’t be bought again right now.`)
            : L(`⌛ «${t.kk}» пакетінің мерзімі бітті. 3 күн ішінде қайта алсаңыз, қалған ${l.kk} жаңа пакетке көшеді.`, `⌛ Срок пакета «${t.ru}» истёк. Если купите снова в течение 3 дней, остаток (${l.ru}) перейдёт в новый пакет.`,
              `⌛ Your “${t.en}” pack has expired. Buy again within 3 days and your ${l.en} left will move to the new pack.`), button: openPack(p) }).catch(() => null);
          out.expired++;
        }
        // 🔒 Пакет жабылды: көшіру терезесі де бітті, пайдаланылмағаны күйді («burn» оқиғасы — bonus.ts creditBreakage)
        const burned = await rows<{ event: string; id: string; tg: string; uid?: string; title: string; title_ru: string | null; title_en: string | null; units: number; unit_name: string; notify: Partial<typeof clientPrefDefaults> | null }>(sql`
          select e.id as event, p.id, u.telegram_id as tg, u.id as uid, f.title, f.title_ru, f.title_en, -e.units_delta::int as units, f.unit_name, u.notify
          from app.pack_events e join app.packs p on p.id = e.pack_id join app.offers f on f.id = p.offer_id join app.users u on u.id = p.user_id
          where e.type = 'burn' and e.created_at > now() - interval '2 days' and not exists (select 1 from app.notify_log l where l.key = 'burn:' || e.id) limit 500`);
        for (const p of burned) {
          if (!pref(p.notify, "expiry") || !(await once(`burn:${p.event}`))) continue;
          const u = p.unit_name || "дана";
          await send({ chatId: Number(p.tg), userId: p.uid, text: L(`🔒 «${head(p.title)}» пакеті жабылды. Пайдаланылмаған ${p.units} ${u} күйді.`, `🔒 Пакет «${p.title_ru ?? head(p.title)}» закрыт. Неиспользованный остаток (${p.units} ед.) сгорел.`,
            `🔒 Your “${titleEn(p.title, p.title_ru, p.title_en)}” pack is closed. ${p.units} unused ${unitEn(u, p.units)} expired.`), button: { text: L("Пакетті ашу", "Открыть пакет", "Open pack"), start: `pk_${p.id}` } }).catch(() => null);
          out.burned++;
        }
        // 🚪 Ұсыныс біржола жабылды (offers.ended_at, 0059): бірлігі қалған пакет иелеріне бір рет. Уақытша тоқтатылғанына жіберілмейді — ол қайта ашылуы мүмкін
        for (const p of await expiring("oend", sql`p.valid_until > now() and f.status = 'ended' and f.ended_at > now() - interval '2 days'`)) {
          if (!(await once(`oend:${p.id}`))) continue;
          const t = nameOf(p), l = leftOf(p), d = dm(new Date(p.valid_until));
          await send({ chatId: Number(p.tg), userId: p.uid, text: L(`🚪 «${t.kk}» ұсынысы жабылды, қайта алу болмайды. Қалған ${l.kk} бар, ${d.kk} дейін пайдаланып үлгеріңіз.`,
            `🚪 Предложение «${t.ru}» закрыто, купить снова нельзя. Осталось ${l.ru}, успейте использовать до ${d.ru}.`, `🚪 “${t.en}” is closed and can’t be bought again. You have ${l.en} left. Use by ${d.en}.`), button: openPack(p) }).catch(() => null);
          out.offerClosed++;
        }
        // 💰 Бонус мерзіміне 7 күн қалды — тек бонус қосулы болса (Патша, 2026-11-28: жаңа бонус 3 ай, тек сол мекемеде — inKind-тің «кенет күйген» қатесін қайталамау үшін бір рет ескертеміз)
        const bsoon = !feat.bonus ? [] : await rows<{ id: string; tg: string; uid?: string; left: number; venue: string | null; notify: Record<string, boolean> | null }>(sql`
          select b.id, u.telegram_id as tg, u.id as uid, b."left", v.name as venue, u.notify from app.bonuses b join app.users u on u.id = b.user_id left join app.venues v on v.id = b.venue_id
          where b."left" > 0 and b.expires_at between now() and now() + interval '7 days'
            and not exists (select 1 from app.notify_log l where l.key = 'bexp:' || b.id) limit 500`);
        for (const b of bsoon) {
          if (!pref(b.notify, "expiry") || !(await once(`bexp:${b.id}`))) continue;
          await send({ chatId: Number(b.tg), userId: b.uid, text: L(`💰 ${money(b.left)} Medeo бонусыңыздың мерзіміне 7 күн қалды.${b.venue ? ` Оны «${b.venue}» мекемесінде келесі пакетке жұмсай аласыз.` : " Оны кез келген мекемеде келесі пакетке жұмсай аласыз."}`,
            `💰 До конца срока бонуса Medeo ${money(b.left)} осталось 7 дней.${b.venue ? ` Его можно потратить на следующий пакет в «${b.venue}».` : " Его можно потратить на следующий пакет в любом заведении."}`,
            `💰 Your ${moneyEn(b.left)} Medeo bonus expires in 7 days.${b.venue ? ` You can use it on your next pack at ${b.venue}.` : " You can use it on your next pack at any place."}`), button: { text: L("Бонусты көру", "Посмотреть бонус", "View bonus"), start: "p_bonus" } }).catch(() => null);
          out.bonusSoon++;
        }
        // 📋 Пилот өлшеуі (0041): бір мекемедегі бірінші пакеттен кейін бір сұрақ — Medeo-ға дейін осы мекемеге барды ма (жаңа клиент пе, тұрақты ма)
        const fresh = await rows<{ id: string; tg: string; uid?: string; venue: string }>(sql`
          update app.packs p set prior_asked_at = now() from app.offers f, app.venues v, app.users u
          where f.id = p.offer_id and v.id = f.venue_id and u.id = p.user_id and p.prior_asked_at is null and p.prior_visit is null
            and u.telegram_id is not null and u.deleted_at is null
            and p.status in ('active', 'used') and p.source = 'purchase' and p.price_paid > 0
            and p.created_at between now() - interval '6 hours' and now() - interval '10 minutes'
            and coalesce((u.notify->>'offers')::boolean, true)
            and not exists (select 1 from app.packs q join app.offers g on g.id = q.offer_id where q.user_id = p.user_id and g.venue_id = f.venue_id
              and q.id <> p.id and q.status <> 'pending_payment' and q.created_at < p.created_at)
          returning p.id, u.telegram_id as tg, u.id as uid, v.name as venue`);
        for (const p of fresh) {
          await send({ chatId: Number(p.tg), userId: p.uid, text: L(`📋 Бір қысқа сұрақ (Medeo-ны жақсартуға көмектеседі): «${p.venue}» мекемесіне Medeo-ға дейін барып па едіңіз?`,
            `📋 Один короткий вопрос (поможет улучшить Medeo): вы бывали в «${p.venue}» до Medeo?`, `📋 One quick question (it helps us improve Medeo): had you been to ${p.venue} before Medeo?`),
            choices: [{ text: L("Жоқ, алғаш рет", "Нет, впервые", "No, first time"), data: `pv:${p.id}:n` }, { text: L("Кейде", "Иногда", "Sometimes"), data: `pv:${p.id}:s` }, { text: L("Иә, жиі", "Да, часто", "Yes, often"), data: `pv:${p.id}:r` }] }).catch(() => null);
          out.priorAsked++;
        }
        // 🏪 Мекемеге ай сайынғы сұрақ (Патша, 2026-11-28; inKind Toca Madera дәлелі — 32-құжат): Medeo арқылы келген жаңа клиенттер кейін пакетсіз де қайта келе ме.
        // Тек Medeo-дан «алғаш келген» клиенті болған мекемеге (14–60 күн бұрын), айына бір рет, бір иесіне. Жауап — бот батырмасымен (vf:<id>:n|s|r|u)
        const month = now.toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" }).slice(0, 7);
        const ask = await rows<{ id: string; tg: string; uid?: string; venue: string }>(sql`
          with cand as (
            select distinct on (v.id) v.id as venue_id, v.name, st.user_id, u.telegram_id as tg, u.id as uid from app.venues v
            join app.venue_staff st on st.venue_id = v.id and st.role = 'owner' and st.status = 'active' join app.users u on u.id = st.user_id
            where v.status = 'active' and u.telegram_id is not null and exists (select 1 from app.packs p join app.offers o on o.id = p.offer_id where o.venue_id = v.id and p.prior_visit = 'n'
              and p.created_at between now() - interval '60 days' and now() - interval '14 days')
            order by v.id, st.created_at),
          ins as (insert into app.venue_feedback (venue_id, user_id, month) select venue_id, user_id, ${month} from cand on conflict (venue_id, month) do nothing returning id, venue_id)
          select ins.id, cand.tg, cand.uid, cand.name as venue from ins join cand on cand.venue_id = ins.venue_id`);
        for (const f of ask) {
          await send({ chatId: Number(f.tg), userId: f.uid, text: L(`🏪 «${f.venue}» үшін бір сұрақ (айына бір рет): Medeo арқылы алғаш келген клиенттер кейін пакетсіз де, өз ақшасымен қайта келе ме?`,
            `🏪 Один вопрос для «${f.venue}» (раз в месяц): гости, впервые пришедшие через Medeo, потом возвращаются и без пакета, за свои деньги?`),
            choices: [{ text: L("Жоқ", "Нет"), data: `vf:${f.id}:n` }, { text: L("Кейде", "Иногда"), data: `vf:${f.id}:s` }, { text: L("Иә, жиі", "Да, часто"), data: `vf:${f.id}:r` }, { text: L("Білмеймін", "Не знаю"), data: `vf:${f.id}:u` }] }).catch(() => null);
          out.venueAsked++;
        }
        // 🍽 Соңғы бірлік қолданылды (Хормози: ең жақсы сату сәті — пайданы жаңа көрген сәт) → сол бағамен қайта алу ұсынысы.
        // Автожаңарту қосулы, жаңасы алынған не ұсыныс сатылмайтын болса — жібермейміз
        const done = await rows<{ id: string; tg: string; uid?: string; slug: string; title: string; title_ru: string | null; title_en: string | null; notify: Partial<typeof clientPrefDefaults> | null }>(sql`
          select p.id, u.telegram_id as tg, u.id as uid, f.slug, f.title, f.title_ru, f.title_en, u.notify from app.packs p join app.offers f on f.id = p.offer_id join app.users u on u.id = p.user_id
          where p.units_left = 0 and p.status in ('active','used') and not p.auto_renew and p.renewed_to is null and f.status = 'active'
            and exists (select 1 from app.pack_events e where e.pack_id = p.id and e.units_delta < 0 and e.created_at > now() - interval '2 days')
            and not exists (select 1 from app.packs q where q.user_id = p.user_id and q.offer_id = p.offer_id and q.created_at > p.created_at and q.status <> 'pending_payment')
            and not exists (select 1 from app.notify_log l where l.key = 'last:' || p.id) limit 300`);
        for (const p of done) {
          if (!pref(p.notify, "offers") || !(await once(`last:${p.id}`))) continue;
          await send({ chatId: Number(p.tg), userId: p.uid, text: L(`🍽 «${head(p.title)}» пакетіңіздің соңғы бірлігі қолданылды. Ұнаса — сол жеңілдікпен қайта алыңыз, бір басу жеткілікті.`, `🍽 Последняя единица пакета «${p.title_ru ?? head(p.title)}» использована. Понравилось — купите снова с той же скидкой, в одно касание.`,
            `🍽 You've used the last one from your “${titleEn(p.title, p.title_ru, p.title_en)}” pack. Liked it? Buy it again at the same discount in one tap.`),
            button: { text: L("Қайта алу", "Купить снова", "Buy again"), start: `offer_${p.slug}` } }).catch(() => null);
          out.lastUnit++;
        }
        // ⭐ Бағалау сұрауы (10:00–21:00): қолдану не орындалған тапсырыстан 2–24 сағат өткенде, бір пакетке бір рет (#28)
        const rateList = await rows<{ id: string; tg: string | null; uid: string; venue: string; title: string; title_ru: string | null; title_en: string | null; notify: Partial<typeof clientPrefDefaults> | null }>(sql`
          with used as (
            select r.pack_id, r.created_at as at from app.redemptions r where r.cancelled_at is null and r.created_at between now() - interval '24 hours' and now() - interval '2 hours'
            union all
            select o.pack_id, o.created_at as at from app.orders o where o.status = 'done' and o.created_at between now() - interval '24 hours' and now() - interval '2 hours'
          )
          select distinct on (p.id) p.id, u.telegram_id as tg, u.id as uid, v.name as venue, f.title, f.title_ru, f.title_en, u.notify
          from used x join app.packs p on p.id = x.pack_id join app.offers f on f.id = p.offer_id join app.venues v on v.id = f.venue_id join app.users u on u.id = p.user_id
          where u.deleted_at is null and not exists (select 1 from app.ratings rt where rt.pack_id = p.id and rt.user_id = p.user_id)
            and not exists (select 1 from app.notify_log l where l.key = 'rate:' || p.id)
          order by p.id, x.at desc limit 300`);
        for (const p of rateList) {
          if (!pref(p.notify, "rating") || !(await once(`rate:${p.id}`))) continue;
          await send({ chatId: Number(p.tg ?? 0), userId: p.uid, text: L(`⭐ ${p.venue}: «${head(p.title)}» қалай болды? Баға беріңізші!`, `⭐ ${p.venue}: как вам «${p.title_ru ?? head(p.title)}»? Поставьте оценку!`, `⭐ ${p.venue}: how was “${titleEn(p.title, p.title_ru, p.title_en)}”? Rate your visit!`),
            button: { text: L("Бағалау", "Оценить", "Rate"), start: `pk_${p.id}` } }).catch(() => null);
          out.rating++;
        }
        // 🎟 Сатып алғанына 2 күн өтті, бірде-бір бірлік қолданылмады → жұмсақ еске салу (алғашқы қолдану — клиентті ұстаудың ең үлкен рычагы)
        const idle = await rows<{ id: string; tg: string; uid?: string; title: string; title_ru: string | null; title_en: string | null; venue: string; notify: Partial<typeof clientPrefDefaults> | null }>(sql`
          select p.id, u.telegram_id as tg, u.id as uid, f.title, f.title_ru, f.title_en, v.name as venue, u.notify from app.packs p join app.offers f on f.id = p.offer_id join app.venues v on v.id = f.venue_id join app.users u on u.id = p.user_id
          where p.status = 'active' and p.units_left = p.units_total and p.source <> 'carry' and p.created_at between now() - interval '72 hours' and now() - interval '48 hours'
            and not exists (select 1 from app.orders o where o.pack_id = p.id)
            and not exists (select 1 from app.notify_log l where l.key = 'idle:' || p.id) limit 300`);
        for (const p of idle) {
          if (!pref(p.notify, "expiry") || !(await once(`idle:${p.id}`))) continue;
          await send({ chatId: Number(p.tg), userId: p.uid, text: L(`🎟 «${head(p.title)}» пакетіңіз сізді күтіп тұр. Алғашқысын бүгін алыңыз — ${p.venue}, кассада «Medeo» деп айтсаңыз болды.`, `🎟 Пакет «${p.title_ru ?? head(p.title)}» ждёт вас. Заберите первую единицу сегодня — ${p.venue}, просто скажите на кассе «Medeo».`,
            `🎟 Your “${titleEn(p.title, p.title_ru, p.title_en)}” pack is waiting for you. Get your first one today at ${p.venue}: just say “Medeo” at the counter.`),
            button: { text: L("Пакетті ашу", "Открыть пакет", "Open pack"), start: `pk_${p.id}` } }).catch(() => null);
          out.idle++;
        }
        // 📊 Айдың 1-інде: өткен айдағы жеке үнем (Хормози: ең күшті дәлел — адамның өз нәтижесі)
        if (day.slice(8, 10) === "01") {
          const to = new Date(`${day}T00:00:00+05:00`);
          const prev = new Date(to.getTime() - 86400_000); const from = new Date(`${ymd(prev).slice(0, 7)}-01T00:00:00+05:00`);
          const sav = await rows<{ tg: string; uid?: string; user_id: string; saved: number; uses: number; notify: Partial<typeof clientPrefDefaults> | null }>(sql`
            with x as (
              select p.user_id, r.units::int as units, greatest(0, r.units * f.regular_unit_price - coalesce(r.amount, round(coalesce(p.value_total, p.price_paid)::numeric * r.units / p.units_total)::int)) as saved
                from app.redemptions r join app.packs p on p.id = r.pack_id join app.offers f on f.id = p.offer_id where r.cancelled_at is null and r.created_at >= ${from} and r.created_at < ${to}
              union all
              select p.user_id, 1, greatest(0, f.regular_unit_price - coalesce(o.amount, round(coalesce(p.value_total, p.price_paid)::numeric / p.units_total)::int))
                from app.orders o join app.packs p on p.id = o.pack_id join app.offers f on f.id = p.offer_id where o.status = 'done' and o.created_at >= ${from} and o.created_at < ${to})
            select u.telegram_id as tg, u.id as uid, x.user_id, sum(x.saved)::int as saved, sum(x.units)::int as uses, u.notify from x join app.users u on u.id = x.user_id group by x.user_id, u.telegram_id, u.notify, u.id having sum(x.saved) > 0 limit 2000`);
          const mon = MON[Number(ymd(prev).slice(5, 7)) - 1], monEn = MONTH_EN[Number(ymd(prev).slice(5, 7)) - 1];
          for (const u of sav) {
            if (!pref(u.notify, "expiry") || !(await once(`sav:${u.user_id}:${ymd(prev).slice(0, 7)}`))) continue;
            await send({ chatId: Number(u.tg), userId: u.uid, text: L(`📊 ${cap(mon)} айында Medeo-мен ${money(u.saved)} үнемдедіңіз — ${u.uses} рет қолдандыңыз. Жарайсыз!`, `📊 В прошлом месяце вы сэкономили с Medeo ${money(u.saved)} — использований: ${u.uses}. Отлично!`,
              `📊 You saved ${moneyEn(u.saved)} with Medeo in ${monEn}, across ${u.uses} ${u.uses === 1 ? "use" : "uses"}. Nice work!`),
              button: { text: L("Үнемді көру", "Моя экономия", "View savings"), start: "p_savings" } }).catch(() => null);
            out.savings++;
          }
        }
      }
      // 📵 Expo push түбіртектері (0048): өшірілген қосымшаның токені тазаланады
      await safe("pushReceipts", async () => { out.pushDead += (await opts.push?.checkReceipts?.(now)) ?? 0; });
      // 🎁 Нөмір бойынша сыйлық (0047): алушы Medeo-да бар болса — өзіне хабар (тәулік бойы, кешікпей)
      if (feat.gifts) await safe("giftPhone", async () => {
        const list = await rows<{ id: string; code: string; tg: string | null; uid: string; title: string; title_ru: string | null; title_en: string | null; from_name: string; anonymous: boolean }>(sql`
          select g.id, g.code, u.telegram_id as tg, u.id as uid, f.title, f.title_ru, f.title_en, s.first_name as from_name, g.anonymous
          from app.gifts g join app.packs p on p.id = g.pack_id join app.offers f on f.id = p.offer_id join app.users s on s.id = g.from_user_id
          join lateral (select x.id, x.telegram_id from app.users x where x.deleted_at is null and x.id <> g.from_user_id and (x.phone = g.to_phone
            or exists (select 1 from app.user_identities i where i.user_id = x.id and i.provider = 'phone' and i.subject = g.to_phone)) limit 1) u on true
          where g.to_phone is not null and g.status = 'sent' and g.expires_at > now() and g.created_at > now() - interval '7 days'
            and not exists (select 1 from app.notify_log l where l.key = 'gph:' || g.id) limit 200`);
        for (const g of list) {
          if (!(await once(`gph:${g.id}`))) continue;
          const who = g.anonymous ? { kk: "Досыңыз", ru: "Друг", en: "A friend" } : { kk: g.from_name, ru: g.from_name, en: g.from_name };
          await send({ chatId: Number(g.tg ?? 0), userId: g.uid, text: L(`🎁 ${who.kk} сізге сыйлық жіберді: «${head(g.title)}». Ашып, қабылдаңыз.`, `🎁 ${who.ru} отправил вам подарок: «${g.title_ru ?? head(g.title)}». Откройте и примите.`,
            `🎁 ${who.en} sent you a gift: “${titleEn(g.title, g.title_ru, g.title_en)}”. Open it to accept.`),
            button: { text: L("Сыйлықты ашу", "Открыть подарок", "Open gift"), start: `gift_${g.code}` } }).catch(() => null);
          out.giftPhone++;
        }
      });
      // 🔔 Жазылған мекемеде жаңа ұсыныс (Figma 12 A2): жазылғаннан кейін құрылып, белсенді болған ұсыныс → «Ұсыныстар» баптауы қосулы клиентке
      if (h >= 10 && h < 21) await safe("follow", async () => {
        const list = await rows<{ offer_id: string; slug: string; title: string; title_ru: string | null; title_en: string | null; venue: string; tg: string | null; uid: string; notify: Partial<typeof clientPrefDefaults> | null }>(sql`
          select f.id as offer_id, f.slug, f.title, f.title_ru, f.title_en, v.name as venue, u.telegram_id as tg, u.id as uid, u.notify
          from app.venue_follows x join app.venues v on v.id = x.venue_id join app.offers f on f.venue_id = v.id join app.users u on u.id = x.user_id
          where v.status = 'active' and f.status = 'active' and f.created_at > x.created_at and f.created_at > now() - interval '14 days' and u.deleted_at is null
            and not exists (select 1 from app.notify_log l where l.key = 'fol:' || f.id || ':' || u.id) limit 500`);
        for (const x of list) {
          if (!({ ...clientPrefDefaults, ...(x.notify ?? {}) }).offers || !(await once(`fol:${x.offer_id}:${x.uid}`))) continue;
          await send({ chatId: Number(x.tg ?? 0), userId: x.uid, text: L(`🔔 ${x.venue}: жаңа ұсыныс — «${head(x.title)}».`, `🔔 ${x.venue}: новое предложение — «${x.title_ru ?? head(x.title)}».`, `🔔 ${x.venue}: new offer, “${titleEn(x.title, x.title_ru, x.title_en)}”.`),
            button: { text: L("Ұсынысты ашу", "Открыть предложение", "Open offer"), start: `offer_${x.slug}` } }).catch(() => null);
          out.follow++;
        }
      });
      return out;
    },
  };
  return n;
}
