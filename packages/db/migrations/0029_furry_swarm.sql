CREATE TABLE "game_sync" (
	"player_account_id" text NOT NULL,
	"source" text NOT NULL,
	"last_game_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "game_sync_player_account_id_source_pk" PRIMARY KEY("player_account_id","source"),
	CONSTRAINT "game_sync_source_check" CHECK ("game_sync"."source" in ('pgn', 'lichess', 'chesscom'))
);
--> statement-breakpoint
ALTER TABLE "game_sync" ADD CONSTRAINT "game_sync_player_account_id_accounts_id_fk" FOREIGN KEY ("player_account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;