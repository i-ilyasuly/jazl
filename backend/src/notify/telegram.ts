// Telegram Bot API арқылы хабарлама жіберу (тек @Mmedeo_bot).
import type { Config } from "../core/config.js";
import { startUrl } from "../core/links.js";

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
