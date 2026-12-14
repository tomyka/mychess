# Plan: real games set review priority (#498)

Spec: `docs/superpowers/specs/2026-12-14-games-set-review-priority-design.md`
(R-315). Each task is test-first: the failing test, then the code, then a
commit.

## Shape

- A game is read once into a **game trace**: the positions where it was the
  Player's move (position key, Q27) and the move they played there, the
  first 30 of them. The trace does not depend on any repertoire, so it is
  stored (`game_positions`) and the per-position frequency is a cheap query.
- A **deviation** is found from a trace and the Player's held moves of the
  game's side: the first trace position the repertoires cover where the
  played move is none of theirs. Positions the repertoires do not cover are
  passed over, so a transposition back into the repertoire counts and the
  opponent leaving book is not a mistake (R-57).
- Applying a deviation: each repertoire move at that position gets a row in
  `game_deviations` (once per game and move key); a learned one gets a lapse
  at the game's time when that is not before its last review.
- The **review priority** is two recency-weighted maps (mistakes by move
  key, frequency by position key), built in chess from rows the db counts by
  day, carried on the training day (and its plain form) so the server and the
  browser order the queue alike.

## Tasks

1. chess `training/game-trace.ts`: `gameTrace(moves, side)` and
   `gameDeviation(trace, cover)`, `coverOf(repertoires, side)`. Table and
   property tests: transpositions, side, first mistake only, out-of-book
   opponent, cap.
2. chess `training/game-priority.ts`: `gameWeight` (half-life 90 days),
   `weightedCounts(rows, now)`, `ReviewPriority`, and `priorityRank`.
   `queue.ts` orders due moves by the three groups; no priority is R-300's
   order. Tests on weights and order.
3. chess learning: a variation's game weight; `variationStates` and the
   learn outlook offer the heaviest variation first (variation order among
   equals; the one in progress and a focus still win). `PlainDay` carries
   the priority. `fromGamesCount` for the hero.
4. chess `pgn`: `pgnGameTime(headers)` reads the game's end (EndDate and
   EndTime, else UTCDate and UTCTime).
5. domain `game-deviation.ts`: `gameReviewTime` (PGN time, else the end of
   the played day, else when stored; never after now) and `deviationLapse`
   (only a learned move; never before its last review).
6. db: schema `game_positions`, `game_deviations`, `imported_games.traced_at`;
   migration; `traceGames` (the pass: untraced games of the player, at most a
   batch per call, under the training lock); `gamePriority` reads; a side
   change clears the trace; export holds the deviations; cascade tests.
7. web: upload and account imports call the pass; Today runs it once lazily
   (cheap when nothing is untraced); the training day carries the priority
   (Today, the training page); the hero line counts today's due moves from
   games (catalogue copy). Component and feature tests.
8. E2E journey: an uploaded game with a mistake makes that move first in
   Today's review.
