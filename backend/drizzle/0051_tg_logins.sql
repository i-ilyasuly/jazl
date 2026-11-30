-- Нативті қосымшаның Telegram арқылы кіруі — бот арқылы (2026-11-30): Login Widget-тің «auth.telegram.org → Telegram-да растау»
-- жолы құрылғыда тұрып қалатын. Енді: қосымша кілт алады → t.me/<бот>?start=login_<кілт> → ботта «Растау» → қосымша кілтпен сессия алады.
-- Кілттің өзі сақталмайды (тек sha256), 5 минут жарамды, бір рет қолданылады.
CREATE TABLE IF NOT EXISTS "app"."tg_logins" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "token_hash" text NOT NULL UNIQUE,
  "tg_user" jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "expires_at" timestamptz NOT NULL,
  "confirmed_at" timestamptz,
  "consumed_at" timestamptz
);
CREATE INDEX IF NOT EXISTS "tg_logins_created" ON "app"."tg_logins" ("created_at");
