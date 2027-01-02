import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { Config } from "../core/config.js";
import * as schema from "./schema.js";

const pools = new WeakMap<Db, pg.Pool>();

export function createDb(cfg: Pick<Config, "DATABASE_URL" | "DB_SSL">) {
  // Cloud Run → Cloud SQL: Unix сокет (DATABASE_URL ішінде host=/cloudsql/...) немесе SSL арқылы.
  const pool = new pg.Pool({ connectionString: cfg.DATABASE_URL, max: 5, ssl: cfg.DB_SSL === "verify-full" ? { rejectUnauthorized: true } : cfg.DB_SSL === "require" ? { rejectUnauthorized: false } : undefined });
  const db = drizzle(pool, { schema });
  pools.set(db, pool);
  return { db, pool };
}
export type Db = ReturnType<typeof createDb>["db"];

/** Сессиялық pg_try_advisory_lock: бір pool клиентін ұстап, соңында дәл сол клиентте босатады (unlock сәтсіз болса клиентті жояды). */
export async function withAdvisoryLock<T>(db: Db, name: string, fn: () => Promise<T>): Promise<{ acquired: true; value: T } | { acquired: false }> {
  const pool = pools.get(db);
  if (!pool) return { acquired: true, value: await fn() };
  const client = await pool.connect();
  let locked = false;
  let broken = false;
  try {
    const res = await client.query<{ ok: boolean }>("select pg_try_advisory_lock(hashtext($1)) as ok", [name]);
    locked = Boolean(res.rows[0]?.ok);
    if (!locked) return { acquired: false };
    return { acquired: true, value: await fn() };
  } finally {
    if (locked) {
      await client.query("select pg_advisory_unlock(hashtext($1))", [name]).catch(() => { broken = true; });
    }
    client.release(broken);
  }
}
