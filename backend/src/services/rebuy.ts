// Қайта алу және күю ережесі: пакеттің мерзімі өткен соң CARRY_DAYS күн ішінде сол ұсынысты қайта алса, қалған бірліктер жаңа пакетке көшеді.
// Бұл барлық мекемеге міндетті (offers.rules.carry мәні есепке алынбайды). Осы файл бір сұраққа жауап береді: дәл қазір қайта алу ашық па.
// Жабық болса — қосымша мен хабарлар «қайта алсаңыз, көшеді» деп уәде бермейді, ал күйген бірлікке cannot_rebuy белгісі қойылады.
import { sql } from "drizzle-orm";
import { boughtByUser, limitsOf, soldThisMonth, venueCapOf, venueOutstanding } from "./limits.js";
import type { Settings } from "../core/settings.js";

type Exec = { execute: (q: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }> };
export const CARRY_DAYS = 3;

/** Берілген пакеттердің ішінен дәл қазір қайта алуға болмайтындары: ұсыныс не мекеме жабық/тоқтаулы, сатылым соңы өткен,
 *  айлық лимит не бір адамға шек толған, мекеменің міндеттеме шегі толған (сатып алудағы тексерістермен бірдей — limits.ts). */
export async function rebuyClosed(db: Exec, s: Settings, packs: { id: string; offerId: string; userId: string }[]): Promise<Set<string>> {
  const out = new Set<string>();
  const offerIds = [...new Set(packs.map((p) => p.offerId))];
  if (!offerIds.length) return out;
  const offers = (await db.execute(sql`select o.id, o.status, o.price, o.sizes, o.rules, v.id as venue_id, v.status as v_status, v.monthly_revenue, v.liability_cap
    from app.offers o join app.venues v on v.id = o.venue_id where o.id in (${sql.join(offerIds.map((x) => sql`${x}`), sql`, `)})`)).rows as
    { id: string; status: string; price: number; sizes: { price: number }[] | null; rules: { saleUntil?: string | null } | null; venue_id: string; v_status: string; monthly_revenue: number | null; liability_cap: number | null }[];
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
  const sold = await soldThisMonth(db, offers.filter((o) => limitsOf(o.rules).monthlyLimit).map((o) => o.id));
  const outstanding = new Map<string, number>();
  for (const o of offers) {
    const mine = packs.filter((p) => p.offerId === o.id);
    const lim = limitsOf(o.rules);
    let closed = o.status !== "active" || o.v_status !== "active" || Boolean(o.rules?.saleUntil && o.rules.saleUntil < today)
      || Boolean(lim.monthlyLimit && (sold.get(o.id) ?? 0) >= lim.monthlyLimit);
    if (!closed) {
      if (!outstanding.has(o.venue_id)) outstanding.set(o.venue_id, await venueOutstanding(db, o.venue_id));
      const cheapest = Math.min(Number(o.price), ...(o.sizes ?? []).map((x) => Number(x.price)));
      closed = outstanding.get(o.venue_id)! + cheapest > venueCapOf({ monthlyRevenue: o.monthly_revenue, liabilityCap: o.liability_cap }, s);
    }
    if (closed) { for (const p of mine) out.add(p.id); continue; }
    if (lim.perUserLimit) for (const userId of new Set(mine.map((p) => p.userId))) {
      if ((await boughtByUser(db, o.id, userId)) >= lim.perUserLimit) for (const p of mine) if (p.userId === userId) out.add(p.id);
    }
  }
  return out;
}
