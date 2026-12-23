-- Ағылшын тілі (42-құжат, 2026-12-23). Тек қосады: бәрі бос бола алады, ескі жазбалар мен ескі қосымша бұрынғыдай жұмыс істейді.
-- users.lang мәні енді 'kk' | 'ru' | 'en' болуы мүмкін (бағанның өзі text, шектеу жоқ — өзгеріс керек емес).
-- offers.title_en — ұсыныс атауының ағылшыншасы (мекеме панелінде «Ағылшынша атауы (міндетті емес)»). Жоқ болса: title_ru, ол да жоқ болса title.
-- venues.about_en — мекеме сипаттамасының ағылшыншасы (міндетті емес).
-- user_inbox.text_en — клиенттің хабарламалар жәшігіндегі ағылшынша мәтін. Ескі жазбада бос: орысшасы, ол да жоқ болса қазақшасы көрсетіледі.
ALTER TABLE "app"."offers" ADD COLUMN IF NOT EXISTS "title_en" text;
ALTER TABLE "app"."venues" ADD COLUMN IF NOT EXISTS "about_en" text;
ALTER TABLE "app"."user_inbox" ADD COLUMN IF NOT EXISTS "text_en" text;
