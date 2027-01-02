// Қосымша мүмкіндіктер (сыйлау, Medeo бонусы, мерзім ұзарту) әдепкіде өшірулі. Олардың бұрынғы тесттері осы қосқышпен, өзгеріссіз жүреді.
import type { Db } from "../src/db/client.js";
import { FEATURES, setFeature } from "../src/core/settings.js";

export async function featuresOn(db: Db) { for (const k of FEATURES) await setFeature(db, k, true); }
