ALTER TABLE "app"."qr_sessions"
  ADD COLUMN IF NOT EXISTS "prev_code" text,
  ADD COLUMN IF NOT EXISTS "prev_code_exp" timestamptz;
