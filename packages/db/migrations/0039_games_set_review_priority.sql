CREATE TABLE "game_deviations" (
	"game_id" uuid NOT NULL,
	"move_key" text NOT NULL,
	"played_san" text NOT NULL,
	"lapsed" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "game_deviations_game_id_move_key_pk" PRIMARY KEY("game_id","move_key")
);
--> statement-breakpoint
CREATE TABLE "game_positions" (
	"game_id" uuid NOT NULL,
	"step" smallint NOT NULL,
	"position_key" text NOT NULL,
	"san" text,
	CONSTRAINT "game_positions_game_id_step_pk" PRIMARY KEY("game_id","step"),
	CONSTRAINT "game_positions_step_check" CHECK ("game_positions"."step" >= 0)
);
--> statement-breakpoint
ALTER TABLE "imported_games" ADD COLUMN "traced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "game_deviations" ADD CONSTRAINT "game_deviations_game_id_imported_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."imported_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_positions" ADD CONSTRAINT "game_positions_game_id_imported_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."imported_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_positions_position_idx" ON "game_positions" USING btree ("position_key");