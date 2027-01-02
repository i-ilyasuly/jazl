// Medeo боты (@Mmedeo_bot): /start, командалар, кез келген мәтінге жауап. Вебхук — POST /bot/webhook (құпия тақырыпшамен).
// Ережелер (кеңесшінің ескертуі бойынша): кәдімгі sendMessage + HTML (ескі Telegram клиенттері де көреді), атаулар экрандалады,
// батырмалар links.ts арқылы («Қосымшада ашу» беті, мекеме панелі), вебхук әрқашан 200 қайтарады (әйтпесе Telegram қайта жібереді).
import { createHash, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { sql } from "drizzle-orm";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import { tgApi, webhookSecret, type TgCall } from "./api.js";
import { B, botLang, LANGS, TXT, tgTime, type BotLang } from "./texts.js";
import { supportBridge, type SupportMessage } from "./support.js";
import { appUrl, startUrl } from "../core/links.js";
import { loc } from "../core/i18n.js";
import { featureOn, getSettings } from "../core/settings.js";

type Btn = { text: string; url?: string; callback_data?: string; style?: "primary" | "success" | "danger" };
type Update = {
  update_id: number;
  message?: Omit<SupportMessage, "chat" | "from"> & { chat: { id: number; type: string }; from?: { id: number; first_name?: string; last_name?: string; username?: string; language_code?: string; is_bot?: boolean } };
  callback_query?: { id: string; from: { id: number; first_name?: string; last_name?: string; username?: string; language_code?: string }; message?: { message_id?: number; chat: { id: number } }; data?: string };
};
const MON = { kk: ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"], ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] };
/** «23 желтоқсан» / «23 декабря» / «Dec 23» */
const dayText = (d: Date, l: BotLang) => { const x = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Almaty" })); return l === "en" ? `${MON.en[x.getMonth()]} ${x.getDate()}` : `${x.getDate()} ${MON[l][x.getMonth()]}`; };

export function makeBot(cfg: Config, db: Db, call: TgCall = tgApi(cfg)) {
  const app = (start = "home") => appUrl(cfg, start);
  const desk = supportBridge(cfg, call);
  const kb = (rows: Btn[][]) => ({ inline_keyboard: rows });
  const send = (chatId: number, text: string, rows?: Btn[][]) =>
    call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...(rows ? { reply_markup: kb(rows) } : {}) });

  async function userOf(tgId: number, code?: string) {
    const r = (await db.execute(sql`select id, first_name, lang from app.users where telegram_id = ${tgId} limit 1`)).rows[0] as { id: string; first_name: string; lang: string } | undefined;
    // Тіркелген адам — users.lang (бұрынғы клиенттің тілі ауыспайды); тіркелмеген — Telegram тілі (орысша, ағылшынша, қалғаны қазақша)
    const lang: BotLang = r ? botLang(r.lang) : /^(ru|be|uk)/i.test(code ?? "") ? "ru" : /^en/i.test(code ?? "") ? "en" : "kk";
    return { user: r, lang };
  }
  async function packsOf(userId: string) {
    return (await db.execute(sql`select o.title, o.title_ru, o.title_en, p.units_left, p.units_total, p.valid_until from app.packs p join app.offers o on o.id = p.offer_id
      where p.user_id = ${userId} and p.status = 'active' and p.units_left > 0 and p.valid_until > now() order by p.valid_until`)).rows as { title: string; title_ru: string | null; title_en: string | null; units_left: number; units_total: number; valid_until: Date }[];
  }
  async function bonusOf(userId: string) {
    const r = (await db.execute(sql`select coalesce(sum("left"), 0)::int as s from app.bonuses where user_id = ${userId} and "left" > 0 and expires_at > now()`)).rows[0] as { s: number };
    return r.s;
  }
  /** Қолдау: жеке чат бапталса — сілтеме, әйтпесе бот өзі қабылдайды; қабылдайтын адам жоқ болса — батырма жоқ */
  const supportRows = (l: BotLang): Btn[][] => cfg.SUPPORT_USERNAME ? [[{ text: B.support[l], url: `https://t.me/${cfg.SUPPORT_USERNAME}` }]] : desk.on ? [[{ text: B.support[l], callback_data: "support" }]] : [];
  const support = (chatId: number, l: BotLang) => send(chatId, (cfg.SUPPORT_USERNAME ? TXT.support : desk.on ? TXT.supportAsk : TXT.supportFail)[l], cfg.SUPPORT_USERNAME ? supportRows(l) : undefined);

  async function start(chatId: number, from: { id: number; first_name?: string; language_code?: string }) {
    const { user, lang } = await userOf(from.id, from.language_code);
    const name = (user?.first_name || from.first_name || "").trim() || ({ kk: "дос", ru: "друг", en: "friend" } as const)[lang];
    const packs = user ? await packsOf(user.id) : [];
    if (user && packs.length) {
      const bonus = (await featureOn(db, "bonus")) ? await bonusOf(user.id) : 0;
      const near = packs[0];
      return send(chatId, TXT.startBack(name, packs.length, bonus, tgTime(new Date(near.valid_until), dayText(new Date(near.valid_until), lang), "D"))[lang],
        [[{ text: B.openPacks[lang], url: app("p_packs"), style: "primary" }], [{ text: B.how[lang], callback_data: "help" }]]);
    }
    return send(chatId, TXT.startNew(name)[lang], [[{ text: B.open[lang], url: app(), style: "primary" }], [{ text: B.how[lang], callback_data: "help" }, { text: B.owner[lang], callback_data: "business" }]]);
  }
  const help = async (chatId: number, l: BotLang) => send(chatId, TXT.help((await getSettings(db)).features)[l], [[{ text: B.open[l], url: app(), style: "primary" }], [{ text: B.faq[l], url: app("p_help") }], ...supportRows(l)]);
  const business = (chatId: number, l: BotLang) => send(chatId, TXT.business[l], [[{ text: B.apply[l], url: startUrl(cfg, "v_new"), style: "primary" }]]);
  async function packsCmd(chatId: number, from: { id: number; language_code?: string }) {
    const { user, lang } = await userOf(from.id, from.language_code);
    const packs = user ? await packsOf(user.id) : [];
    if (!packs.length) return send(chatId, TXT.packsEmpty[lang], [[{ text: B.open[lang], url: app(), style: "primary" }]]);
    const lines = packs.slice(0, 6).map((p) => TXT.packLine(loc(lang, p.title.split(" · ")[0], p.title_ru, p.title_en), p.units_left, p.units_total, tgTime(new Date(p.valid_until), dayText(new Date(p.valid_until), lang), "D"))[lang]);
    if (packs.length > 6) lines.push(TXT.packsMore(packs.length - 6)[lang]);
    return send(chatId, [TXT.packsHead[lang], "", ...lines].join("\n"), [[{ text: B.openPacks[lang], url: app("p_packs"), style: "primary" }]]);
  }

  // ── Нативті қосымшаға кіру (auth.ts: /auth/telegram/link): /start login_<кілт> → «Иә, кіремін» / «Бұл мен емес»
  async function loginAsk(chatId: number, token: string, lang: BotLang) {
    const h = createHash("sha256").update(token).digest("hex");
    const row = (await db.execute(sql`select id from app.tg_logins where token_hash = ${h} and expires_at > now() and confirmed_at is null and consumed_at is null limit 1`)).rows[0] as { id: string } | undefined;
    if (!row) return send(chatId, TXT.loginExpired[lang]);
    return send(chatId, TXT.loginAsk[lang], [[{ text: B.loginOk[lang], callback_data: `tl:${row.id}`, style: "success" }], [{ text: B.loginNo[lang], callback_data: `tx:${row.id}` }]]);
  }

  /** Бір жаңартуды өңдеу (тесттер мен вебхук үшін) */
  async function handle(u: Update) {
    if (u.callback_query) {
      const q = u.callback_query; const chatId = q.message?.chat.id ?? q.from.id;
      const tl = /^(tl|tx):([0-9a-f-]{36})$/.exec(q.data ?? "");
      if (tl) {
        const { lang } = await userOf(q.from.id, q.from.language_code);
        const who = { id: q.from.id, first_name: q.from.first_name ?? "", last_name: q.from.last_name ?? null, username: q.from.username ?? null };
        const ok = tl[1] === "tl"
          ? (await db.execute(sql`update app.tg_logins set tg_user = ${JSON.stringify(who)}::jsonb, confirmed_at = now() where id = ${tl[2]} and expires_at > now() and confirmed_at is null and consumed_at is null returning id`)).rows.length > 0
          : (await db.execute(sql`update app.tg_logins set expires_at = now() where id = ${tl[2]} and confirmed_at is null returning id`)).rows.length > 0;
        void call("answerCallbackQuery", { callback_query_id: q.id });
        if (q.message?.message_id) await call("editMessageText", { chat_id: chatId, message_id: q.message.message_id, text: (tl[1] === "tx" ? TXT.loginDenied : ok ? TXT.loginDone : TXT.loginExpired)[lang] });
        return;
      }
      // 📋 Пилот сұрағы (0041): «pv:<пакет>:n|s|r» — тек пакет иесінің жауабы, бір рет жазылады
      const pv = /^pv:([0-9a-f-]{36}):([nsr])$/.exec(q.data ?? "");
      if (pv) {
        const { lang } = await userOf(q.from.id, q.from.language_code);
        const done = (await db.execute(sql`update app.packs p set prior_visit = ${pv[2]} from app.users u
          where p.id = ${pv[1]} and u.id = p.user_id and u.telegram_id = ${q.from.id} and p.prior_visit is null returning p.id`)).rows.length > 0;
        void call("answerCallbackQuery", { callback_query_id: q.id, text: ({ kk: "Рақмет!", ru: "Спасибо!", en: "Thank you!" } as const)[lang] });
        if (done && q.message?.message_id) await call("editMessageText", { chat_id: chatId, message_id: q.message.message_id, text: TXT.priorThanks[lang] });
        return;
      }
      // 🏪 Мекеме сұрағы (0043): «vf:<сұрау>:n|s|r|u» — тек сұралған иесінің жауабы, бір рет
      const vf = /^vf:([0-9a-f-]{36}):([nsru])$/.exec(q.data ?? "");
      if (vf) {
        const { lang } = await userOf(q.from.id, q.from.language_code);
        const done = (await db.execute(sql`update app.venue_feedback f set answer = ${vf[2]}, answered_at = now() from app.users u
          where f.id = ${vf[1]} and u.id = f.user_id and u.telegram_id = ${q.from.id} and f.answer is null returning f.id`)).rows.length > 0;
        void call("answerCallbackQuery", { callback_query_id: q.id, text: ({ kk: "Рақмет!", ru: "Спасибо!", en: "Thank you!" } as const)[lang] });
        if (done && q.message?.message_id) await call("editMessageText", { chat_id: chatId, message_id: q.message.message_id, text: TXT.priorThanks[lang] });
        return;
      }
      void call("answerCallbackQuery", { callback_query_id: q.id });
      const { lang } = await userOf(q.from.id, q.from.language_code);
      const lg = /^lg:(kk|ru|en)$/.exec(q.data ?? "")?.[1] as BotLang | undefined;
      if (lg) {
        const done = (await db.execute(sql`update app.users set lang = ${lg} where telegram_id = ${q.from.id} returning id`)).rows.length > 0;
        await send(chatId, (done ? TXT.langDone : TXT.langGuest)[lg]);
      }
      else if (q.data === "support") await support(chatId, lang);
      else if (q.data === "help") await help(chatId, lang);
      else if (q.data === "business") await business(chatId, lang);
      return;
    }
    const m = u.message;
    if (!m || m.chat.type !== "private" || !m.from || m.from.is_bot) return; // тек жеке чат
    const text = (m.text ?? "").trim();
    const cmd = /^\/([a-z_]+)(?:@\w+)?(?:\s+(.*))?$/i.exec(text);
    const { lang } = await userOf(m.from.id, m.from.language_code);
    // Басқару иесі клиенттің хабарына Reply жасады — жауап клиентке кетеді
    if (!cmd && desk.isAdmin(m.from.id)) {
      const to = desk.target(m as SupportMessage);
      if (to) return void (await send(m.chat.id, (await desk.reply(m as SupportMessage, to)) ? "✅ Жауабыңыз клиентке жетті." : "⚠️ Жеткізілмеді: клиент ботты бұғаттаған болуы мүмкін."));
    }
    switch (cmd?.[1]?.toLowerCase()) {
      case "start": {
        const arg = cmd?.[2]?.trim() ?? "";
        if (arg === "support") return void (await support(m.chat.id, lang));
        const lg = /^login_([A-Za-z0-9_-]{20,60})$/.exec(arg);
        if (lg) return void (await loginAsk(m.chat.id, lg[1], lang));
        if (/^(pk_|or_|offer_|venue_|gift_|rc_|pay_|b_|ad_|v_|vo_|vc_|staff_|p_)/.test(arg)) {
          const btn = { kk: "Ашу", ru: "Открыть", en: "Open" }[lang];
          return void (await send(m.chat.id, { kk: "Medeo-да ашу үшін төмендегі батырманы басыңыз:", ru: "Нажмите кнопку ниже, чтобы открыть в Medeo:", en: "Tap the button below to open in Medeo:" }[lang], [[{ text: btn, url: startUrl(cfg, arg) }]]));
        }
        return void (await start(m.chat.id, m.from));
      }
      case "packs": return void (await packsCmd(m.chat.id, m.from));
      case "help": return void (await help(m.chat.id, lang));
      case "support": return void (await support(m.chat.id, lang));
      case "business": return void (await business(m.chat.id, lang));
      case "lang": return void (await send(m.chat.id, TXT.lang[lang], [LANGS.map((l) => ({ text: { kk: "Қазақша", ru: "Русский", en: "English" }[l], callback_data: `lg:${l}` }))]));
      default: {
        // Әкімші reply жасамай жазса — өзіне қолдау тикеті ретінде қайта жібермейміз (#29)
        if (!cmd && desk.isAdmin(m.from.id)) return void (await send(m.chat.id, { kk: "Клиентке жауап беру үшін оның хабарына «Жауап беру» (Reply) жасаңыз.", ru: "Чтобы ответить клиенту, используйте «Ответить» (Reply) на его сообщение.", en: "To reply to a client, use Reply on their message." }[lang]));
        // Командадан басқа кез келген хабар (мәтін, скриншот) — қолдауға жазылған сөз
        if (cmd || !desk.on) return void (await support(m.chat.id, lang));
        const done = await desk.deliver(m as SupportMessage, lang);
        return void (await send(m.chat.id, (done === "sent" ? TXT.supportSent : done === "slow" ? TXT.supportSlow : done === "none" ? TXT.supportAsk : TXT.supportFail)[lang]));
      }
    }
  }
  return { handle };
}

export function botRoutes(cfg: Config, db: Db, call?: TgCall) {
  const r = new Hono();
  const bot = makeBot(cfg, db, call);
  const secret = Buffer.from(webhookSecret(cfg));
  r.post("/webhook", async (c) => {
    const got = Buffer.from(c.req.header("x-telegram-bot-api-secret-token") ?? "");
    if (got.length !== secret.length || !timingSafeEqual(got, secret)) return c.json({ ok: false }, 401);
    try { await bot.handle(await c.req.json()); } catch (e) { console.error("bot update", (e as Error).message); } // дене журналға жазылмайды
    return c.json({ ok: true }); // әрқашан 200: Telegram қайта жібермесін (қайталанған жауап болмасын)
  });
  return r;
}
