ALTER TABLE "accounts" DROP CONSTRAINT "accounts_new_per_day_check";--> statement-breakpoint
ALTER TABLE "repertoire_training_settings" DROP CONSTRAINT "repertoire_training_settings_new_per_day_check";--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "chapters_per_day" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "repertoire_training_settings" ADD COLUMN "chapters_per_day" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" DROP COLUMN "new_per_day";--> statement-breakpoint
ALTER TABLE "repertoire_training_settings" DROP COLUMN "new_per_day";--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_chapters_per_day_check" CHECK ("accounts"."chapters_per_day" between 0 and 5);--> statement-breakpoint
ALTER TABLE "repertoire_training_settings" ADD CONSTRAINT "repertoire_training_settings_chapters_per_day_check" CHECK ("repertoire_training_settings"."chapters_per_day" between 0 and 5);