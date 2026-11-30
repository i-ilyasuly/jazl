// Нақты растау коды провайдерлері (Патша, 2026-11-30): Mobizon, SMSC.kz, Telegram Gateway → SMS. Желіге шықпайды — fetch жалған.
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { makeCodeSender, SmsError } from "../src/auth/sms.js";

const TOKEN = "123456:TEST-token-not-real";
type Call = { url: string; init: RequestInit };
const fake = (replies: ((c: Call) => unknown)[]) => {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit) => { const c = { url: String(url), init }; calls.push(c); const r = replies[Math.min(calls.length - 1, replies.length - 1)](c);
    return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } }); }) as unknown as typeof fetch;
  return { f, calls };
};
const cfg = (env: Record<string, string>) => loadConfig({ DATABASE_URL: "x", BOT_TOKEN: TOKEN, NODE_ENV: "test", ...env });
const msg = { phone: "+77011234512", text: "Medeo коды: 123456", code: "123456" };

describe("SMS провайдерлері", () => {
  it("off немесе кілтсіз — жіберуші жоқ (телефонмен кіру өшірулі)", () => {
    expect(makeCodeSender(cfg({}))).toBeNull();
    expect(makeCodeSender(cfg({ SMS_PROVIDER: "mobizon" }))).toBeNull();
    expect(makeCodeSender(cfg({ SMS_PROVIDER: "smsc", SMSC_LOGIN: "medeo" }))).toBeNull();
  });

  it("Mobizon: дұрыс URL мен дене, code 0 — сәтті; басқа code — қате", async () => {
    const ok = fake([() => ({ code: 0, data: { messageId: "1" }, message: "" })]);
    const s = makeCodeSender(cfg({ SMS_PROVIDER: "mobizon", MOBIZON_API_KEY: "kz_test_key_0123456789", SMS_SENDER: "Medeo" }), { fetch: ok.f })!;
    expect(await s(msg)).toEqual({ channel: "sms" });
    const u = new URL(ok.calls[0].url);
    expect(u.origin + u.pathname).toBe("https://api.mobizon.kz/service/message/sendsmsmessage");
    expect(u.searchParams.get("apiKey")).toBe("kz_test_key_0123456789");
    expect(u.searchParams.get("output")).toBe("json");
    const body = new URLSearchParams(String(ok.calls[0].init.body));
    expect(body.get("recipient")).toBe("77011234512");
    expect(body.get("from")).toBe("Medeo");
    expect(body.get("text")).toContain("123456");
    const bad = fake([() => ({ code: 1, data: {}, message: "Ошибка" })]);
    const s2 = makeCodeSender(cfg({ SMS_PROVIDER: "mobizon", MOBIZON_API_KEY: "kz_test_key_0123456789" }), { fetch: bad.f })!;
    await expect(s2(msg)).rejects.toBeInstanceOf(SmsError);
    // Қате хабарында кілт жоқ
    await s2(msg).catch((e: Error) => expect(e.message).not.toContain("kz_test_key"));
  });

  it("SMSC.kz: send.php, fmt=3, utf-8; error_code — қате", async () => {
    const ok = fake([() => ({ id: 42, cnt: 1 })]);
    const s = makeCodeSender(cfg({ SMS_PROVIDER: "smsc", SMSC_LOGIN: "medeo", SMSC_PASSWORD: "secret-pass" }), { fetch: ok.f })!;
    expect(await s(msg)).toEqual({ channel: "sms" });
    expect(ok.calls[0].url).toBe("https://smsc.kz/sys/send.php");
    const body = new URLSearchParams(String(ok.calls[0].init.body));
    expect(Object.fromEntries(["login", "phones", "fmt", "charset"].map((k) => [k, body.get(k)]))).toEqual({ login: "medeo", phones: "77011234512", fmt: "3", charset: "utf-8" });
    const bad = fake([() => ({ error: "parameters error", error_code: 1 })]);
    await expect(makeCodeSender(cfg({ SMS_PROVIDER: "smsc", SMSC_LOGIN: "medeo", SMSC_PASSWORD: "x" }), { fetch: bad.f })!(msg)).rejects.toThrow("smsc: 1");
  });

  it("Telegram Gateway алдымен; сәтсіз болса — SMS; prefer: sms — тікелей SMS", async () => {
    const env = { SMS_PROVIDER: "mobizon", MOBIZON_API_KEY: "kz_test_key_0123456789", TG_GATEWAY_TOKEN: "tg_gateway_token_0123456789" };
    const okTg = fake([() => ({ ok: true, result: { request_id: "r1" } })]);
    expect(await makeCodeSender(cfg(env), { fetch: okTg.f })!(msg)).toEqual({ channel: "telegram" });
    expect(okTg.calls[0].url).toBe("https://gatewayapi.telegram.org/sendVerificationMessage");
    expect((okTg.calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer tg_gateway_token_0123456789");
    expect(JSON.parse(String(okTg.calls[0].init.body))).toMatchObject({ phone_number: "+77011234512", code: "123456", ttl: 300 });
    const fall = fake([() => ({ ok: false, error: "PHONE_NUMBER_NOT_FOUND" }), () => ({ code: 0, data: {} })]);
    expect(await makeCodeSender(cfg(env), { fetch: fall.f })!(msg)).toEqual({ channel: "sms" });
    expect(fall.calls.map((c) => new URL(c.url).host)).toEqual(["gatewayapi.telegram.org", "api.mobizon.kz"]);
    const direct = fake([() => ({ code: 0, data: {} })]);
    expect(await makeCodeSender(cfg(env), { fetch: direct.f })!({ ...msg, prefer: "sms" })).toEqual({ channel: "sms" });
    expect(direct.calls).toHaveLength(1);
    // Тек Telegram режимі: SMS жоқ, Telegram сәтсіз — қате
    const only = fake([() => ({ ok: false, error: "BALANCE_TOO_LOW" })]);
    await expect(makeCodeSender(cfg({ SMS_PROVIDER: "telegram", TG_GATEWAY_TOKEN: "tg_gateway_token_0123456789" }), { fetch: only.f })!(msg)).rejects.toThrow("telegram: BALANCE_TOO_LOW");
  });
});

// Толық жол: /v1/auth/phone/start → Mobizon (жалған) → кодты SMS мәтінінен алып /verify. TEST_DATABASE_URL.
import pg from "pg";
import { createApp } from "../src/app.js";
import { createDb } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";
const DBURL = process.env.TEST_DATABASE_URL;
(DBURL ? describe : describe.skip)("SMS: кіру жолы нақты провайдермен", () => {
  it("код SMS-пен келеді, жауапта devCode жоқ, channel=sms; кілт жауапқа шықпайды", async () => {
    const admin = new pg.Client({ connectionString: DBURL });
    await admin.connect(); await admin.query("drop schema if exists app cascade; drop schema if exists app_migrations cascade"); await admin.end();
    await runMigrations(DBURL!, "disable");
    const c = loadConfig({ DATABASE_URL: DBURL, BOT_TOKEN: TOKEN, DB_SSL: "disable", NODE_ENV: "test", SMS_PROVIDER: "mobizon", MOBIZON_API_KEY: "kz_test_key_0123456789", SMS_SENDER: "Medeo" });
    const dbh = createDb(c);
    try {
      const sms = fake([() => ({ code: 0, data: { messageId: "9" }, message: "" })]);
      const app = createApp(c, dbh.db, { auth: { fetch: sms.f } });
      const cfgRes = await (await app.request("/v1/app/config")).json();
      expect(cfgRes.auth.phone).toBe(true);
      const st = await app.request("/v1/auth/phone/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: "8 701 123 45 12" }) });
      const sj = await st.json();
      expect(st.status).toBe(200);
      expect(sj).toMatchObject({ ok: true, channel: "sms" });
      expect(sj.devCode).toBeUndefined();
      expect(JSON.stringify(sj)).not.toContain("kz_test_key");
      const text = new URLSearchParams(String(sms.calls[0].init.body)).get("text")!;
      const code = text.match(/\d{6}/)![0];
      const v = await app.request("/v1/auth/phone/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: "+77011234512", code, client: { platform: "ios" } }) });
      expect(v.status).toBe(200);
      // Провайдер қатесі → 502 sms_failed
      const bad = fake([() => ({ code: 3, message: "no money" })]);
      const app2 = createApp(c, dbh.db, { auth: { fetch: bad.f } });
      const st2 = await app2.request("/v1/auth/phone/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: "+77019998877" }) });
      expect(st2.status).toBe(502);
      // Сәтсіз жіберу есептелмейді: жазба өшірілді, бірден қайта сұрауға болады (too_soon емес)
      expect((await dbh.pool.query("select count(*)::int as n from app.otp_codes where phone = '+77019998877'")).rows[0].n).toBe(0);
      const st3 = await app.request("/v1/auth/phone/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: "+77019998877" }) });
      expect(st3.status).toBe(200);
    } finally { await dbh.pool.end(); }
  });
});

describe("WhatsApp арнасы (Meta Cloud API)", () => {
  const wa = { WA_TOKEN: "wa_system_user_token_0123456789", WA_PHONE_NUMBER_ID: "1234567890123", WA_TEMPLATE: "medeo_code", WA_TEMPLATE_LANG: "kk" };
  it("үлгі хабары: дұрыс URL, Bearer, body мен көшіру батырмасында бірдей код", async () => {
    const ok = fake([() => ({ messaging_product: "whatsapp", messages: [{ id: "wamid.X" }] })]);
    const s = makeCodeSender(cfg({ SMS_PROVIDER: "telegram", ...wa }), { fetch: ok.f })!;
    expect(await s(msg)).toEqual({ channel: "whatsapp" });
    expect(ok.calls[0].url).toBe("https://graph.facebook.com/v23.0/1234567890123/messages");
    expect((ok.calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer wa_system_user_token_0123456789");
    const b = JSON.parse(String(ok.calls[0].init.body));
    expect(b).toMatchObject({ messaging_product: "whatsapp", to: "77011234512", type: "template", template: { name: "medeo_code", language: { code: "kk" } } });
    expect(b.template.components).toEqual([
      { type: "body", parameters: [{ type: "text", text: "123456" }] },
      { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "123456" }] },
    ]);
  });

  it("рет: Telegram → WhatsApp → SMS; таңдалған арна ғана; бапталмаған арна — channel_unavailable", async () => {
    const env = { SMS_PROVIDER: "mobizon", MOBIZON_API_KEY: "kz_test_key_0123456789", TG_GATEWAY_TOKEN: "tg_gateway_token_0123456789", ...wa };
    const chain = fake([() => ({ ok: false, error: "PHONE_NUMBER_NOT_FOUND" }), () => ({ error: { code: 131026, message: "x" } }), () => ({ code: 0, data: {} })]);
    expect(await makeCodeSender(cfg(env), { fetch: chain.f })!(msg)).toEqual({ channel: "sms" });
    expect(chain.calls.map((c) => new URL(c.url).host)).toEqual(["gatewayapi.telegram.org", "graph.facebook.com", "api.mobizon.kz"]);
    const only = fake([() => ({ messages: [{ id: "w" }] })]);
    expect(await makeCodeSender(cfg(env), { fetch: only.f })!({ ...msg, prefer: "whatsapp" })).toEqual({ channel: "whatsapp" });
    expect(only.calls).toHaveLength(1);
    // Ретті өзгерту: WhatsApp бірінші
    const first = fake([() => ({ messages: [{ id: "w" }] })]);
    expect(await makeCodeSender(cfg({ ...env, OTP_CHANNELS: "whatsapp,telegram,sms" }), { fetch: first.f })!(msg)).toEqual({ channel: "whatsapp" });
    // WhatsApp бапталмаған
    const noWa = makeCodeSender(cfg({ SMS_PROVIDER: "mobizon", MOBIZON_API_KEY: "kz_test_key_0123456789" }), { fetch: first.f })!;
    await expect(noWa({ ...msg, prefer: "whatsapp" })).rejects.toMatchObject({ code: "channel_unavailable" });
  });
});

describe("WhatsApp тілі", () => {
  it("клиент тілі ru болса — үлгі тілі ru", async () => {
    const ok = fake([() => ({ messages: [{ id: "w" }] })]);
    await makeCodeSender(cfg({ SMS_PROVIDER: "telegram", WA_TOKEN: "wa_system_user_token_0123456789", WA_PHONE_NUMBER_ID: "1234567890123" }), { fetch: ok.f })!({ ...msg, lang: "ru" });
    expect(JSON.parse(String(ok.calls[0].init.body)).template.language.code).toBe("ru");
  });
});
