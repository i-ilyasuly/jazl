-- Сурет тексеру кезегі (Патша, 2026-12-06): Gemini күмәнданған (0,5–0,8) не «адам қарасын» ережесі іске қосылған суреттер.
-- Сурет бұған дейін де қолданылады (мекемеге кедергі жоқ), ал біз қарап шығып «мақұлдаймыз» не «алып тастаймыз».
CREATE TABLE IF NOT EXISTS "app"."photo_reviews" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "venue_id" uuid REFERENCES "app"."venues"("id") ON DELETE CASCADE,
  "url" text NOT NULL,
  "codes" text[] NOT NULL DEFAULT '{}'::text[],
  "status" text NOT NULL DEFAULT 'pending',
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "decided_at" timestamp with time zone
);
CREATE INDEX IF NOT EXISTS "photo_reviews_status" ON "app"."photo_reviews" ("status", "created_at");
