// Нативті қосымшаға push-хабарлама (Expo Push Service: docs.expo.dev/push-notifications/sending-notifications).
// Ереже (Патша, 2026-11-29): клиенттің нативті қосымшасы бар болса (push токені тіркелген) — хабар push арқылы барады,
// әйтпесе бұрынғыдай Telegram бот арқылы. Бір хабар екі арнамен қайталанбайды.
// Expo «DeviceNotRegistered» қайтарса (қосымша өшірілген) — токен өшіріледі.
import { sql } from "drizzle-orm";
import type { Config } from "./config.js";
import type { Db } from "./db/client.js";

export type PushMsg = { title?: string; body: string; data?: Record<string, string> };
export interface Push {
  /** Пайдаланушыда тіркелген push токені бар ма */
  has(userId: string): Promise<boolean>;
  /** Барлық құрылғысына жіберу. Қайтарады: жіберілген құрылғы саны */
  send(userId: string, m: PushMsg): Promise<number>;
}
export type ExpoPost = (body: unknown) => Promise<{ data?: { status: "ok" | "error"; message?: string; details?: { error?: string } }[] }>;

const EXPO_URL = "https://exp.host/--/api/v2/push/send";

export function expoPost(cfg: Config): ExpoPost {
  return async (body) => {
    const r = await fetch(EXPO_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(cfg.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${cfg.EXPO_ACCESS_TOKEN}` } : {}) },
      body: JSON.stringify(body), signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error(`expo push ${r.status}`);
    return (await r.json()) as Awaited<ReturnType<ExpoPost>>;
  };
}

export function makePush(db: Db, post: ExpoPost): Push {
  const tokens = async (userId: string) => (await db.execute(sql`select token from app.push_tokens where user_id = ${userId} and kind = 'expo' order by last_seen_at desc limit 10`)).rows as { token: string }[];
  return {
    async has(userId) { return (await db.execute(sql`select 1 from app.push_tokens where user_id = ${userId} and kind = 'expo' limit 1`)).rows.length > 0; },
    async send(userId, m) {
      const list = await tokens(userId);
      if (!list.length) return 0;
      const msgs = list.map((t) => ({ to: t.token, title: m.title ?? "Medeo", body: m.body, sound: "default", ...(m.data ? { data: m.data } : {}) }));
      const res = await post(msgs);
      let ok = 0;
      for (const [i, t] of (res.data ?? []).entries()) {
        if (t.status === "ok") ok++;
        else if (t.details?.error === "DeviceNotRegistered") await db.execute(sql`delete from app.push_tokens where token = ${list[i]?.token ?? ""}`);
        else console.warn(`push: ${t.details?.error ?? t.message ?? "error"}`);
      }
      return ok;
    },
  };
}

/** Жинақтаушы (тесттерге): жіберілгенді жадта сақтайды */
export function memoryPush(db: Db) {
  const sent: { userId: string; m: PushMsg }[] = [];
  const base = makePush(db, async (msgs) => ({ data: (msgs as unknown[]).map(() => ({ status: "ok" as const })) }));
  const push: Push = { has: base.has, async send(userId, m) { sent.push({ userId, m }); return base.send(userId, m); } };
  return { push, sent };
}
