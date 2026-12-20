CREATE TABLE "admin_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"tour_id" uuid,
	"type" text NOT NULL,
	"message" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"cycle_start" timestamp with time zone NOT NULL,
	"dedupe_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	CONSTRAINT "admin_issues_status_check" CHECK ("admin_issues"."status" in ('open', 'resolved'))
);
--> statement-breakpoint
DROP INDEX "tours_owner_idx";--> statement-breakpoint
ALTER TABLE "tours" ADD COLUMN "editable_until" timestamp with time zone DEFAULT now() + interval '2 months' NOT NULL;--> statement-breakpoint
UPDATE "tours" SET "editable_until" = greatest("created_at" + interval '2 months', now() + interval '14 days');--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "billing_anchor_day" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "extra_tours" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "extra_scenes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "usage_checked_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_issues" ADD CONSTRAINT "admin_issues_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_issues" ADD CONSTRAINT "admin_issues_tour_id_tours_id_fk" FOREIGN KEY ("tour_id") REFERENCES "public"."tours"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_issues" ADD CONSTRAINT "admin_issues_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "admin_issues_dedupe_key" ON "admin_issues" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "admin_issues_status_idx" ON "admin_issues" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "admin_issues_user_idx" ON "admin_issues" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "tours_owner_idx" ON "tours" USING btree ("owner_id","created_at");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_extra_tours_check" CHECK ("users"."extra_tours" >= 0);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_extra_scenes_check" CHECK ("users"."extra_scenes" >= 0);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_billing_anchor_day_check" CHECK ("users"."billing_anchor_day" is null or ("users"."billing_anchor_day" >= 1 and "users"."billing_anchor_day" <= 31));