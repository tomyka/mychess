# Engine analysis in the browser

Status: accepted (2026-12-02, #469; owner-rulings R-286, R-287, R-288). Supersedes ADR 0001's "Left behind: Stockfish analysis". Amended 2026-12-02 by R-289: an Imported game's finished analysis is saved with the game (the engine still runs in the browser). Amended 2026-12-02 by R-290: four single-threaded engines run in parallel, each on a fixed quarter of the game's positions, so an uninterrupted analysis is still the same on every device. Amended 2026-12-02 by R-291 to R-293: what is saved, the 1,200-ply cap and the save rate limit. Amended 2026-12-03 by R-297 to R-299: the four workers take the positions nearest the move on screen first (no fixed quarters; every search from a clean hash keeps results device-independent), an advantage bar shows the position on screen, and an engine switch remembered on the device replaces Analyse.

A Player can have a game analysed by Stockfish: an evaluation per move, a
graph, Inaccuracy/Mistake/Blunder labels with the better move, and an
accuracy per side, by Lichess's conventions. The engine is Stockfish's
single-threaded lite NNUE WebAssembly build, run in a Web Worker on the
Player's own device, loaded from our origin only when the Player presses
Analyse; four such workers run at once, each on a fixed quarter of the
game (R-290). The finished analysis of an Imported game is sent to the
server, checked and saved with the game, and shown at once on later visits
(R-289, R-291); the server never runs the engine. The rules that turn
engine scores into labels and accuracy are pure functions in `packages/chess`; the engine sits behind a small
adapter interface in `apps/web`.

## Consequences

- No server engine and no queue; the cost is a one-time download of about
  2 MB (corrected from 7 MB, 2026-12-02: the lite single-threaded build is
  1.85 MB) and analysis time on the Player's device (R-290: about 9 s per
  40-move game on a recent laptop, about 35 s on a mid-range phone, once
  per game since it is saved).
- A fixed node budget per position and a fixed split into four parts give
  the same analysis of a game on every device (a stopped and continued run
  can differ slightly).
- Saving adds one write endpoint, bounded by a 1,200-ply cap (R-292), a
  shape and legality check, and 10 attempts a minute per account (R-293).
  Whether a Coach sees a saved analysis, and whether Deviation (R-24) uses
  it, are still to be decided.
- Single-threaded needs no cross-origin isolation (COOP/COEP), so sign-in
  and third-party navigation are unaffected.
- Stockfish is GPLv3, compatible with this AGPL-3.0 repo; its files are
  served unmodified and the page links its licence and source.

## Considered options

- Stockfish on the production VM: one 1-OCPU VM recomputing every game on
  every visit needs queueing and rate limits and opens a CPU-exhaustion
  surface. Even with saved analyses (R-289) each game would still be
  computed once on one small VM; the Players' devices do it in parallel.
- Multi-threaded Stockfish (Lichess's stockfish-web, measured in #473):
  faster per game, but its results differ run to run and by device, it
  needs COOP/COEP headers on the game page and a second engine path; four
  single-threaded workers on fixed parts reach the same quality in the
  same time and stay deterministic.
- Lichess cloud evaluation: free and instant, but it only knows cached
  positions (mostly openings), so it cannot analyse a whole game.
