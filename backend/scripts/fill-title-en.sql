-- ЕСКЕРТУ (2026-12-24): бұл файл енді керек емес — 0058_pack_texts_en.sql миграциясы «🚀 Орнату» кезінде осыны өзі орындайды.
-- Бар ұсыныстардың ағылшынша атауы (42-құжат, 7.4). ҚОЛМЕН іске қосылады, автоматты миграция ЕМЕС.
-- Тек бос (title_en IS NULL) өрістерді толтырады: мекеме панельде өзі жазған ағылшынша атауды өзгертпейді.
-- Атау тек өнімнің аты (бірлік саны мен сөзі қосымшада өзі қосылады: «Chicken doner · 4 doners»).
-- Іске қосу алдында 0057_english.sql миграциясы өтуі керек (title_en бағаны).
-- Тексеру: BEGIN; осы файл; SELECT slug, title, title_ru, title_en FROM app.offers ORDER BY slug; содан COMMIT не ROLLBACK.
UPDATE app.offers AS o
SET title_en = v.en
FROM (VALUES
  ('doner', 'Chicken doner'),
  ('haircut', 'Haircut'),
  ('latte', 'Latte'),
  ('doner-drink', 'Doner + drink'),
  ('lamb-doner', 'Lamb doner'),
  ('cappuccino', 'Cappuccino'),
  ('americano', 'Americano'),
  ('burger-combo', 'Burger combo'),
  ('pizza', 'Cheese pizza'),
  ('mens-cut', 'Men''s haircut'),
  ('burger', 'Burger combo')
) AS v(slug, en)
WHERE o.slug = v.slug AND o.title_en IS NULL;
