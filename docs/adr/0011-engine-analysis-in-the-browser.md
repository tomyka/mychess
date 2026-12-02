# Engine analysis in the browser

Status: accepted (2026-12-02, #469; owner-rulings R-286, R-287, R-288). Supersedes ADR 0001's "Left behind: Stockfish analysis". Amended 2026-12-02 by R-289: an Imported game's finished analysis is saved with the game (the engine still runs in the browser). Amended 2026-12-02 by R-290: four single-threaded engines run in parallel, each on a fixed quarter of the game's positions, so an uninterrupted analysis is still the same on every device.

A Player can have a game analysed by Stockfish: an evaluation per move, a
graph, Inaccuracy/Mistake/Blunder labels with the better move, and an
accuracy per side, by Lichess's conventions. The engine is Stockfish's
single-threaded lite NNUE WebAssembly build, run in a Web Worker on the
Player's own device, loaded from our origin only when the Player presses
Analyse. The analysis is computed on every visit and never stored or sent
to the server. The rules that turn engine scores into labels and accuracy
are pure functions in `packages/chess`; the engine sits behind a small
adapter interface in `apps/web`.

## Consequences

- No server CPU per analysis, no queue, no new server attack surface; the
  cost is a one-time download of about 2 MB (corrected from 7 MB, 2026-12-02: the lite single-threaded build is 1.85 MB) and analysis time on the
  Player's device (target 30-60 s per 40-move game on a laptop, 1-2 min on
  a phone).
- A fixed node budget on a single thread gives the same analysis of a game
  on every device.
- Nothing is stored, so a Coach never sees an analysis, and Deviation
  (R-24) cannot reuse one; storing analyses would be a new decision.
- Single-threaded needs no cross-origin isolation (COOP/COEP), so sign-in
  and third-party navigation are unaffected.
- Stockfish is GPLv3, compatible with this AGPL-3.0 repo; its files are
  served unmodified and the page links its licence and source.

## Considered options

- Stockfish on the production VM: one 1-OCPU VM recomputing every game on
  every visit needs queueing and rate limits and opens a CPU-exhaustion
  surface; it only pays off with stored analyses, which the owner ruled out.
- Lichess cloud evaluation: free and instant, but it only knows cached
  positions (mostly openings), so it cannot analyse a whole game.
- Multi-threaded Stockfish: faster, but needs cross-origin isolation
  headers on every page and makes results depend on the device.
