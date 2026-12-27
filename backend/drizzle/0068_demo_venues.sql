-- Үлгі мекемелер белгісі (Патша, 2026-12-27): 40 жаңа үлгі карточка. Мәтіні мен бағасын db/demo.ts жазады («🚀 Орнату» миграциядан кейін), мұнда тек белгі.
ALTER TABLE app.venues ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false;
--> statement-breakpoint
-- Бұрынғы 10 үлгі мекеме (seed). Мекемелер өтінімінен қосылғандарына тиіспейміз.
UPDATE app.venues SET demo = true WHERE slug IN ('damdi','brew','qala-barber','coffee-lab','bahandi','kebab','tan','qala-coffee','dodo','style');
