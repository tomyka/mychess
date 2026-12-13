ALTER TABLE "imported_games" ADD COLUMN "time_control" text;--> statement-breakpoint
-- Read the time control of the games already stored from their PGN (R-312,
-- #495) as timeControlOf (packages/chess) reads a new game's: the TimeControl
-- tag, trimmed, when it is 1 to 64 of the characters a time control is
-- written with; else null.
UPDATE "imported_games"
SET "time_control" = substring("pgn" from '\[TimeControl "\s*([0-9+/:*?-]{1,64})\s*"\]');
