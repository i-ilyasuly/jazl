-- Ұсыныс біржола жабылған (status = 'ended') сәт: сол күні бірлігі қалған пакет иелеріне бір рет хабар барады (notify.tick).
-- Бұрын жабылғандары бос қалады — оларға хабар жіберілмейді.
ALTER TABLE "app"."offers" ADD COLUMN IF NOT EXISTS "ended_at" timestamptz;
