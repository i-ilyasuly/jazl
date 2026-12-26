-- D-кезең (47-құжат №24, №25): құрылғы/сессия деңгейіндегі bio_hash және (user_id, provider) бірегей индексі
alter table app.auth_sessions add column if not exists bio_hash text;
--> statement-breakpoint
delete from app.user_identities a
using app.user_identities b
where a.user_id = b.user_id
  and a.provider = b.provider
  and (a.last_used_at < b.last_used_at
    or (a.last_used_at = b.last_used_at and a.created_at < b.created_at)
    or (a.last_used_at = b.last_used_at and a.created_at = b.created_at and a.id::text < b.id::text));
--> statement-breakpoint
create unique index if not exists user_identities_user_provider on app.user_identities using btree (user_id, provider);
