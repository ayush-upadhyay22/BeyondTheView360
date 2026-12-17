CREATE TABLE "plans" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"price_monthly_cents" integer DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"limits" jsonb NOT NULL,
	"features" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_public" boolean DEFAULT false NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 100 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscription_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"actor_id" uuid,
	"type" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Starter catalogue (all editable in the admin dashboard). Prices are placeholders.
INSERT INTO "plans" ("key", "name", "description", "price_monthly_cents", "limits", "features", "is_public", "is_system", "sort_order") VALUES
	('trial', 'Free trial', 'Every new account starts here for 7 days.', 0, '{"maxTours":3,"maxScenesPerTour":20,"maxUploadBytes":26214400}', '["floorPlan","embedding","analytics","autoLinking"]', false, true, 0),
	('free', 'Free (legacy)', 'The plan accounts had before subscriptions were introduced.', 0, '{"maxTours":3,"maxScenesPerTour":20,"maxUploadBytes":26214400}', '["floorPlan","embedding","analytics","autoLinking"]', false, false, 5),
	('starter', 'Starter', 'For a few tours.', 900, '{"maxTours":10,"maxScenesPerTour":30,"maxUploadBytes":26214400}', '["floorPlan","embedding"]', true, false, 10),
	('pro', 'Pro', 'For professionals who publish regularly.', 2900, '{"maxTours":50,"maxScenesPerTour":100,"maxUploadBytes":26214400}', '["floorPlan","embedding","analytics","autoLinking"]', true, false, 20),
	('business', 'Business', 'For agencies and large portfolios.', 7900, '{"maxTours":500,"maxScenesPerTour":300,"maxUploadBytes":26214400}', '["floorPlan","embedding","analytics","autoLinking"]', true, false, 30)
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "plan" SET DEFAULT 'trial';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "role" text DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "subscription_status" text DEFAULT 'trialing' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "trial_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "current_period_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "requested_plan" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "plan_requested_at" timestamp with time zone;--> statement-breakpoint
-- Accounts that existed before subscriptions keep working exactly as before.
UPDATE "users" SET "subscription_status" = 'active';--> statement-breakpoint
UPDATE "users" SET "plan" = 'free' WHERE "plan" NOT IN (SELECT "key" FROM "plans");--> statement-breakpoint
ALTER TABLE "subscription_events" ADD CONSTRAINT "subscription_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_events" ADD CONSTRAINT "subscription_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscription_events_user_idx" ON "subscription_events" USING btree ("user_id","created_at");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_plan_plans_key_fk" FOREIGN KEY ("plan") REFERENCES "public"."plans"("key") ON DELETE no action ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_requested_plan_plans_key_fk" FOREIGN KEY ("requested_plan") REFERENCES "public"."plans"("key") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "users_plan_idx" ON "users" USING btree ("plan");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK ("users"."role" in ('user', 'admin'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_subscription_status_check" CHECK ("users"."subscription_status" in ('trialing', 'active', 'expired', 'suspended'));