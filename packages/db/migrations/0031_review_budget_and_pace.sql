ALTER TABLE "accounts" ADD COLUMN "break_every" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "learning_hold" integer DEFAULT 40;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_break_every_check" CHECK ("accounts"."break_every" between 5 and 50);--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_learning_hold_check" CHECK ("accounts"."learning_hold" is null or "accounts"."learning_hold" between 10 and 500);