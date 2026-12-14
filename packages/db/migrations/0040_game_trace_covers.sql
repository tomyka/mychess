CREATE TABLE "game_trace_covers" (
	"player_account_id" text NOT NULL,
	"side" text NOT NULL,
	"fingerprint" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "game_trace_covers_player_account_id_side_pk" PRIMARY KEY("player_account_id","side"),
	CONSTRAINT "game_trace_covers_side_check" CHECK ("game_trace_covers"."side" in ('white', 'black'))
);
--> statement-breakpoint
ALTER TABLE "game_trace_covers" ADD CONSTRAINT "game_trace_covers_player_account_id_accounts_id_fk" FOREIGN KEY ("player_account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;