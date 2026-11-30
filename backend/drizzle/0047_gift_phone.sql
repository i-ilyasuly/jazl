-- Нөмір бойынша сыйлау (Патша, 2026-11-30: Figma 20 G1-C «Сыйлау · Нөмір: табылды»). Жіберуші алушының телефонын көрсетсе —
-- сыйлықты тек сол нөмірмен тіркелген клиент қабылдай алады; Medeo-да бар болса, хабар өзіне барады.
ALTER TABLE "app"."gifts" ADD COLUMN IF NOT EXISTS "to_phone" text;
CREATE INDEX IF NOT EXISTS "gifts_to_phone" ON "app"."gifts" ("to_phone") WHERE "to_phone" IS NOT NULL AND "status" = 'sent';
