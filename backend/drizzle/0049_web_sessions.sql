-- Веб-сессиялар (2026-11-30): аккаунтты жою беті (Google Play талабы) және мекеме панелінің веб-кіруі браузерден телефонмен кіреді.
ALTER TABLE "app"."auth_sessions" DROP CONSTRAINT IF EXISTS "auth_sessions_platform_check";
ALTER TABLE "app"."auth_sessions" ADD CONSTRAINT "auth_sessions_platform_check" CHECK ("platform" IN ('ios', 'android', 'web'));
