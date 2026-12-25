ALTER TABLE "app"."user_inbox" ADD COLUMN IF NOT EXISTS "audience" text NOT NULL DEFAULT 'client';
ALTER TABLE "app"."user_inbox" ADD COLUMN IF NOT EXISTS "venue_id" uuid REFERENCES "app"."venues"("id") ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS "user_inbox_user_audience_time" ON "app"."user_inbox" ("user_id", "audience", "created_at" DESC);
UPDATE "app"."user_inbox" SET "audience" = 'venue' WHERE "start" ~ '^(v_|vo_|vc_|staff_)';
-- Ескі мерзім еске салу кілттерін (exp5:<uuid> т.б.) valid_until күнімен (Алматы) backfill жасау (#28)
INSERT INTO "app"."notify_log" ("key", "created_at")
SELECT l.key || ':' || to_char(p.valid_until AT TIME ZONE 'Asia/Almaty', 'YYYY-MM-DD'), l.created_at
FROM "app"."notify_log" l
JOIN "app"."packs" p ON l.key ~ '^(exp5|exp|exp1|expd):[0-9a-f-]{36}$' AND split_part(l.key, ':', 2)::uuid = p.id
ON CONFLICT ("key") DO NOTHING;
