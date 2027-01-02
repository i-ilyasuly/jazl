// Нативті қосымшаға push-хабарлама (Expo Push Service: docs.expo.dev/push-notifications/sending-notifications).
// Ереже (Патша, 2026-11-29): клиенттің нативті қосымшасы бар болса (push токені тіркелген) — хабар push арқылы барады,
// әйтпесе бұрынғыдай Telegram бот арқылы. Бір хабар екі арнамен қайталанбайды.
// Expo «DeviceNotRegistered» қайтарса (қосымша өшірілген) — токен өшіріледі.
import { sql } from "drizzle-orm";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import { inboxVisible } from "./inbox.js";
import { getSettings } from "../core/settings.js";

export type PushMsg = { title?: string; body: string; data?: Record<string, string> };
export interface Push {
  /** Пайдаланушыда тіркелген push токені бар ма */
  has(userId: string): Promise<boolean>;
  /** Барлық құрылғысына жіберу. Қайтарады: жіберілген құрылғы саны */
  send(userId: string, m: PushMsg): Promise<number>;
  /** Түбіртектерді тексеру (notify.tick): өлі токендерді өшіреді. Қайтарады: өшірілген токен саны */
  checkReceipts?(now?: Date): Promise<number>;
}
export type ExpoPost = (body: unknown) => Promise<{ data?: { status: "ok" | "error"; id?: string; message?: string; details?: { error?: string } }[] }>;
/** getReceipts: { ids } → { data: { <ticket id>: { status, details: { error } } } } */
export type ExpoReceipts = (ids: string[]) => Promise<{ data?: Record<string, { status: "ok" | "error"; message?: string; details?: { error?: string } }> }>;

const EXPO_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";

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

export function expoReceipts(cfg: Config): ExpoReceipts {
  return async (ids) => {
    const r = await fetch(EXPO_RECEIPTS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(cfg.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${cfg.EXPO_ACCESS_TOKEN}` } : {}) },
      body: JSON.stringify({ ids }), signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`expo receipts ${r.status}`);
    return (await r.json()) as Awaited<ReturnType<ExpoReceipts>>;
  };
}

export function makePush(db: Db, post: ExpoPost, receipts?: ExpoReceipts): Push {
  const tokens = async (userId: string) => (await db.execute(sql`select token from app.push_tokens where user_id = ${userId} and kind = 'expo' order by last_seen_at desc limit 10`)).rows as { token: string }[];
  return {
    async has(userId) { return (await db.execute(sql`select 1 from app.push_tokens where user_id = ${userId} and kind = 'expo' limit 1`)).rows.length > 0; },
    async send(userId, m) {
      const list = await tokens(userId);
      if (!list.length) return 0;
      // iOS белгішесіндегі сан (badge) — оқылмаған хабарламалар (0046 user_inbox): Figma 06 «Хабарлар 2»
      const [{ n }] = (await db.execute(sql`select count(*)::int as n from app.user_inbox where user_id = ${userId} and audience = 'client' and read_at is null and hidden_at is null ${inboxVisible((await getSettings(db)).features)}`)).rows as { n: number }[];
      const msgs = list.map((t) => ({ to: t.token, title: m.title ?? "Medeo", body: m.body, sound: "default", badge: n, ...(m.data ? { data: m.data } : {}) }));
      const res = await post(msgs);
      let ok = 0;
      for (const [i, t] of (res.data ?? []).entries()) {
        if (t.status === "ok") { ok++; if (t.id && receipts) await db.execute(sql`insert into app.push_receipts (ticket_id, token) values (${t.id}, ${list[i]?.token ?? ""}) on conflict do nothing`); }
        else if (t.details?.error === "DeviceNotRegistered") await db.execute(sql`delete from app.push_tokens where token = ${list[i]?.token ?? ""}`);
        else console.warn(`push: ${t.details?.error ?? t.message ?? "error"}`);
      }
      return ok;
    },
    async checkReceipts(now = new Date()) {
      if (!receipts) return 0;
      // Expo: түбіртек ~15 минуттан кейін дайын, 24 сағат сақталады. Бір сұрауда 1000 ID-ге дейін.
      await db.execute(sql`delete from app.push_receipts where created_at < ${new Date(now.getTime() - 86400_000)}`);
      const due = (await db.execute(sql`select ticket_id, token from app.push_receipts where created_at < ${new Date(now.getTime() - 15 * 60_000)} order by created_at limit 1000`)).rows as { ticket_id: string; token: string }[];
      if (!due.length) return 0;
      const res = await receipts(due.map((x) => x.ticket_id));
      let dead = 0;
      for (const x of due) {
        const rc = res.data?.[x.ticket_id];
        if (!rc) continue; // әлі дайын емес — келесі жолы
        if (rc.status === "error" && rc.details?.error === "DeviceNotRegistered") { await db.execute(sql`delete from app.push_tokens where token = ${x.token}`); dead++; }
        else if (rc.status === "error") console.warn(`push receipt: ${rc.details?.error ?? rc.message ?? "error"}`);
        await db.execute(sql`delete from app.push_receipts where ticket_id = ${x.ticket_id}`);
      }
      return dead;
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
