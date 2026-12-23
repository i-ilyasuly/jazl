// Растау кодын жіберу (Патша, 2026-11-30: «нақты SMS провайдерін қосуды іске асырайық», «телеграмға келгені сияқты ватсапқа да»).
// Арналар реті OTP_CHANNELS (әдепкі telegram,whatsapp,sms): алдымен Telegram Gateway (клиенттің Telegram-ындағы «Verification Codes»),
// жетпесе — WhatsApp (Meta Cloud API, authentication үлгісі), жетпесе — SMS (Mobizon не SMSC.kz). Әр арна кілті болғанда ғана қосылады.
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

export type SmsChannel = "telegram" | "whatsapp" | "sms";
/** Кодты жіберу: phone — +77XXXXXXXXX, text — толық SMS мәтіні, code — 6 таңба; prefer — нақты арна не auto (ретімен) */
export type CodeSender = (m: { phone: string; text: string; code: string; prefer?: "auto" | SmsChannel; /** клиент тілі: WhatsApp үлгісінің тілі */ lang?: "kk" | "ru" | "en" }) => Promise<{ channel: SmsChannel }>;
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

/** WhatsApp Cloud API (Meta, ресми): Meta-да бекітілген «authentication» санатындағы үлгі (кодты көшіру батырмасымен).
 *  POST https://graph.facebook.com/<нұсқа>/<PHONE_NUMBER_ID>/messages  Authorization: Bearer <жүйелік пайдаланушы токені>
 *  Дене: үлгі body-сына және көшіру батырмасына (button url, index 0) бірдей код. Жауап: { messages: [{ id }] } не { error: { code, message } }.
 *  Ескерту: нөмір WhatsApp-та тіркелмесе, Meta мұны кейін (вебхукпен) хабарлайды — сондықтан клиентте «SMS-пен алу» батырмасы бар. */
export function whatsappCloud(o: { token: string; phoneNumberId: string; template: string; lang: string; version: string }, f: Fetch) {
  return async (phone: string, code: string, lang?: string) => {
    const r = await f(`https://graph.facebook.com/${o.version}/${encodeURIComponent(o.phoneNumberId)}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${o.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp", recipient_type: "individual", to: phone.replace(/^\+/, ""), type: "template",
        template: { name: o.template, language: { code: lang ?? o.lang }, components: [
          { type: "body", parameters: [{ type: "text", text: code }] },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
        ] },
      }), signal: AbortSignal.timeout(TIMEOUT),
    });
    const j = (await r.json().catch(() => null)) as { messages?: { id: string }[]; error?: { code?: number } } | null;
    if (!r.ok || !j?.messages?.length) throw new SmsError("whatsapp", String(j?.error?.code ?? r.status));
  };
}

type Send = (phone: string, text: string, code: string, lang?: "kk" | "ru" | "en") => Promise<void>;
/** Қолжетімді арналар реті бойынша (OTP_CHANNELS, әдепкі: telegram,whatsapp,sms) */
export function otpChannels(cfg: Config, opts: { fetch?: Fetch; ttl?: number } = {}): { name: SmsChannel; send: Send }[] {
  if (cfg.SMS_PROVIDER === "off" || cfg.SMS_PROVIDER === "test") return [];
  const f = opts.fetch ?? fetch;
  const sender = cfg.SMS_SENDER || undefined;
  const smsFn = cfg.SMS_PROVIDER === "mobizon" && cfg.MOBIZON_API_KEY ? mobizon(cfg.MOBIZON_API_KEY, sender, f)
    : cfg.SMS_PROVIDER === "smsc" && cfg.SMSC_LOGIN && cfg.SMSC_PASSWORD ? smsc(cfg.SMSC_LOGIN, cfg.SMSC_PASSWORD, sender, f)
    : null;
  const tg = cfg.TG_GATEWAY_TOKEN ? telegramGateway(cfg.TG_GATEWAY_TOKEN, opts.ttl ?? 300, f) : null;
  const wa = cfg.WA_TOKEN && cfg.WA_PHONE_NUMBER_ID
    ? whatsappCloud({ token: cfg.WA_TOKEN, phoneNumberId: cfg.WA_PHONE_NUMBER_ID, template: cfg.WA_TEMPLATE, lang: cfg.WA_TEMPLATE_LANG, version: cfg.WA_GRAPH_VERSION }, f) : null;
  const all: Record<SmsChannel, Send | null> = {
    telegram: tg && ((p, _t, c) => tg(p, c)),
    // Ағылшынша WhatsApp үлгісі Meta-да бекітілгені белгісіз (бекітілмеген тілде Meta қате береді): ағылшын тілді клиентке әдепкі тілдегі (WA_TEMPLATE_LANG) үлгі кетеді
    whatsapp: wa && ((p, _t, c, l) => wa(p, c, l === "en" ? undefined : l)),
    sms: smsFn && ((p, t) => smsFn(p, t)),
  };
  const order = cfg.OTP_CHANNELS.split(",").map((x) => x.trim()).filter((x): x is SmsChannel => x === "telegram" || x === "whatsapp" || x === "sms");
  return [...new Set(order)].flatMap((n) => (all[n] ? [{ name: n, send: all[n]! }] : []));
}

/** Конфигурация бойынша жіберуші: null — телефонмен кіру өшірулі (SMS_PROVIDER=off не бірде-бір арнаның кілті жоқ).
 *  prefer: auto — арналарды ретімен байқайды (сәтсіз болса — келесісі); telegram | whatsapp | sms — тек сол арна. */
export function makeCodeSender(cfg: Config, opts: { fetch?: Fetch; ttl?: number } = {}): CodeSender | null {
  const list = otpChannels(cfg, opts);
  if (!list.length) return null;
  return async ({ phone, text, code, prefer = "auto", lang }) => {
    const tries = prefer === "auto" ? list : list.filter((x) => x.name === prefer);
    if (!tries.length) throw new SmsError("none", "channel_unavailable");
    let last: unknown;
    for (const [i, ch] of tries.entries()) {
      try { await ch.send(phone, text, code, lang); return { channel: ch.name }; }
      catch (e) { last = e; if (i < tries.length - 1) console.warn(`otp: ${ch.name} → ${tries[i + 1].name} (${(e as SmsError).code ?? "error"})`); }
    }
    throw last;
  };
}
