-- Бір уақытқа неше клиент жазыла алады (Патша, 2026-12-25): филиал өзі қояды. Бос болса — шаштаразда 1 адам, тағам мен кофеде шектеусіз (src/orders.ts).
ALTER TABLE "app"."branches" ADD COLUMN IF NOT EXISTS "slot_capacity" smallint;
