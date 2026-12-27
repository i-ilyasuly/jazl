// Үлгі каталог жұмыс істеп тұрған серверде (Патша, 2026-12-27): шын мекеме қосылғанша қосымшада seed/demo.json-дағы 40 жазылым көрінеді.
// • refreshDemo — «🚀 Орнату» миграциядан кейін шақырады (db/migrate.ts). Файл өзгерсе ғана бір рет жазады: арасында панельден
//   жасалған түзету келесі орнатуда өшіп қалмайды. Дерекқорда белсенді үлгі мекеме болмаса, ештеңе қоспайды.
// • Бұрынғы 10 үлгі мекеме өшірілмейді, атауы ауысады: сынақ пакеттері, қызметкерлері мен панельге кіруі сақталады.
//   Ескі жазылымдары тоқтатылады (paused): сатылмайды, бірақ бұрын алынған пакеттер жұмсала береді, иелеріне хабар бармайды.
// • hideDemo — нақты төлем режимінде (PAYMENTS_MODE=live) сервер іске қосылғанда шақырылады: ойдан алынған мекемеге ешкім ақша төлемейді.
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Db } from "./client.js";
import { DEMO_FILE, readSeed, writeSeed } from "./seed.js";

/** Ескі үлгі → жаңа үлгі мекеме */
export const RENAME: Record<string, string> = {
  "coffee-lab": "tolqyn-coffee", tan: "kese-coffee", "qala-coffee": "qonyr-coffee", brew: "ushqyn-coffee", damdi: "koshe-doner",
  bahandi: "bir-burger", dodo: "domalaq-pizza", kebab: "shoq-grill", "qala-barber": "qaishy-barber", style: "burym-studio",
};
/** Ескі үлгі жазылымдар (бұрынғы seed). Панельде қолмен жасалғандары бұл тізімде жоқ — оларға тиіспейміз */
export const OLD_OFFERS = ["doner", "haircut", "latte", "doner-drink", "lamb-doner", "cappuccino", "americano", "burger-combo", "burger", "pizza", "mens-cut"];

export async function refreshDemo(db: Db, file = DEMO_FILE): Promise<{ venues: number; offers: number } | null> {
  const data = readSeed(file);
  const v = createHash("sha256").update(JSON.stringify(data)).digest("hex").slice(0, 16);
  return db.transaction(async (tx) => {
    const [on] = (await tx.execute(sql`select 1 from app.venues where demo and status = 'active' limit 1`)).rows;
    if (!on) return null;
    const [cur] = (await tx.execute(sql`select value from app.settings where key = 'demoCatalog' for update`)).rows as { value: { v?: string } }[];
    if (cur?.value?.v === v) return null;
    for (const [from, to] of Object.entries(RENAME)) await tx.execute(sql`update app.venues set slug = ${to} where demo and slug = ${from} and not exists (select 1 from app.venues x where x.slug = ${to})`);
    await tx.execute(sql`update app.offers o set status = 'paused' from app.venues v where v.id = o.venue_id and v.demo and o.status in ('active', 'ended') and o.slug in (${sql.join(OLD_OFFERS.map((x) => sql`${x}`), sql`, `)})`);
    const r = await writeSeed(tx, data);
    await tx.execute(sql`insert into app.settings (key, value) values ('demoCatalog', ${JSON.stringify({ v })}::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()`);
    return r;
  });
}

/** Нақты төлем қосылды: үлгі мекемелер каталогтан, іздеуден, картадан жоғалады әрі сатылмайды (барлық жол venues.status = 'active' талап етеді) */
export async function hideDemo(db: Db): Promise<number> {
  return (await db.execute(sql`update app.venues set status = 'paused', status_note = 'Үлгі мекеме: нақты төлем қосылғанда жасырылды' where demo and status = 'active'`)).rowCount ?? 0;
}
