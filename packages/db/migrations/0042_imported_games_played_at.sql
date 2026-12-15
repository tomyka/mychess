ALTER TABLE "imported_games" ADD COLUMN "played_at" timestamp with time zone;--> statement-breakpoint
-- Every stored game is traced once more, which sets its played_at (#502):
-- a mistake already applied is not applied again (game_deviations).
UPDATE "imported_games" SET "traced_at" = NULL;--> statement-breakpoint
ALTER TABLE "imported_games" ADD CONSTRAINT "imported_games_played_at_check" CHECK ("imported_games"."traced_at" is null or "imported_games"."played_at" is not null);
