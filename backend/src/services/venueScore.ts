// Мекеме көрсеткіштері (Патша, 2026-11-18) — жоспарлы тапсырма (/cron/tick) есептейді, сұрау сайын емес:
//  • Сенімділік: соңғы 90 күнде шағымсыз өткен қызмет үлесі. Қызмет = кассадағы қолдану + орындалған тапсырыс;
//    сәтсіз = мекеме орындамаған тапсырыс (failed) + «Мекеме қабылдамады» шағымы + клиент пайдасына шешілген шағым.
//    Жағдай саны reliabilityMinN-нен (20) аз болса — белгі көрсетілмейді (аз деректен жасалған пайыз алдайды).
//  • Комиссия деңгейі: рейтинг пен пікір саны feeTiers шегіне жетсе — комиссия азаяды (4,7★ және 20 пікір → −2%, яғни 8%; Патша, 2026-12-06).
//    Басқару мекемеге қолмен комиссия қойса (fee_pct), сол басым. Комиссия қолдану сәтінде жазылады — өткен есеп өзгермейді.
import { sql } from "drizzle-orm";
import type { Config } from "../core/config.js";
import type { Db } from "../db/client.js";
import type { Notifier } from "../notify/index.js";
import { getSettings, refreshFees } from "../core/settings.js";

export function tierFee(base: number, rating: number | null, reviews: number, tiers: { rating: number; reviews: number; minus: number }[]): number | null {
  if (rating == null) return null;
  const hit = tiers.filter((t) => rating >= t.rating && reviews >= t.reviews).sort((a, b) => b.minus - a.minus)[0];
  return hit ? Math.max(0, base - hit.minus) : null;
}

type Queryable = Pick<Db, "execute">;

/** Пакетте белсенді қолдану не орындалған тапсырыс қалмаса — сол пакеттің бағасын алып тастап, мекеме рейтингін қайта есептеу */
export async function pruneUnusedPackRating(tx: Queryable, packId: string) {
  const [u] = (await tx.execute(sql`select (exists (select 1 from app.redemptions where pack_id = ${packId} and cancelled_at is null)
    or exists (select 1 from app.orders where pack_id = ${packId} and status = 'done')) as used`)).rows as { used: boolean }[];
  if (u?.used) return;
  const del = (await tx.execute(sql`delete from app.ratings where pack_id = ${packId} returning venue_id`)).rows as { venue_id: string }[];
  if (!del.length) return;
  for (const venueId of [...new Set(del.map((r) => r.venue_id))]) {
    const [agg] = (await tx.execute(sql`select round(avg(stars)::numeric, 1)::float as avg, count(*)::int as n from app.ratings where venue_id = ${venueId}`)).rows as { avg: number | null; n: number }[];
    await tx.execute(sql`update app.venues set rating = ${agg.n > 0 ? agg.avg : null}, reviews_count = ${agg.n} where id = ${venueId}`);
  }
}

export async function refreshVenueScores(db: Db, cfg: Config, notify?: Notifier) {
  const s = await getSettings(db);
  await db.execute(sql`
    with served as (
      select b.venue_id, count(*)::int as n from app.redemptions r join app.branches b on b.id = r.branch_id where r.cancelled_at is null and r.created_at > now() - interval '90 days' group by 1
      union all
      select b.venue_id, count(*)::int from app.orders o join app.branches b on b.id = o.branch_id where o.status = 'done' and o.created_at > now() - interval '90 days' group by 1),
    bad as (
      select b.venue_id, count(*)::int as n from app.orders o join app.branches b on b.id = o.branch_id where o.status = 'failed' and o.created_at > now() - interval '90 days' group by 1
      union all
      select c.venue_id, count(*)::int from app.complaints c join app.packs p on p.id = c.pack_id
        where p.status in ('active','used','expired')
          and (c.reason = 'refused' or c.status = 'refunded')
          and c.created_at > now() - interval '90 days'
          and not (c.status = 'rejected' and exists (select 1 from app.admins a where a.user_id = c.decided_by))
        group by 1),
    agg as (
      select v.id, coalesce((select sum(n) from served x where x.venue_id = v.id), 0)::int as ok, coalesce((select sum(n) from bad x where x.venue_id = v.id), 0)::int as bad from app.venues v)
    update app.venues v set reliability_n = a.ok + a.bad, reliability = case when a.ok + a.bad > 0 then floor(100.0 * a.ok / (a.ok + a.bad))::int end
    from agg a where a.id = v.id`);
  const rows = (await db.execute(sql`
    select v.id, v.rating, v.reviews_count, v.auto_fee_pct, v.fee_pct,
      (select count(distinct r.user_id)::int from app.ratings r where r.venue_id = v.id) as unique_raters,
      ((select count(*) from app.redemptions r join app.branches b on b.id = r.branch_id where b.venue_id = v.id and r.cancelled_at is null and r.created_at > now() - interval '30 days')
        + (select count(*) from app.orders o join app.branches b on b.id = o.branch_id where b.venue_id = v.id and o.status = 'done' and o.created_at > now() - interval '30 days'))::int as uses30,
      (select count(*) from app.complaints c join app.packs p on p.id = c.pack_id
        where c.venue_id = v.id and p.status in ('active','used','expired') and c.created_at > now() - interval '30 days'
          and not (c.status = 'rejected' and exists (select 1 from app.admins a where a.user_id = c.decided_by)))::int as complaints30
    from app.venues v where v.status in ('active','paused')`)).rows as {
      id: string; rating: number | null; reviews_count: number; auto_fee_pct: number | null; fee_pct: number | null;
      unique_raters: number; uses30: number; complaints30: number;
    }[];
  let changed = false;
  for (const v of rows) {
    const share = v.uses30 > 0 ? (v.complaints30 / v.uses30) * 100 : (v.complaints30 > 0 ? 100 : 0);
    const next = share < 2 ? tierFee(cfg.MEDEO_FEE_PCT, v.rating == null ? null : Number(v.rating), Number(v.unique_raters), s.feeTiers) : null;
    if (next === (v.auto_fee_pct ?? null)) continue;
    await db.execute(sql`update app.venues set auto_fee_pct = ${next} where id = ${v.id}`);
    changed = true;
    // Хабар тек Басқару қолмен комиссия қоймаған мекемеге (әйтпесе нақты комиссия өзгермейді)
    if (v.fee_pct == null) await notify?.feeTier(v.id, next ?? cfg.MEDEO_FEE_PCT, v.auto_fee_pct ?? cfg.MEDEO_FEE_PCT, Number(v.rating ?? 0));
  }
  if (changed) await refreshFees(db);
}
