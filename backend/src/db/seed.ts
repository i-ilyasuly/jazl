// Үлгі каталогты (seed/demo.json: 17 мекеме, 40 жазылым) дерекқорға жазады. Қайта іске қосуға болады: slug бойынша жаңартады, екі еселемейді.
// Іске қосу: node dist/db/seed.js (бос дерекқорға) немесе npm run db:seed. Жұмыс істеп тұрған серверде db/demo.ts жаңартады.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { loadConfig } from "../core/config.js";
import { createDb, type Db } from "./client.js";
import { branches, offers, venues } from "./schema.js";

type Kind = "food" | "coffee" | "hair";
export interface SeedVenue { slug: string; name: string; kind: Kind; city: string; rating: number; reviewsCount: number; acceptsPreorder: boolean; branches: { address: string; lat: number; lng: number; hours: unknown; allowsCourier: boolean }[] }
export interface SeedOffer { slug: string; venueSlug: string; title: string; titleRu?: string; titleEn?: string; kind: Kind; unitName: string; units: number; price: number; regularUnitPrice: number; validDays: number; sizes: unknown; rules?: unknown; category?: string; details: unknown; photos: string[]; promoted: boolean; status: "active" }
export interface SeedFile { venues: SeedVenue[]; offers: SeedOffer[] }

export const DEMO_FILE = fileURLToPath(new URL("../../seed/demo.json", import.meta.url));
/** SEED_CATALOG — тесттердің тұрақты каталогы (vitest.config.ts) */
export const readSeed = (file = process.env.SEED_CATALOG || DEMO_FILE) => JSON.parse(readFileSync(file, "utf8")) as SeedFile;

/** Транзакция ішінде жазу (db/demo.ts те осыны қолданады) */
export async function writeSeed(tx: Pick<Db, "insert" | "select" | "update">, data: SeedFile) {
  const ids = new Map<string, string>();
  for (const v of data.venues) {
    const row = { slug: v.slug, name: v.name, kind: v.kind, city: v.city, rating: v.rating, reviewsCount: v.reviewsCount, acceptsPreorder: v.acceptsPreorder, demo: true, status: "active" as const };
    const [saved] = await tx.insert(venues).values(row).onConflictDoUpdate({ target: venues.slug, set: row }).returning({ id: venues.id });
    ids.set(v.slug, saved.id);
    const existing = await tx.select({ id: branches.id }).from(branches).where(eq(branches.venueId, saved.id)).limit(1);
    const b = v.branches[0];
    if (existing.length) await tx.update(branches).set({ ...b }).where(eq(branches.id, existing[0].id));
    else await tx.insert(branches).values({ venueId: saved.id, ...b });
  }
  const t0 = Date.now(); // файлдағы реті сақталсын: каталог created_at бойынша сұрыпталады
  for (const [i, o] of data.offers.entries()) {
    const venueId = ids.get(o.venueSlug); if (!venueId) throw new Error("seed: мекеме жоқ " + o.venueSlug);
    const { venueSlug: _v, ...rest } = o;
    const row = { ...rest, venueId };
    await tx.insert(offers).values({ ...row, createdAt: new Date(t0 + i) }).onConflictDoUpdate({ target: offers.slug, set: row });
  }
  return { venues: data.venues.length, offers: data.offers.length };
}

export const seedCatalog = (db: Db, file?: string) => db.transaction((tx) => writeSeed(tx, readSeed(file)));

if (import.meta.url === `file://${process.argv[1]}`) {
  const cfg = loadConfig();
  const { db, pool } = createDb(cfg);
  const r = await seedCatalog(db);
  await pool.end();
  console.log(`seed: ${r.venues} мекеме, ${r.offers} ұсыныс`);
}
