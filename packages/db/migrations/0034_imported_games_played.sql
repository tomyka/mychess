ALTER TABLE "imported_games" ADD COLUMN "played" text DEFAULT 'otb' NOT NULL;--> statement-breakpoint
ALTER TABLE "imported_games" ADD CONSTRAINT "imported_games_played_check" CHECK ("imported_games"."played" in ('online', 'otb'));--> statement-breakpoint
-- Sort the games already stored by the rule of playedOf (packages/domain, #486):
-- a synced game is online; a PGN game is online when its Site or Link tag is
-- one Lichess or Chess.com game; every other game stays over the board.
UPDATE "imported_games" SET "played" = 'online'
WHERE "source" IN ('lichess', 'chesscom')
  OR "pgn" ~* '\[(Site|Link) "\s*https?://(www\.)?lichess\.org/[A-Za-z0-9]{8}([A-Za-z0-9]{4})?(/(white|black))?/?\s*"\]'
  OR "pgn" ~* '\[(Site|Link) "\s*https?://(www\.)?chess\.com/(game/(live|daily)|(live|daily)/game)/[0-9]+/?\s*"\]';
