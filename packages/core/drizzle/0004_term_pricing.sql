ALTER TABLE "plans" ADD COLUMN "term_prices" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "requested_months" integer;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_requested_months_check" CHECK ("users"."requested_months" is null or "users"."requested_months" in (1, 3, 12));--> statement-breakpoint
INSERT INTO "plans" ("key", "name", "description", "price_monthly_cents", "term_prices", "currency", "limits", "features", "is_public", "is_system", "sort_order") VALUES
	('design-studio', 'Design Studio', 'For designers showing a handful of projects at a time.', 74900, '{"3":222900,"12":872900}', 'INR', '{"maxTours":3,"maxScenesPerTour":30,"maxTotalScenes":30,"maxUploadBytes":26214400}', '["floorPlan","embedding","analytics","autoLinking"]', true, false, 10),
	('interior-studio', 'Interior Studio', 'For studios with a growing portfolio of projects.', 149900, '{"3":445900,"12":1745900}', 'INR', '{"maxTours":6,"maxScenesPerTour":60,"maxTotalScenes":60,"maxUploadBytes":26214400}', '["floorPlan","embedding","analytics","autoLinking"]', true, false, 20)
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
UPDATE "plans" SET "is_public" = false WHERE "key" IN ('starter', 'pro', 'business');
