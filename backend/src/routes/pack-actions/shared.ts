// Пакет әрекеттерінің ортақ көмекшілері (сыйлық, ұзарту, қайтару, бағалау).
import type { Context } from "hono";
import { sql } from "drizzle-orm";
import type { Env } from "../../app.js";
import type { Db } from "../../db/client.js";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export const pgCode = (e: unknown): string | undefined => ((e as { code?: string; cause?: { code?: string } } | null)?.code ?? (e as { cause?: { code?: string } } | null)?.cause?.code);
export const canExtendPack = (snap: unknown, rules: unknown): boolean => {
  const s = snap as { extend?: boolean } | null;
  if (s && typeof s.extend === "boolean") return s.extend;
  const r = rules as { extend?: boolean } | null;
  return r?.extend !== false;
};

export const EXTEND = [{ days: 7, price: 0 }, { days: 14, price: 1000 }, { days: 30, price: 2000 }] as const;
export class PackActionError extends Error {
  constructor(public code: string, public status: 400 | 404 | 409 = 409, public extra?: Record<string, unknown>) { super(code); }
}
export const almaty = (d: Date) => d.toLocaleString("ru-RU", { timeZone: "Asia/Almaty", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const fail = (c: Context<Env>, e: unknown) => {
  if (e instanceof PackActionError) return c.json({ ok: false, error: e.code, ...(e.extra ?? {}) }, e.status);
  throw e;
};

/** Клиент бұл пакетті осы уақытқа дейін неше күнге ұзартты (Басқару мен шағым бойынша ұзарту есептелмейді) */
export async function extendedDays(q: Db | Tx, packId: string): Promise<number> {
  const [x] = (await q.execute(sql`select coalesce(sum((meta->>'days')::int), 0)::int as d from app.pack_events where pack_id = ${packId} and type = 'extend' and meta->>'via' is null`)).rows as { d: number }[];
  return Number(x?.d ?? 0);
}
