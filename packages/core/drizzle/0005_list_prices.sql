ALTER TABLE "plans" ADD COLUMN "list_prices" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
UPDATE "plans" SET "list_prices" = '{"1":149800,"3":445800,"12":1745800}' WHERE "key" = 'design-studio';--> statement-breakpoint
UPDATE "plans" SET "list_prices" = '{"1":299800,"3":891800,"12":3491800}' WHERE "key" = 'interior-studio';
