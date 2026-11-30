-- Нөмір бойынша алушыны іздеу журналы (шолу, 2026-11-30): /v1/gifts/lookup аты мен тегінің әрпін ашады,
-- сондықтан бір пайдаланушыға тәулігіне 30 іздеу. Санақ базада — Cloud Run даналары ұйықтаса да сақталады. 1 тәуліктен ескі жазбалар өшіріледі.
CREATE TABLE IF NOT EXISTS "app"."gift_lookups" (
  "id" bigserial PRIMARY KEY,
  "user_id" uuid NOT NULL REFERENCES "app"."users"("id") ON DELETE CASCADE,
  "at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "gift_lookups_user_at" ON "app"."gift_lookups" ("user_id", "at");
