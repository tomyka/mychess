CREATE TABLE "imported_games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_account_id" text NOT NULL,
	"source" text NOT NULL,
	"source_game_id" text,
	"content_hash" text NOT NULL,
	"pgn" text NOT NULL,
	"white" text NOT NULL,
	"black" text NOT NULL,
	"result" text NOT NULL,
	"played_on" date,
	"event" text NOT NULL,
	"eco" text,
	"opening" text,
	"side" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "imported_games_source_check" CHECK ("imported_games"."source" in ('pgn', 'lichess', 'chesscom')),
	CONSTRAINT "imported_games_result_check" CHECK ("imported_games"."result" in ('1-0', '0-1', '1/2-1/2', '*')),
	CONSTRAINT "imported_games_side_check" CHECK ("imported_games"."side" in ('white', 'black')),
	CONSTRAINT "imported_games_text_check" CHECK (char_length("imported_games"."white") between 1 and 200 and char_length("imported_games"."black") between 1 and 200 and char_length("imported_games"."event") between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "imported_games" ADD CONSTRAINT "imported_games_player_account_id_accounts_id_fk" FOREIGN KEY ("player_account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "imported_games_player_hash_idx" ON "imported_games" USING btree ("player_account_id","content_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "imported_games_player_source_idx" ON "imported_games" USING btree ("player_account_id","source","source_game_id") WHERE "imported_games"."source_game_id" is not null;--> statement-breakpoint
CREATE INDEX "imported_games_player_day_idx" ON "imported_games" USING btree ("player_account_id","played_on" desc nulls last,"created_at");