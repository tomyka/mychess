# Games: faster game analysis, saved with the game

Date: 2026-12-02. Status: approved by the owner 2026-12-02 (R-289, R-290,
R-291). Issue #473, epic #469. Builds on slice 1
(`2026-12-02-engine-game-analysis-design.md`, ADR 0011).

## Goal

The analysis of an Imported game finishes in about 10 s on a recent laptop
and under a minute on a mid-range phone (today 27 s and about 2 min), and
once finished it is saved with the game, so reopening the game shows it at
once. The analysis stays the same on every device.

## Why (measured, #473)

Engine search is 98% of today's wait: 82 positions x ~330 ms at 400k nodes
on one worker. The page itself is idle (no long tasks). Lichess and
Chess.com analyse on servers in parallel and store the result. In the
browser, four single-threaded workers on fixed quarters of the game take
the same game from 26.7 s to 10.4 s at the same quality and stay
deterministic; Lichess's multi-threaded build was rejected (results differ
run to run, needs COOP/COEP headers and a second engine path).

## Decisions (owner, 2026-12-02)

1. **Parallel engines on fixed quarters (R-290):** the game's positions are
   split into 4 contiguous parts of near-equal size, the same on every
   device; each part runs in its own worker at 400k nodes per position.
   Amends R-288's timing.
2. **Saved when complete (R-289, R-291):** only a finished analysis is
   saved; a stopped or failed run keeps its results in the page only.
3. **No re-run for now (R-291):** a saved analysis is shown as is; there is
   no "Analyse again". If the engine or budget changes later, saved
   analyses stay until a later decision.
4. **Exported and deleted with the game (R-291):** the data export (R-40)
   carries each game's analysis; deleting a game or the account deletes it.
5. **Shape checked, not re-computed (R-291):** the server checks the
   analysis is well formed for that game and that the game is the
   Player's; it does not re-run the engine.
6. Opponents' games (slice 2) are not saved: R-289 covers Imported games.

## Chess (packages/chess, pure)

- `splitIntoParts(count, parts)`: the contiguous index ranges of `count`
  positions in `parts` near-equal parts (sizes differ by at most one, the
  larger ones first). `ENGINE_PARTS = 4` beside
  `ENGINE_NODES_PER_POSITION`.
- `analyseGame(fens, evaluations)` accepts evaluations with gaps
  (`readonly (PositionEvaluation | undefined)[]`, index = ply): a move is
  analysed when both its positions are evaluated; the summary comes when
  every position is. The RangeError for more evaluations than positions
  stays.
- `savedAnalysisRefusal(fens, evaluations)` (or a Result-returning
  `checkSavedAnalysis`): the rule the server applies before saving:
  a game of at most 1,200 plies (R-292; checked first, before any other
  work, then every cheap check over the whole array before any chess.js
  work); on a game-over position (`terminalScore` not null) exactly that
  score and an empty best line, elsewhere no `won` and a best line of 1-6
  legal moves (a promotion letter only on a promotion);
  exactly one evaluation per position; each score is a centipawn value
  within +-100,000, a mate in 1..500 moves either way, or a `won` that
  matches the position (only a checkmate position may be `won`, for the
  side that mated); each best line has at most 6 moves, each legal in
  turn from its position (`uciLineToSan` yields every move), and is empty
  only for a game-over position the analysis scores without the engine
  (`terminalScore`: checkmate, stalemate, insufficient material). The
  browser cuts an engine line to its first 6 moves (all the page shows) before sending it.
  Refusal reasons are catalogue
  keys.

## Database (packages/db)

- Table `game_analyses`: `game_id` (primary key, references
  `imported_games(id)` on delete cascade), `engine` (text, e.g.
  `stockfish-19.0.1-lite`), `nodes` (integer), `parts` (integer),
  `evaluations` (jsonb: the per-ply `{ score, best }` array),
  `created_at` (timestamptz). One migration, generated and reviewed.
- Repository: `savedAnalysis(db, playerId, gameId)` (zod-parsed; only the
  owner's game; `none`, `saved` or `unreadable`), and
  `saveAnalysis(db, playerId, gameId, { record, now, positionCount })`
  inside a transaction that locks the game row. It refuses
  `alreadyAnalysed` when a row exists that reads and fits the game; a row
  that does not read or fit is replaced (R-295, owner 2026-12-11, #475).
- Export: each exported game gains `analysis: { engine, nodes, parts,
  analysedAt, evaluations } | null`; labels and accuracy are not exported
  (they are derived).

## Web (apps/web)

- **Engine pool** (`app/engine/engine-pool.ts`): `runParts(fens, open,
  parts)` opens one engine per part, walks each part forward, and reports
  each evaluation with its ply; Stop disposes every engine; a failure in
  any part fails the run (the other parts stop). The hook
  (`use-game-analysis.ts`) uses it; the run reducer keeps evaluations by
  ply (gaps allowed) and accepts an evaluation only for a ply still empty.
  Continue resumes every part from its first missing ply. Progress counts
  evaluated positions.
- **Save:** when the run reaches done, the viewer calls a server action
  `saveGameAnalysisAction(gameId, evaluations)` once: authenticate, parse
  (zod), load the Player's game, `checkSavedAnalysis` over its positions,
  `saveAnalysis`, answer `saved` or a refusal. A refusal or a network
  failure leaves the analysis on screen, unsaved; the panel says nothing
  more (the Player loses only the saving). No retries.
- **Reopening:** the game page loads `savedAnalysis` with the game and
  passes it to the viewer, which starts in `done` with those evaluations
  and shows no Analyse button and no download note.
- **Warm-up:** a game page with no saved analysis adds
  `<link rel="prefetch">` for the engine's `.js` and `.wasm`
  (`ENGINE_FILES`); workers start only on Analyse.
- **Rate limit (R-293):** at most 10 save attempts a minute per account,
  counted before the body is checked, with the existing rate-limit rule
  (`packages/domain/src/rate-limit.ts`) and store; over the limit the
  action answers `analysis.tooManySaves` and the viewer skips silently. A refused
  save costs up to ~2 s of checking (R-292 cap), so attempts, not only
  saves, are counted.

## Errors

- One part's engine fails: the run fails as today (Try again resumes all
  parts from their missing plies).
- Save refused or failed: the analysis stays on screen, unsaved; reopening
  the game offers Analyse again.
- Saved analysis that no longer parses (schema drift): treated as no saved
  analysis, logged by kind only. On read only the cheap checks run (one
  evaluation per position, shapes, bounds), never the board replay: the
  row was fully checked when saved and a game's moves never change (#473
  security review; the replay would cost up to ~1 s per page view).
- Best lines are capped at 6 moves (the page shows at most 6 plies), which
  bounds a stored analysis to about 70 KB and the save check to a fraction
  of a second (#473 security review).

## Testing

- chess: `splitIntoParts` (sizes, contiguity, fewer positions than parts),
  `analyseGame` with gaps, `checkSavedAnalysis` refusals (count, score
  bounds, won only on checkmate, illegal or too long best line).
- db: save and load (owner only), `alreadyAnalysed`, cascade on game and
  account deletion, export carries the analysis.
- web: the pool with fake engines (four parts in parallel, ordering by ply,
  Stop and Continue, one part failing), the reducer with gaps, the save
  action (signed out, another Player's game, refusals, saved), the viewer
  starting from a saved analysis, the prefetch links only when unsaved.
- E2E: analyse a game, reload, the analysis shows at once with no Analyse
  button; the timing journey from slice 1 still passes.

## Out of scope

Coach visibility of saved analyses; Deviation using them; re-running an
analysis; saving partial analyses; Opponents' games; a startup timeout
(#471); the graph fill (#470).
