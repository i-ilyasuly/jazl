// Хабарламалар жәшігінде (user_inbox) не көрінеді: өшірулі мүмкіндіктің (settings.features) бұрынғы хабарлары жасырылады — тізімде де, оқылмағандар санында да.
// Жазбалар өшірілмейді: қосқыш қосылса, қайта көрінеді.
import { sql, type SQL } from "drizzle-orm";
import type { Settings } from "../core/settings.js";

export function inboxVisible(f: Settings["features"]): SQL {
  const hide: SQL[] = [];
  if (!f.gifts) hide.push(sql`coalesce(start, '') like 'gift\\_%'`, sql`start = 'p_gifts'`, sql`text_kk like '%сыйлығыңызға рақмет айтты%'`, sql`text_kk like '%сыйлығы%қабылданбады%'`);
  if (!f.bonus) hide.push(sql`start = 'p_bonus'`, sql`text_kk like '%Medeo бонус%'`);
  if (!f.extendFree) hide.push(sql`text_kk like '%7 күнге%ұзартуға болады%'`);
  return hide.length ? sql`and not coalesce(${sql.join(hide, sql` or `)}, false)` : sql``;
}
