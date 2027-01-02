// Платформа баптаулары (app.settings) және мекеме комиссиялары — жадта қысқа уақыт сақталады (әр сұрауда дерекқорға бармау үшін).
// Medeo Басқару өзгерткенде кэш бірден жаңарады.
import { sql } from "drizzle-orm";
import type { Db } from "../db/client.js";

/** Figma «Бизнес-ережелер», «Техникалық жұмыстар». Мәндер — Figma «00 · Жазбалар» ұсынысы (Патша растайды). */
export const SETTING_DEFAULTS = {
  /** Техникалық жұмыстар: клиент пен мекеме API-і 503 «maintenance» қайтарады (Басқару жұмыс істей береді) */
  maintenance: false,
  maintenanceText: "Жаңарту жүріп жатыр. Біраз уақыттан соң қайта кіріңіз.",
  /** Жаңа ұсыныс жарияланғанда Medeo тексеруіне түседі */
  moderation: true,
  /** Мерзімі өткен пакеттің күту кезеңі, күн */
  graceDays: 3,
  /** Шағымға жауап мерзімі, сағат */
  complaintHours: 24,
  /** Ұсыныстың ең үлкен жеңілдігі, % (Патша, 2026-11-17): тым арзан пакетте мекеме клиенттің келмегенін қалайды */
  maxDiscount: 30,
  /** «Мекеме қабылдамады» шағымы 30 күнде осынша түрлі клиенттен түссе — мекеменің сатуы автоматты тоқтатылады */
  refusedPauseAt: 5,
  /** Күйген бірліктен берілген бонустың мерзімі, ай (Патша, 2026-11-17: 12 ай) */
  bonusMonths: 12,
  /** Тек сол мекемеде жұмсалатын бонустың мерзімі, ай (Патша, 2026-11-28, «Ә» нұсқасы: 3 ай). Бұрынғы пакеттерге — bonusMonths */
  bonusVenueMonths: 3,
  /** Мекемені қабылдау шарттары (Патша, 2026-11-28; inKind тәжірибесі — 32-құжат): 2ГИС бағасы, жұмыс істеп тұрған ай саны. Бос сағат — міндетті */
  admitMinRating: 4.3,
  admitMinMonths: 6,
  /** Бір мекемедегі жұмсалмаған бірліктердің жалпы құнының шегі: айлық табыстың осынша %-ы (True Food Kitchen-де 5% та ауыр болды) */
  venueLiabilityPct: 10,
  /** Айлық табыс белгісіз болса — шек, ₸ */
  venueLiabilityDefault: 1_000_000,
  /** Жоспарлы тапсырма (/cron/tick) соңғы рет қашан жұмыс істеді (ISO). Басқару «Пульсте» тоқтап қалса ескертеді — бонус, ескертулер, қорытынды осыған тәуелді */
  lastTick: "",
  /** Клиенттің бір пакетті ұзартуының жалпы шегі, күн (тегін 7 күн де кіреді; Басқару мен шағым бойынша ұзарту кірмейді).
   *  Патша, 2026-11-18: шексіз ұзарту мекемені ескі бағамен мәңгі қызмет етуге мәжбүрлейтін еді. */
  extendMaxDays: 60,
  /** Бос сағат жеңілдігімен бірге жалпы жеңілдіктің жоғарғы шегі, % (негізгі шек maxDiscount — бос сағатсыз пакеттерге) */
  offPeakMaxDiscount: 40,
  /** Комиссия деңгейлері (Патша, 2026-11-18): рейтинг пен пікір саны жетсе комиссия азаяды. Басқару мекемеге қолмен комиссия қойса — сол басым */
  // Патша, 2026-12-06: бір деңгей — 4,7★ (кемінде 20 пікір) → 8% (бұрын 4,7★ → 9%, 4,9★ → 8% еді)
  feeTiers: [{ rating: 4.7, reviews: 20, minus: 2 }] as { rating: number; reviews: number; minus: number }[],
  /** Сенімділік белгісі: соңғы 90 күнде кемінде осынша тапсырыс/шағым болса және үлес осыдан жоғары болса көрсетіледі */
  reliabilityMinN: 20,
  reliabilityBadgeAt: 90,
  /** Фискалдық чек (src/fiscal) қай сәттен бастап шығарылады (ISO). Бос болса — бірінші іске қосылғанда «қазір» болып жазылады:
   *  бұрынғы (сынақ) төлемдерге чек шықпайды */
  fiscalSince: "",
  /** Касса деңгейіндегі соңғы ақау (кіру, бұғат, ауысым) — Басқару «Пульсінде» көрінеді; чек сәтті шыққанда тазаланады */
  fiscalAlert: "",
  /** Қосымша мүмкіндіктер (Басқару → Баптаулар, PIN-мен). Алғашқы нұсқада өшірулі: код пен дерек орнында, қосылса — бұрынғыдай жұмыс істейді.
   *  gifts — сыйлау; bonus — Medeo бонусы; extendPaid — ақылы ұзарту (14/30 күн); extendFree — бір рет тегін 7 күн;
   *  installment — бөліп төлеу (мекеме ережесі rules.installment мен HALYK_INSTALLMENT өзгермейді, тек көрінуі мен қабылдануы жабылады). */
  features: { gifts: false, bonus: false, extendPaid: false, extendFree: false, installment: false },
};
export type Feature = keyof (typeof SETTING_DEFAULTS)["features"];
export const FEATURES = Object.keys(SETTING_DEFAULTS.features) as Feature[];
export type Settings = typeof SETTING_DEFAULTS;

/** Сақталған мән толық болмаса да (жаңа қосқыш қосылса, қате жазылса) — әр қосқыш нақты true/false; белгісізі өшірулі */
export const featuresOf = (v: unknown): Settings["features"] =>
  Object.fromEntries(FEATURES.map((k) => [k, (v as Record<string, unknown> | null)?.[k] === true])) as Settings["features"];
/** Мүмкіндік қосулы ма */
export const featureOn = async (db: Db, k: Feature) => (await getSettings(db)).features[k];
/** Өшірулі мүмкіндікке сұрау келсе — осы жауап (қосымша «Бұл мүмкіндік қазір өшірулі» деп көрсетеді) */
export const FEATURE_OFF = { ok: false, error: "feature_off" } as const;

const TTL = 10_000;
const stores = new WeakMap<Db, { s: Settings; at: number; fees: Map<string, number>; feesAt: number }>();
const st = (db: Db) => { let x = stores.get(db); if (!x) { x = { s: { ...SETTING_DEFAULTS }, at: 0, fees: new Map(), feesAt: 0 }; stores.set(db, x); } return x; };

export async function getSettings(db: Db, fresh = false): Promise<Settings> {
  const x = st(db);
  if (fresh || Date.now() - x.at > TTL) {
    const rows = (await db.execute(sql`select key, value from app.settings`)).rows as { key: keyof Settings; value: unknown }[];
    const s = { ...SETTING_DEFAULTS } as Record<string, unknown>;
    for (const r of rows) if (r.key in SETTING_DEFAULTS) s[r.key] = r.key === "features" ? featuresOf(r.value) : r.value;
    x.s = s as Settings; x.at = Date.now();
  }
  return x.s;
}
export async function setSetting<K extends keyof Settings>(db: Db, key: K, value: Settings[K]) {
  await db.execute(sql`insert into app.settings (key, value, updated_at) values (${key}, ${JSON.stringify(value)}::jsonb, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`);
  await getSettings(db, true);
}

/** Бір қосқышты ауыстыру: қалғандары сол күйі қалады (дерекқордың өзінде біріктіріледі — қатар екі өзгеріс бірін-бірі өшірмейді) */
export async function setFeature(db: Db, key: Feature, on: boolean) {
  await db.execute(sql`insert into app.settings (key, value, updated_at) values ('features', ${JSON.stringify({ [key]: on })}::jsonb, now())
    on conflict (key) do update set value = case when jsonb_typeof(app.settings.value) = 'object' then app.settings.value else '{}'::jsonb end || excluded.value, updated_at = now()`);
  await getSettings(db, true);
}

/** Мекеме комиссиясы (%): venues.fee_pct, жоқ болса — әдепкі. Синхронды оқылады (есеп сандары), фонда жаңарады. */
export function feeFor(db: Db, venueId: string, def: number) {
  const x = st(db);
  if (Date.now() - x.feesAt > 60_000) { x.feesAt = Date.now(); void refreshFees(db); }
  return x.fees.get(venueId) ?? def;
}
export async function refreshFees(db: Db) {
  const x = st(db);
  // Басқару қойған комиссия басым, әйтпесе рейтинг деңгейі (venueScore.ts), әйтпесе әдепкі
  const rows = (await db.execute(sql`select id, coalesce(fee_pct, auto_fee_pct) as fee_pct from app.venues where fee_pct is not null or auto_fee_pct is not null`)).rows as { id: string; fee_pct: number }[];
  x.fees = new Map(rows.map((r) => [r.id, Number(r.fee_pct)])); x.feesAt = Date.now();
}
