ALTER TABLE "game_sync" ALTER COLUMN "last_game_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "game_sync" ADD COLUMN "synced_at" timestamp with time zone;--> statement-breakpoint
UPDATE "game_sync" SET "synced_at" = "updated_at";
