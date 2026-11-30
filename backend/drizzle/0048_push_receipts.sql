-- Expo push түбіртектері (2026-11-30): жіберілген хабардың билеті (ticket id) сақталады, 15 минуттан кейін түбіртегі тексеріледі —
-- «DeviceNotRegistered» (қосымша өшірілген) болса токен өшеді. Түбіртек тексерілген соң жол өшіріледі (24 сағаттан ескісі де).
CREATE TABLE IF NOT EXISTS "app"."push_receipts" (
  "ticket_id" text PRIMARY KEY,
  "token" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "push_receipts_time" ON "app"."push_receipts" ("created_at");
