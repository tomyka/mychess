# Training: real games set review priority (#498)

Date: 2026-12-14. Status: decided (R-315); lead defaults below are open to
the owner's veto. Builds the Deviation part of R-24 for the player.

## Goal

A player who plays online (or uploads games) trains first what their games
show matters: their real-game mistakes, then the lines they actually reach,
and only then corner-case lines. Today's review stays one list over every
repertoire.

## Decisions (owner, R-315)

1. Games: Imported games of the last 12 months, every source (Lichess,
   Chess.com, uploaded PGN), recent games weighing more.
2. Mistake: in a position the repertoire covers for the Player's side, the
   Player played a move other than the repertoire's. It is a lapse on that
   repertoire move (R-24), applied once per game and move; importing the
   same game again does not apply it again.
3. Order of due moves, across every repertoire:
   1. moves with real-game mistakes, highest recency-weighted mistake count
      first;
   2. other due moves by recency-weighted frequency of their position in
      the Player's games, lowest retrievability first among equals;
   3. moves whose position never occurs in the games, lowest retrievability
      first (R-300's order).
4. Learning: the next chapter offered is the one whose positions occur most
   in the Player's games; the Player can still pick another.
5. Unchanged: the budget, paces, learning hold, FSRS target.

## Lead defaults (open to veto)

- Recency weight: a game counts `0.5 ^ (age_days / 90)` (half-life 90 days).
- Frequency of a position: the summed weight of games that reached it, by
  position key (Q27), so transpositions count; only positions where it was
  the Player's move.
- A lapse is applied only to a move the Player has already learned (has a
  Review); a mistake on a move not yet learned only raises that chapter in
  the learning order.
- Only the first mistake in a game counts (after it the game is out of the
  repertoire). The opponent leaving book is not a mistake (R-57); its
  explorer suggestion (R-24) is a later slice.
- When the Player has no Imported games in the period, the order is R-300's.
- A mistake's lapse uses the game's end time as its review time, never in
  the future, and never moves a Review backwards in time (a later training
  answer stands).

## Where the rules live

- `packages/chess`: deviation detection (walk a game's moves through the
  position-keyed graph for the Player's side; return the covered positions
  reached and the first mistake), position frequency with recency weight,
  and the review order (`queue.ts`) taking a priority input.
- `packages/domain`: when a game's deviations are applied (once per game,
  only learned moves), and the learning suggestion.
- `packages/db`: a table of applied game deviations (player, game, move key)
  so a lapse is applied once; repositories for the per-position frequency
  input; cascade with the game and the account; in the export.
- `apps/web`: deviations applied when games are imported or uploaded (and a
  one-off pass over existing games); Today's review uses the new order. A
  line on Today's hero says how many due moves come from the Player's games
  (copy in the catalogue). Coach visibility of real games and mistakes is
  not in this slice (R-283 keeps Imported games private until the owner
  turns it on).

## Testing

Table and property tests for detection (transpositions, side, first mistake
only, out-of-book opponent), frequency weights and the order; domain tests
for once-per-game application; db tests for the applied table, cascade and
export; web tests for the import hook and Today's order; an E2E journey: an
uploaded game with a mistake makes that move first in Today's review.

## Amendments (#499, #502, R-318)

- A game is checked again when the moves the Player trains for its side
  change (a fingerprint per side, `game_trace_covers`).
- One mistake per game counts for priority (R-318): the earliest against
  the current repertoires (`game_deviations.current`); a lapse already
  applied is never undone or applied twice. A game with no mistake under
  the current repertoires ranks nothing. Changing a game's side marks its
  rows not current and traces it again.
- A game's time is stored once at trace time (`imported_games.played_at`,
  from the domain's `gameReviewTime`) and used by the 12-month window, the
  recency weight and the lapse.
- Games are checked by one db use case, `syncGameTraining`, called by
  Today's loader and after uploads and imports; page reads never write.
  The priority is part of the training snapshot read.
