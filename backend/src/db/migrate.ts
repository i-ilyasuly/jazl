// Миграцияларды іске қосу: npm run db:migrate (Cloud Run-ға шығармас бұрын, бөлек job ретінде).
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../core/config.js";
import { createDb } from "./client.js";
import { refreshDemo } from "./demo.js";

export async function runMigrations(url: string, ssl: "require" | "verify-full" | "disable") {
  const { db, pool } = createDb({ DATABASE_URL: url, DB_SSL: ssl });
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)), migrationsSchema: "app_migrations" });
  await pool.end();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cfg = loadConfig();
  await runMigrations(cfg.DATABASE_URL, cfg.DB_SSL);
  console.log("migrations: ok");
  // Үлгі карточкалар (db/demo.ts): файл өзгерсе ғана жаңарады. Қатесі орнатуды тоқтатпайды — миграция қазірдің өзінде өтті
  const { db, pool } = createDb(cfg);
  try { const r = await refreshDemo(db); if (r) console.log(`demo: ${r.venues} мекеме, ${r.offers} жазылым жаңарды`); }
  catch (e) { console.error("demo:", (e as Error).message); }
  await pool.end();
}
