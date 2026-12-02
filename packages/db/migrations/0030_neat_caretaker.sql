CREATE TABLE "game_analyses" (
	"game_id" uuid PRIMARY KEY NOT NULL,
	"engine" text NOT NULL,
	"nodes" integer NOT NULL,
	"parts" integer NOT NULL,
	"evaluations" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "game_analyses_nodes_check" CHECK ("game_analyses"."nodes" > 0),
	CONSTRAINT "game_analyses_parts_check" CHECK ("game_analyses"."parts" > 0),
	CONSTRAINT "game_analyses_evaluations_check" CHECK (jsonb_typeof("game_analyses"."evaluations") = 'array')
);
--> statement-breakpoint
ALTER TABLE "game_analyses" ADD CONSTRAINT "game_analyses_game_id_imported_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."imported_games"("id") ON DELETE cascade ON UPDATE no action;