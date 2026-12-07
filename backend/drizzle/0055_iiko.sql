-- iiko (Патша, 2026-12-07): Medeo-дағы тапсырыс пен QR-мен жұмсау мекеменің iiko кассасына өзі түседі («самовывоз» тапсырысы,
-- төлемі — «Medeo» сыртқы төлем түрі, клиент алдын ала төлеген). Мекеме келісіп, iikoWeb-те API-кілт бергенде ғана қосылады.
CREATE TABLE IF NOT EXISTS "app"."venue_iiko" (
  "venue_id" uuid PRIMARY KEY REFERENCES "app"."venues"("id") ON DELETE CASCADE,
  -- iikoWeb → «Интеграции → API Keys» кілті, шифрланған (AES-256-GCM, APP_SECRET-тен туындаған кілт)
  "api_key_enc" text NOT NULL,
  "organization_id" uuid,
  -- «Medeo» сыртқы төлем түрі (iikoOffice: безналичный, «Может приниматься извне»)
  "payment_type_id" uuid,
  "payment_type_kind" text NOT NULL DEFAULT 'External',
  "enabled" boolean NOT NULL DEFAULT false,
  -- iiko вебхугы осы токенмен келеді (біз жасаймыз)
  "webhook_token" text NOT NULL,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE "app"."branches" ADD COLUMN IF NOT EXISTS "iiko_terminal_group_id" uuid;
ALTER TABLE "app"."offers" ADD COLUMN IF NOT EXISTS "iiko_product_id" uuid;
ALTER TABLE "app"."offers" ADD COLUMN IF NOT EXISTS "iiko_size_id" uuid;
-- Кезек: әр тапсырыс/жұмсау — бір жол. iiko уақытша жауап бермесе — қайта жіберіледі; кассаның күйі вебхукпен келеді
CREATE TABLE IF NOT EXISTS "app"."iiko_orders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "venue_id" uuid NOT NULL REFERENCES "app"."venues"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,            -- order | redemption
  "ref_id" uuid NOT NULL,          -- orders.id не redemptions.id
  "status" text NOT NULL DEFAULT 'queued', -- queued | sent | created | error | cancel_queued | cancelled | skipped
  "iiko_order_id" uuid,
  "correlation_id" text,
  "iiko_status" text,
  "attempts" integer NOT NULL DEFAULT 0,
  "last_error" text,
  "next_at" timestamp with time zone NOT NULL DEFAULT now(),
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "iiko_orders_ref" ON "app"."iiko_orders" ("kind", "ref_id");
CREATE INDEX IF NOT EXISTS "iiko_orders_due" ON "app"."iiko_orders" ("status", "next_at");
CREATE INDEX IF NOT EXISTS "iiko_orders_iiko" ON "app"."iiko_orders" ("iiko_order_id");
