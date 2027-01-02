// Нативті қосымшаның сілтемелері мен нұсқа бақылауы (N3, Патша 2026-11-29).
// 1) Төлемнен кейін қайту: банк беті (Halyk) backLink-ке тек https қабылдайды — сондықтан біздің /r/pay/<id> бетіне қайтады, ол
//    қосымшаның схемасына (medeo://pay/<id>) бұрады.
// 2) Universal Links / App Links: /.well-known/apple-app-site-association және assetlinks.json (баптау берілгенде ғана).
// 3) Нұсқа: GET /v1/app/config (ашық) және ескі нұсқаға 426 «update_required» (тек нативті қосымша, X-App-Platform + X-App-Version).
import { Hono, type MiddlewareHandler } from "hono";
import type { Config } from "./config.js";
import type { Db } from "../db/client.js";
import { featuresOf, getSettings } from "./settings.js";
import { botUrl } from "./links.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Төлемнен кейін қайтатын мекенжай: біздің бұру беті */
export const payReturnUrl = (cfg: Config, paymentId: string, base: string) => `${(cfg.PUBLIC_URL ?? base).replace(/\/$/, "")}/r/pay/${paymentId}`;

/** Семантикалық нұсқаны салыстыру: a < b → -1 */
export function cmpVersion(a: string, b: string) {
  const pa = a.split(".").map((x) => parseInt(x, 10) || 0), pb = b.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
}
const minOf = (cfg: Config, p: string) => (p === "ios" ? cfg.APP_MIN_VERSION_IOS : p === "android" ? cfg.APP_MIN_VERSION_ANDROID : undefined);

/** Ескі нұсқа: 426. Тек X-App-Platform (ios|android) жіберетін мобиль қосымшаға; панель мен Басқару бұл тақырыпты жібермейді. */
export const versionGate = (cfg: Config): MiddlewareHandler => async (c, next) => {
  const p = c.req.header("x-app-platform"), v = c.req.header("x-app-version");
  const min = p ? minOf(cfg, p) : undefined;
  if (min && v && /^\d+(\.\d+){0,3}$/.test(v) && cmpVersion(v, min) < 0) {
    return c.json({ ok: false, error: "update_required", minVersion: min, storeUrl: p === "ios" ? cfg.APP_STORE_URL ?? null : cfg.PLAY_STORE_URL ?? null }, 426);
  }
  await next();
};

export function appLinkRoutes(cfg: Config, db: Db) {
  const r = new Hono();
  // Банк бетінен қайту → қосымша. Схемаға бұру (302) — ASWebAuthenticationSession / Custom Tabs осы схеманы ұстап, бетті жабады.
  r.get("/r/pay/:id", (c) => {
    const id = c.req.param("id");
    if (!UUID.test(id)) return c.notFound();
    const to = `${cfg.APP_SCHEME}://pay/${id}`;
    // Кейбір браузерлер схемаға 302-ні орындамайды — HTML сілтемесі қосымша жол
    return c.html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=${to}"><title>Medeo</title>
<p style="font:16px system-ui;text-align:center;margin-top:40vh"><a href="${to}">Medeo қосымшасына оралу · Вернуться в Medeo</a></p>`, 302, { Location: to, "Cache-Control": "no-store" });
  });

  // iOS Universal Links: тек APPLE_TEAM_ID және APPLE_BUNDLE_ID берілгенде
  r.get("/.well-known/apple-app-site-association", (c) => {
    if (!cfg.APPLE_TEAM_ID || !cfg.APPLE_BUNDLE_ID) return c.notFound();
    const appID = `${cfg.APPLE_TEAM_ID}.${cfg.APPLE_BUNDLE_ID}`;
    return c.json({ applinks: { details: [{ appIDs: [appID], components: APP_PATHS.map((p) => ({ "/": p })) }] }, webcredentials: { apps: [appID] } });
  });
  // Android App Links: тек ANDROID_PACKAGE және ANDROID_CERT_SHA256 берілгенде
  r.get("/.well-known/assetlinks.json", (c) => {
    if (!cfg.ANDROID_PACKAGE || !cfg.ANDROID_CERT_SHA256) return c.notFound();
    const fp = cfg.ANDROID_CERT_SHA256.split(",").map((s) => s.trim()).filter(Boolean);
    return c.json([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: cfg.ANDROID_PACKAGE, sha256_cert_fingerprints: fp } }]);
  });

  // Қосымша ашылғанда бір рет сұрайды (кірусіз): жаңарту керек пе, дүкен сілтемелері, кіру жолдарының қайсысы қосулы
  r.get("/v1/app/config", async (c) => {
    const p = c.req.query("platform");
    const min = p ? minOf(cfg, p) : undefined;
    const v = c.req.query("version");
    // Дерекқор жауап бермесе де баптау келуі керек: қосымша мүмкіндіктер онда өшірулі деп беріледі
    const settings = await getSettings(db).catch(() => null);
    const features = settings?.features ?? featuresOf(null);
    return c.json({
      ok: true,
      minVersion: { ios: cfg.APP_MIN_VERSION_IOS ?? null, android: cfg.APP_MIN_VERSION_ANDROID ?? null },
      /** Қосымша мүмкіндіктер (Басқару қосады): сыйлау, бонус, мерзім ұзарту. Қосымша мәнді алмаса — өшірулі деп санайды */
      features,
      complaintHours: settings?.complaintHours ?? 24,
      updateRequired: Boolean(min && v && cmpVersion(v, min) < 0),
      storeUrls: { ios: cfg.APP_STORE_URL ?? null, android: cfg.PLAY_STORE_URL ?? null },
      auth: { phone: false, apple: p === "ios" && Boolean(cfg.APPLE_CLIENT_IDS.trim()),
        google: p === "ios" ? Boolean(cfg.GOOGLE_IOS_CLIENT_ID) : Boolean(cfg.GOOGLE_CLIENT_IDS.trim()),
        /** Бірінші ID — Web клиенті: Android қосымшасы Google терезесін сонымен ашады (құпия емес) */
        googleClientId: cfg.GOOGLE_CLIENT_IDS.split(",").map((s) => s.trim()).filter(Boolean)[0] ?? null,
        /** iOS Google OAuth клиент ID-і: iOS қосымшасы PKCE терезесін сонымен ашады (құпия емес) */
        googleIosClientId: cfg.GOOGLE_IOS_CLIENT_ID ?? null, telegram: true,
        /** Telegram-ның ресми кіруі: Android-та әрқашан, iOS-та TELEGRAM_LOGIN_IOS=1 қойылғанда (BotFather-де iOS тіркелген соң). null — бот арқылы растау */
        telegramLogin: (p === "android" || (p === "ios" && (cfg.TELEGRAM_LOGIN_IOS === "1" || cfg.TELEGRAM_LOGIN_IOS === "true"))) && cfg.TELEGRAM_LOGIN_CLIENT_ID && cfg.TELEGRAM_LOGIN_REDIRECT
          ? { clientId: cfg.TELEGRAM_LOGIN_CLIENT_ID, redirectUri: cfg.TELEGRAM_LOGIN_REDIRECT } : null,
        /** Ескі APK-лармен үйлесімділік үшін бос массив (телефон/SMS кіруі толық алынып тасталған) */
        otpChannels: [] },
      support: { telegram: cfg.SUPPORT_USERNAME ? `https://t.me/${cfg.SUPPORT_USERNAME}` : `${botUrl(cfg)}?start=support` },
    }, 200, { "Cache-Control": "public, max-age=300" });
  });
  return r;
}

/** Қосымшада ашылатын жолдар (сайтта болса да): мекеме жапсырмасы, сыйлық, төлемнен қайту, ұсыныс/мекеме беттері */
export const APP_PATHS = ["/b/*", "/r/pay/*", "/app/*", "/gift/*", "/o/*", "/v/*"];
