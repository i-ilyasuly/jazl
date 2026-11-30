-- Клиенттің хабарламалар жәшігі (Патша, 2026-11-30: Figma 19-B «Хабарламалар · карточкалар», 06 «Хабарлар 2» белгісі).
-- Клиентке кеткен әр хабар (push не Telegram) екі тілде сақталады — нативті қосымша оларды тізім етіп көрсетеді, оқылмағанын санайды.
CREATE TABLE IF NOT EXISTS "app"."user_inbox" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "app"."users"("id"),
  "text_kk" text NOT NULL,
  "text_ru" text NOT NULL,
  "start" text,
  "url" text,
  "read_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "user_inbox_user_time" ON "app"."user_inbox" ("user_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "user_inbox_unread" ON "app"."user_inbox" ("user_id") WHERE "read_at" IS NULL;
