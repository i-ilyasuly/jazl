// Нақты SMS провайдері (Патша, 2026-11-30: «нақты SMS провайдерін қосуды іске асырайық»).
// Кірудің растау коды осы модуль арқылы кетеді. Ең арзан жол — алдымен Telegram Gateway (кодты клиенттің Telegram-ына
// «Verification Codes» чатына жібереді, SMS-тен әлдеқайда арзан), жетпесе — SMS (Mobizon не SMSC.kz).
//
// API пішімдері провайдерлердің ресми кітапханаларынан алынды:
//   Mobizon:  GET/POST https://api.mobizon.kz/service/message/sendsmsmessage?api=v1&apiKey=…&output=json
//             дене: recipient=77XXXXXXXXX, text, from (тіркелген альфа-атау, міндетті емес). Жауап: { code, data: { messageId }, message }; code 0 не 100 — сәтті.
//             (github.com/mobizon/mobizon-php: src/MobizonApi.php, docs/examples/send_message.php)
//   SMSC.kz:  POST https://smsc.kz/sys/send.php  login, psw, phones, mes, sender, charset=utf-8, fmt=3 → { id, cnt } не { error, error_code }
//             (npm node-smsc: lib/api/send.js, lib/api_call.js)
//   Telegram: POST https://gatewayapi.telegram.org/sendVerificationMessage  Authorization: Bearer <token>
//             { phone_number: "+77…", code, ttl } → { ok, result: { request_id, … } } не { ok: false, error }
//             (github.com/Juratbek/telegram-gateway: src/client.ts, src/types.ts)
//
// Құпиялар (кілт, құпиясөз, токен) тек сервер ортасының айнымалыларында (Secret Manager) — кодта да, журналда да жоқ.
// Журналға тек провайдер аты мен қате коды жазылады (URL емес: Mobizon кілті URL ішінде).
import type { Config } from "../config.js";

export type SmsChannel = "telegram" | "sms";
/** Кодты жіберу: phone — +77XXXXXXXXX, text — толық SMS мәтіні, code — 6 таңба; prefer — «sms» болса Telegram-сыз */
export type CodeSender = (m: { phone: string; text: string; code: string; prefer?: "auto" | "sms" }) => Promise<{ channel: SmsChannel }>;
export type Fetch = typeof fetch;

export class SmsError extends Error {
  constructor(public provider: string, public code: string) { super(`${provider}: ${code}`); }
}

const TIMEOUT = 8000;

export function mobizon(apiKey: string, sender: string | undefined, f: Fetch) {
  return async (phone: string, text: string) => {
    const url = `https://api.mobizon.kz/service/message/sendsmsmessage?api=v1&output=json&apiKey=${encodeURIComponent(apiKey)}`;
    const body = new URLSearchParams({ recipient: phone.replace(/^\+/, ""), text, ...(sender ? { from: sender } : {}) });
    const r = await f(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body, signal: AbortSignal.timeout(TIMEOUT) });
    const j = (await r.json().catch(() => null)) as { code?: number; message?: string } | null;
    if (!r.ok || !j || (j.code !== 0 && j.code !== 100)) throw new SmsError("mobizon", String(j?.code ?? r.status));
  };
}

export function smsc(login: string, password: string, sender: string | undefined, f: Fetch) {
  return async (phone: string, text: string) => {
    const body = new URLSearchParams({ login, psw: password, phones: phone.replace(/^\+/, ""), mes: text, charset: "utf-8", fmt: "3", ...(sender ? { sender } : {}) });
    const r = await f("https://smsc.kz/sys/send.php", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body, signal: AbortSignal.timeout(TIMEOUT) });
    const j = (await r.json().catch(() => null)) as { id?: number; error_code?: number } | null;
    if (!r.ok || !j || j.error_code || j.id === undefined) throw new SmsError("smsc", String(j?.error_code ?? r.status));
  };
}

export function telegramGateway(token: string, ttl: number, f: Fetch) {
  return async (phone: string, code: string) => {
    const r = await f("https://gatewayapi.telegram.org/sendVerificationMessage", {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ phone_number: phone, code, ttl }), signal: AbortSignal.timeout(TIMEOUT),
    });
    const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!r.ok || !j?.ok) throw new SmsError("telegram", j?.error ?? String(r.status));
  };
}

/** Конфигурация бойынша жіберуші: null — телефонмен кіру өшірулі (SMS_PROVIDER=off не кілттер жоқ) */
export function makeCodeSender(cfg: Config, opts: { fetch?: Fetch; ttl?: number } = {}): CodeSender | null {
  const f = opts.fetch ?? fetch;
  const sender = cfg.SMS_SENDER || undefined;
  const sms = cfg.SMS_PROVIDER === "mobizon" && cfg.MOBIZON_API_KEY ? mobizon(cfg.MOBIZON_API_KEY, sender, f)
    : cfg.SMS_PROVIDER === "smsc" && cfg.SMSC_LOGIN && cfg.SMSC_PASSWORD ? smsc(cfg.SMSC_LOGIN, cfg.SMSC_PASSWORD, sender, f)
    : null;
  const tg = cfg.TG_GATEWAY_TOKEN && (cfg.SMS_PROVIDER === "mobizon" || cfg.SMS_PROVIDER === "smsc" || cfg.SMS_PROVIDER === "telegram")
    ? telegramGateway(cfg.TG_GATEWAY_TOKEN, opts.ttl ?? 300, f) : null;
  if (!sms && !tg) return null;
  return async ({ phone, text, code, prefer = "auto" }) => {
    if (tg && prefer !== "sms") {
      try { await tg(phone, code); return { channel: "telegram" }; }
      catch (e) { if (!sms) throw e; console.warn(`otp: telegram → sms (${(e as SmsError).code ?? "error"})`); }
    }
    if (!sms) throw new SmsError("none", "sms_unavailable");
    await sms(phone, text);
    return { channel: "sms" };
  };
}
