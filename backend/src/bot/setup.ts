// Боттың баптауларын орнату: сервер жаңарған соң өзі (setupOnce, app.ts /cron/tick) не қолмен (Cloud Run job: node dist/bot/setup.js). Қайта іске қосуға болады — нәтиже бірдей.
// Ретімен: getMe (дұрыс бот па) → мәзір батырмасы (командалар) → командалар → сипаттамалар → вебхук.
import { sql } from "drizzle-orm";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import { tgApi, webhookSecret, type TgCall } from "./api.js";
import { COMMANDS, DESCRIPTION, LANGS, SHORT } from "./texts.js";

export async function runSetup(cfg: Config, call: TgCall = tgApi(cfg), log: (s: string) => void = console.log, webhook = true) {
  const step = async (name: string, method: string, body?: unknown) => {
    const r = await call(method, body);
    log(`${r.ok ? "✓" : "✗"} ${name}${r.ok ? "" : ` — ${r.description ?? "қате"}`}`);
    return r;
  };
  const me = await call("getMe");
  const username = (me.result as { username?: string } | undefined)?.username;
  if (!me.ok || username?.toLowerCase() !== cfg.MINIAPP_BOT_USERNAME.toLowerCase()) {
    log(`✗ Бот табылмады не басқа бот (${username ?? "?"}), күтілгені @${cfg.MINIAPP_BOT_USERNAME} — ештеңе өзгертілмеді`);
    return false;
  }
  log(`✓ Бот: @${username}`);
  // Мини апп жойылды (2026-12-24): чаттағы «Medeo» мини апп батырмасының орнына командалар мәзірі. Батырманы жай ғана қоймау жеткіліксіз —
  // бұрынғысы Telegram-да сақтаулы тұр, сондықтан анық ауыстырамыз. Негізгі мини апп (бот профиліндегі «Ашу») BotFather-де қолмен өшіріледі.
  await step("Мәзір батырмасы: командалар", "setChatMenuButton", { menu_button: { type: "commands" } });
  for (const l of LANGS) {
    const lc = l === "kk" ? undefined : l; // қазақша — әдепкі (тілі бөлек көрсетілмеген барлық адамға), орысша — ru
    await step(`Командалар (${l})`, "setMyCommands", { commands: COMMANDS[l], ...(lc ? { language_code: lc } : {}) });
    await step(`Қысқа сипаттама (${l})`, "setMyShortDescription", { short_description: SHORT[l], ...(lc ? { language_code: lc } : {}) });
    await step(`«Бот не істей алады?» (${l})`, "setMyDescription", { description: DESCRIPTION[l], ...(lc ? { language_code: lc } : {}) });
  }
  if (!webhook) return true;
  if (!cfg.PUBLIC_URL) { log("✗ PUBLIC_URL жоқ — вебхук орнатылмады"); return false; }
  const hook = await step("Вебхук", "setWebhook", { url: cfg.PUBLIC_URL + "/bot/webhook", secret_token: webhookSecret(cfg), allowed_updates: ["message", "callback_query"], drop_pending_updates: true, max_connections: 20 });
  const info = await call("getWebhookInfo");
  const wi = info.result as { url?: string; pending_update_count?: number; last_error_message?: string } | undefined;
  log(`  Вебхук: ${wi?.url ?? "?"} · күтуде ${wi?.pending_update_count ?? 0}${wi?.last_error_message ? ` · соңғы қате: ${wi.last_error_message}` : ""}`);
  return hook.ok;
}

/** Баптау өзгерсе — осы санды көбейтеміз: сервер жаңарған соң бірінші /cron/tick-те (15 минутқа дейін) бір рет өзі орнатады */
export const SETUP_KEY = "bot-setup:2026-12-24-no-miniapp";
/** Бір рет орнату. Сәтсіз болса — кілт алынады, келесі тексерісте қайталанады */
export async function setupOnce(db: Db, cfg: Config, call: TgCall = tgApi(cfg), log: (s: string) => void = console.log): Promise<"done" | "already" | "failed"> {
  const mine = (await db.execute(sql`insert into app.notify_log (key) values (${SETUP_KEY}) on conflict do nothing returning key`)).rows.length > 0;
  if (!mine) return "already";
  // Вебхукке тимейміз: ол жұмыс істеп тұр, ал қайта орнату кезекте тұрған хабарларды (мысалы, «Иә, кіремін») жояды
  const ok = await runSetup(cfg, call, log, false).catch(() => false);
  if (!ok) await db.execute(sql`delete from app.notify_log where key = ${SETUP_KEY}`);
  return ok ? "done" : "failed";
}

// Тікелей іске қосылғанда (Cloud Run job)
if (process.argv[1]?.endsWith("setup.js")) {
  const { loadConfig } = await import("../core/config.js");
  const ok = await runSetup(loadConfig(process.env));
  process.exit(ok ? 0 : 1);
}
