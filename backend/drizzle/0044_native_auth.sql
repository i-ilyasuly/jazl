-- Нативті қосымша (iOS/Android, Expo) үшін кіру жолдары (Патша, 2026-11-29): телефон (SMS-код), Apple, Google, Telegram Login.
-- Мини апптың «tma <initData>» кіруі өзгермейді. Нативті пайдаланушының Telegram ID-сі болмауы мүмкін — telegram_id енді бос бола алады
-- (бірегей индекс сақталады: PostgreSQL-да бірнеше NULL бір-біріне қайшы емес).
ALTER TABLE "app"."users" ALTER COLUMN "telegram_id" DROP NOT NULL;--> statement-breakpoint
-- Кіру жолдары: бір пайдаланушыға бірнеше (телефон + Apple + Telegram…). subject — провайдердегі тұрақты ID (телефон: +77XXXXXXXXX).
CREATE TABLE IF NOT EXISTS "app"."user_identities" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "app"."users"("id") ON DELETE CASCADE,
  "provider" text NOT NULL CHECK ("provider" IN ('phone', 'apple', 'google', 'telegram')),
  "subject" text NOT NULL,
  "email" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "last_used_at" timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_identities_subject" ON "app"."user_identities" ("provider", "subject");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_identities_user" ON "app"."user_identities" ("user_id");--> statement-breakpoint
-- Сессиялар: қысқа access токені (қолтаңбалы) + ұзақ refresh токені (тек хэші сақталады, әр жаңартуда ауысады).
-- prev_hash — ескі refresh қайта келсе (ұрланған), сессия бірден жабылады.
CREATE TABLE IF NOT EXISTS "app"."auth_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "app"."users"("id") ON DELETE CASCADE,
  "provider" text NOT NULL,
  "refresh_hash" text NOT NULL,
  "prev_hash" text,
  "platform" text,
  "device" text,
  "app_version" text,
  "ip" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "last_used_at" timestamptz NOT NULL DEFAULT now(),
  "expires_at" timestamptz NOT NULL,
  "revoked_at" timestamptz,
  "revoke_reason" text
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auth_sessions_user" ON "app"."auth_sessions" ("user_id");--> statement-breakpoint
-- SMS-кодтар: кодтың өзі сақталмайды (тек HMAC), 5 минут, 5 әрекет.
CREATE TABLE IF NOT EXISTS "app"."otp_codes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "phone" text NOT NULL,
  "code_hash" text NOT NULL,
  "attempts" integer NOT NULL DEFAULT 0,
  "ip" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "expires_at" timestamptz NOT NULL,
  "consumed_at" timestamptz
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "otp_codes_phone" ON "app"."otp_codes" ("phone", "created_at");--> statement-breakpoint
-- Push-хабарлама токендері (Expo / APNs / FCM). Жіберу логикасы — келесі кезеңде.
CREATE TABLE IF NOT EXISTS "app"."push_tokens" (
  "token" text PRIMARY KEY,
  "user_id" uuid NOT NULL REFERENCES "app"."users"("id") ON DELETE CASCADE,
  "platform" text NOT NULL CHECK ("platform" IN ('ios', 'android')),
  "kind" text NOT NULL DEFAULT 'expo' CHECK ("kind" IN ('expo', 'apns', 'fcm')),
  "session_id" uuid REFERENCES "app"."auth_sessions"("id") ON DELETE SET NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "last_seen_at" timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "push_tokens_user" ON "app"."push_tokens" ("user_id");
