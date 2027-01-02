// Провайдерді таңдау: PAYMENTS_PROVIDER (әзірге тек test). Нақты провайдер қосу:
//   1) src/payments/<name>.ts — PaymentProvider-ды жүзеге асыру (charge, tokenize, webhook — қолтаңбаны міндетті тексеру);
//   2) config.ts: PAYMENTS_PROVIDER енумына қосу, кілттер — Secret Manager арқылы;
//   3) клиентте: провайдердің кітапханасымен криптограмма жасау (карта нөмірі серверге келмейді); қазір қосымша тек банктің өз бетін ашады.
import type { Config } from "../core/config.js";
import { signKey, verifyKeys } from "../core/secret.js";
import type { PaymentProvider } from "./types.js";
import { testProvider } from "./test.js";
import { halykProvider } from "./halyk.js";
import { isSandboxKey, xpaymentProvider } from "./xpayment.js";

const cache = new WeakMap<Config, Map<string, PaymentProvider>>();
/** Аты бойынша провайдер (жоқ не бапталмаған болса — null). Ескі төлемнің қайтаруы мен вебхугы — СОЛ төлемнің провайдері арқылы:
 *  кейін басқа банкке ауыссақ та, бұрынғы төлемдер өз банкі арқылы қайтарылады (бұрын «provider_mismatch» болып қалатын). */
export function providerByName(cfg: Config, name: string): PaymentProvider | null {
  let m = cache.get(cfg);
  if (!m) { m = new Map(); cache.set(cfg, m); }
  if (!m.has(name)) {
    const p = name === "test" ? testProvider(signKey(cfg), verifyKeys(cfg))
      : name === "halyk" && cfg.HALYK_CLIENT_ID && cfg.HALYK_CLIENT_SECRET && cfg.HALYK_TERMINAL_ID
        ? halykProvider({ env: cfg.HALYK_ENV, clientId: cfg.HALYK_CLIENT_ID, clientSecret: cfg.HALYK_CLIENT_SECRET, terminalId: cfg.HALYK_TERMINAL_ID, publicUrl: cfg.PUBLIC_URL, qr: cfg.HALYK_QR === "on", hashKey: signKey(cfg), hashKeys: verifyKeys(cfg) })
        : name === "xpayment" ? xpayProvider(cfg)
        : null;
    if (!p) return null;
    m.set(name, p);
  }
  return m.get(name)!;
}
/** Kaspi Pay (xPayment): кілт бар және режимге сәйкес болса. Сынақ кілті нақты режимде жұмыс істемейді (клиент ешқашан төлей алмас еді),
 *  нақты кілт сынақ режимінде жұмыс істемейді (сынақта нақты ақша алынып кетпеуі үшін). */
function xpayProvider(cfg: Config) {
  const key = cfg.XPAY_API_KEY;
  if (!key) return null;
  if (isSandboxKey(key) !== (cfg.PAYMENTS_MODE === "test")) { console.error("xpayment: кілт пен PAYMENTS_MODE сәйкес емес — Kaspi өшірулі"); return null; }
  return xpaymentProvider({ apiKey: key, device: cfg.XPAY_DEVICE, webhookSecrets: (cfg.XPAY_WEBHOOK_SECRET ?? "").split(",").map((x) => x.trim()).filter(Boolean) });
}
/** Нақты Kaspi төлемі қосулы ма */
export const kaspiProvider = (cfg: Config) => providerByName(cfg, "xpayment");
/** Банк бетіндегі (hosted) қосымша провайдерлер: кілттері берілгені қосымшада «Банк картасы · …» болып шығады */
export const hostedProviders = (cfg: Config) => ["halyk"].map((n) => providerByName(cfg, n)).filter((p): p is PaymentProvider => Boolean(p?.hosted));
/** Жаңа төлемдерге қолданылатын провайдер (PAYMENTS_PROVIDER) */
export function paymentProvider(cfg: Config): PaymentProvider {
  const p = providerByName(cfg, cfg.PAYMENTS_PROVIDER);
  if (!p) throw new Error("payments provider not configured: " + cfg.PAYMENTS_PROVIDER);
  return p;
}
export type { CardInfo, ChargeResult, FailReason, PaymentProvider, WebhookEvent } from "./types.js";
