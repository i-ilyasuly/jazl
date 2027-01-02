// Қолдау көпірі (2026-12-24): клиент ботқа жазады → хабар басқару иелеріне (ADMIN_IDS) барады → иесі сол хабарға «Жауап беру» (Reply) арқылы
// жазса, жауап клиенттің чатына кетеді. Бұрынғы мини апптағы «Мәселе туралы жазу» формасы ешқайда жіберілмейтін үлгі еді.
// Күй сақталмайды: клиенттің кім екені хабардың өзіндегі «#u<Telegram ID>» белгісінен оқылады, сондықтан сервер қайта қосылса да жұмыс істейді.
import type { Config } from "../core/config.js";
import type { TgCall } from "./api.js";
import { esc, type BotLang } from "./texts.js";

export type SupportMessage = {
  message_id: number; chat: { id: number }; from: { id: number; first_name?: string; last_name?: string; username?: string };
  text?: string; caption?: string; photo?: unknown; document?: unknown; video?: unknown; voice?: unknown;
  reply_to_message?: { text?: string; caption?: string; from?: { is_bot?: boolean } };
};
const MAX = 10, WINDOW_MS = 10 * 60_000;

export function supportBridge(cfg: Config, call: TgCall) {
  const admins = cfg.ADMIN_IDS.split(",").map((x) => x.trim()).filter((x) => /^\d+$/.test(x));
  const seen = new Map<number, number[]>(); // бір адамнан 10 минутта 10 хабар
  const slow = (id: number, now = Date.now()) => {
    const list = (seen.get(id) ?? []).filter((t) => now - t < WINDOW_MS);
    if (list.length >= MAX) { seen.set(id, list); return true; }
    if (seen.size > 5000) seen.clear();
    seen.set(id, [...list, now]);
    return false;
  };
  return {
    /** Қабылдайтын адам бар ма */
    on: admins.length > 0 && !cfg.SUPPORT_USERNAME,
    isAdmin: (id: number) => admins.includes(String(id)),
    /** Клиенттің хабарын иелерге жеткізу. "none" — жіберетін мазмұн жоқ (стикер т.б.) */
    async deliver(m: SupportMessage, lang: BotLang): Promise<"sent" | "slow" | "failed" | "none"> {
      const media = Boolean(m.photo || m.document || m.video || m.voice);
      const text = (m.text ?? m.caption ?? "").trim();
      if (!media && !text) return "none";
      if (slow(m.from.id)) return "slow";
      const name = [m.from.first_name, m.from.last_name].filter(Boolean).join(" ") || "Аты жоқ";
      const head = `💬 <b>Қолдау</b> · ${esc(name)}${m.from.username ? ` · @${esc(m.from.username)}` : ""} · ${lang}`;
      const foot = `\n\n<i>Жауап беру үшін осы хабарға Reply жасап жазыңыз</i> #u${m.from.id}`;
      const body = `${head}${text ? `\n\n${esc(text.slice(0, media ? 700 : 3000))}` : ""}${foot}`;
      const res = await Promise.all(admins.map((a) => (media
        ? call("copyMessage", { chat_id: Number(a), from_chat_id: m.chat.id, message_id: m.message_id, caption: body, parse_mode: "HTML" })
        : call("sendMessage", { chat_id: Number(a), text: body, parse_mode: "HTML", link_preview_options: { is_disabled: true } }))));
      return res.some((r) => r.ok) ? "sent" : "failed";
    },
    /** Иесі Reply жасаған хабардан клиентті тану; қолдау хабары болмаса — null */
    target(m: SupportMessage): number | null {
      const r = m.reply_to_message;
      if (!r?.from?.is_bot) return null;
      const id = /#u(\d{3,16})\s*$/.exec(r.text ?? r.caption ?? "")?.[1];
      return id ? Number(id) : null;
    },
    /** Иесінің жауабын клиентке көшіру (кімнен екені көрсетілмейді) */
    reply: async (m: SupportMessage, to: number) => (await call("copyMessage", { chat_id: to, from_chat_id: m.chat.id, message_id: m.message_id })).ok,
  };
}
