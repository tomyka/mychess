# Games: engine analysis of a game, in the browser

Date: 2026-12-02. Status: approved by the owner 2026-12-02 (R-286, R-287, R-288, ADR 0011). Epic #469. Reverses ADR-0001's
"Stockfish analysis left behind" (owner, 2026-12-02). Builds on My games
(#434, R-283), the Lichess import (#435, R-284) and the Opponents search
(R-171, R-172).

## Goal

A player opens one of their games, presses Analyse, and gets a full
move-by-move computer analysis, as on Lichess: an evaluation per move, an
evaluation graph, Inaccuracy/Mistake/Blunder marks with the better move,
and an accuracy per side. The same works for a game found on the Opponents
page, opened on an in-app board.

## Decisions (brainstorm, 2026-12-02)

1. **Full move-by-move analysis**, not an opening-only review and not a bare
   eval bar.
2. **Games:** the Player's Imported games (My games) and the games found by
   a FIDE ID search (Opponents). The analysis is the viewing Player's only:
   it is never sent to the server, never stored and never shown to a Coach.
3. **On demand, not stored:** analysis starts when the Player presses
   Analyse and is computed again on every visit. Nothing is persisted.
4. **Output, all in the first version:** evaluation per move plus graph;
   Inaccuracy/Mistake/Blunder labels; the best move for a labelled move;
   accuracy % per side.
5. **Engine in the browser:** Stockfish compiled to WebAssembly, run in a
   Web Worker on the Player's device. No server engine, no Lichess cloud
   evaluation.
6. **Balanced budget:** about depth 16-18 strength; target times below.
7. **Conventions are Lichess's:** evaluations from White's side; label
   thresholds and the accuracy formula as lila computes them (see Rules).
8. **Two slices** under one epic: (1) analysis on My games; (2) an in-app
   game page for Opponents' games, reusing the viewer and the analysis.
   "Open on Lichess" stays in both.

## Rules (packages/chess, pure)

All of these are pure functions in `packages/chess` (a new
`analysis/` folder), with unit and property tests. They follow lila's
source, which the implementer reads and cites in the code comments:
`modules/analyse/src/main/Advice.scala`,
`modules/analyse/src/main/AccuracyPercent.scala`,
`modules/analyse/src/main/WinPercent.scala` (lichess-org/lila, master as of
the slice's start; the commit is recorded in the comment).

- **Score:** an engine score is `{ cp: number }` or `{ mate: number }`,
  always from White's side (the adapter converts from side-to-move).
- **Win %:** `50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)` with `cp`
  clamped to ±1000; a mate score is 100 or 0 for the side mating.
- **Labels:** from the mover's winning-chance drop between the position
  before the move and after it, on lila's -1..1 scale: Inaccuracy
  >= 0.1, Mistake >= 0.2, Blunder >= 0.3 (5, 10, 15 points of win %),
  plus lila's mate cases (a move that lets the opponent mate, or loses a
  forced mate) exactly as `Advice.scala` decides them.
- **Accuracy:** per move from the win-% drop with lila's formula, per side
  as lila's combination of the volatility-weighted mean and the harmonic
  mean, rounded as lila rounds; 0-100.
- **Game analysis:** `analyseGame(positions, evaluations)` returns per ply
  the evaluation, the label, the best move and its line for a labelled move,
  and per side the counts of each label and the accuracy. A position the
  game ends in (checkmate, stalemate) is scored without the engine.
- **Budget:** one exported constant `ENGINE_NODES_PER_POSITION`. Default
  400,000 nodes, calibrated in slice 1 so that a 40-move game takes 30-60 s
  on a recent laptop and 1-2 min on a mid-range phone (the times are the
  requirement; the number follows them). A fixed node count on a
  single-threaded engine makes a game's analysis the same on every device.

## Web (apps/web, client only)

- **Engine adapter** (`app/engine/`): a small interface,
  `evaluate(fen, nodes) => Promise<{ score, pv }>` and `dispose()`,
  implemented over UCI to Stockfish in a Web Worker. Stop disposes the
  worker and Continue opens a new one from the position reached. Tests use
  a fake implementation of the same interface. The Worker starts only when
  Analyse is pressed and ends when the run ends, is stopped or the page
  unmounts.
- **Engine files:** Stockfish.js 19.0.1's single-threaded lite NNUE build,
  taken from the `stockfish` npm package with its integrity checked and
  vendored unmodified in `apps/web/public/engine/stockfish-19.0.1/`
  (`SOURCE.md` there records the hashes and the source commit; a gated test
  checks them). Same origin, versioned path, immutable cache for the `.js`
  and `.wasm`; they are never bundled into the app's chunks (an E2E checks
  it). Single-threaded needs no
  cross-origin isolation (COOP/COEP), so sign-in and the board are
  unaffected; the CSP has no `script-src`, so no header change. When the
  service worker lands (#442) it may cache these files; this slice does
  not depend on it.
- **Licence:** Stockfish is GPLv3, compatible with this AGPL-3.0 repo; the
  page shows "Analysis by Stockfish" with links to its licence and source.
- **Analyse flow** (`app/games/[id]/`):
  - Before: an Analyse button by the step buttons; under it, a muted note
    that the first use downloads the engine (about 2 MB) once.
  - Running: the button becomes Stop; a progress line, "Analysing 23 of 84
    moves". Positions are evaluated from the first ply forward and each
    result shows at once. Stop keeps what is done and offers Continue;
    leaving the page stops the engine.
  - Results: the move list shows each move's evaluation after it (`+0.8`,
    `#-3`, muted as R-267) and its mark (`?!`, `?`, `??`) in the label's
    colour; an evaluation graph, White above, clipped at the win-% scale,
    where a click or tap jumps to that ply (desktop: above the move list in
    the side panel; phone: under the board); on the position before a
    labelled move, an arrow for the best move and the line "Best was Nf3
    (+0.4): Nf3 d5 c4..."; per side, the label counts and the accuracy.
  - Errors: no WebAssembly or Worker, or a failed download: a short message
    in place of Analyse, the viewer keeps working. An engine crash mid-run
    keeps what is done and offers Try again.
  - Unchanged: keyboard stepping, "Open on Lichess", the header.
- **All text** through `en.json`; the label names and the summary are new
  keys.

## Slice 2: Opponents' games on an in-app board

Today a found game only links out to Lichess (`games/opponents/game-list.tsx`).
Slice 2 adds an in-app page for a found game, reached from its row, that
shows it in the same viewer with Analyse. The game is read through the
existing broadcast index and the integrations client (zod-parsed, refusals
as values); nothing about the game is stored beyond what the index already
keeps. Access is the same as the Opponents search: any signed-in Player.
The exact route and loading of the PGN are designed at the start of slice 2
against the broadcast index as it is then.

## Testing

- **chess:** unit tests on fixed examples checked against lila's numbers
  for the same evaluations; properties: a larger drop never gets a milder
  label; accuracy within 0-100; a game with no drop scores 100 for both
  sides; a mate score maps to 0 or 100.
- **web:** with the fake engine: progress, Stop and Continue, unmount
  stops the engine, errors and Try again, labels and the best-move arrow,
  the graph's jump. The adapter's UCI parsing (`info ... score cp/mate ...
  pv ...`, `bestmove`) unit-tested on recorded engine output.
- **E2E:** one journey runs the real engine on a short game (under 20
  moves) against the release image, desktop and @mobile, and sees the
  labels and accuracy appear; `client-bundle.spec` asserts that no app
  chunk carries the engine.

## Out of scope

Storing analyses; analysis on the server or through Lichess cloud
evaluation; Coach visibility; using analysis in Deviation (R-24) or
training; analysis of repertoire positions or a free "explore" board;
choosing depth or engine settings in the UI; multi-threaded Stockfish.

## Records

- ADR `0011-engine-analysis-in-the-browser.md`: supersedes ADR-0001's
  "Left behind: Stockfish analysis" line (ADR-0001 gets a pointer).
- Rulings on approval: R-286 (full analysis of My games and Opponents'
  games, on demand, in the browser, not stored, the Player's only), R-287
  (Lichess conventions: White's side, lila's labels and accuracy),
  R-288 (budget by target time, fixed nodes per position).
- Glossary: **Game analysis** (the engine's evaluation of a game's moves,
  never stored) in `docs/CONTEXT.md`.
