-- Duet 2 · 18 «Сыйлық дайын» (Патша, 2026-12-18): жіберуші сыйлықтың жолын көреді — Жіберілді → Ашылды → Қабылданды.
-- opened_at — алушы сілтемені алғаш ашқан сәт (жіберушінің өзі ашқаны есепке алынбайды).
-- thanked_at / thanked_by — алушы «Рақмет айту» батырмасын басты (бір рет; жіберушіге хабар барады).
ALTER TABLE "app"."gifts" ADD COLUMN IF NOT EXISTS "opened_at" timestamp with time zone;
ALTER TABLE "app"."gifts" ADD COLUMN IF NOT EXISTS "thanked_at" timestamp with time zone;
ALTER TABLE "app"."gifts" ADD COLUMN IF NOT EXISTS "thanked_by" uuid REFERENCES "app"."users"("id");
