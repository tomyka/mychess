# Games: progressive analysis with a live advantage bar

Date: 2026-12-03. Status: draft, awaiting owner approval. Epic #469; no
issue number yet (filing was refused from the agent session). Builds on
`2026-12-02-faster-saved-game-analysis-design.md` and ADR 0011.

## Goal

Opening a game and switching the engine on shows an advantage bar for the
position being viewed within a second or two, and keeps it current as the
Player steps. The rest of the game (graph, labels, accuracy) fills in behind
it. Today nothing shows until every position is done: about 40 s for a
130-ply game.

## Owner decisions (2026-12-03)

1. Keep the whole-game result, but evaluate it progressively.
2. A vertical bar beside the board, as on chess.com.
3. An engine toggle, remembered per device; nothing is downloaded or run
   until it is on.

## Why it is slow today

`runParts` walks four fixed quarters of the game front to back, each
position at 400,000 nodes. The viewed position is evaluated whenever its
turn comes, so the bar would be empty for most of the run, and the wait is
the whole game's cost on the slowest device (about 1.2 s per position per
worker on the owner's device).

## Design

### Evaluation order: nearest to the viewed move first

Replace the four fixed quarters (R-290) with a shared work queue pulled by
the same four workers. The queue is the unevaluated plies ordered by
distance from the viewed ply (the viewed ply first, then +1, -1, +2, -2,
and so on). Stepping to another move re-orders the queue; searches already
running finish, so the bar for the new position waits at most one search
(under about 1.5 s on a slow phone, about 0.4 s on a laptop).

### Same analysis on every device, without fixed parts

R-290's reason for fixed quarters was that each worker's hash history made a
result depend on which worker searched it and in what order. Send
`ucinewgame` before each search instead: every position is then searched
from a clean hash, so its result depends only on the position and the node
budget, whatever worker or order. Cost: no hash reuse between neighbouring
positions (to be measured; if the slowdown exceeds 25 percent, lower the
budget rather than bring the quarters back). `ENGINE_PARTS` stays as the
worker count; `splitIntoParts` is removed if nothing else uses it.

### The bar

- A vertical bar at the board's left edge, as tall as the board, White's fill
  from the bottom, flipped when the board is shown from Black's side.
- The fill follows win chance, not centipawns, so it does not saturate: the
  winning-chance mapping already used for labels (R-287), clamped to 2 to 98
  percent so a small sliver always shows.
- The number at the end of the bar belonging to the side ahead: `+1.4`,
  `-0.3`, `M3`, `1-0` at checkmate; draws show `0.0`.
- Until the viewed position is evaluated the bar shows a neutral state
  (half filled, no number, `aria-busy`).
- Text alternative: `role="img"` with a label such as "White is better,
  plus 1.4" through the message catalogue; the fill change is not animated
  under `prefers-reduced-motion`.
- On a phone the bar sits as a thin strip on the board's left edge, not above it.

### The toggle

- A switch "Engine" under the board, replacing the Analyse and Stop buttons.
  On: opens the workers and starts the queue. Off: stops and disposes them;
  evaluations already known stay on screen.
- Remembered in `localStorage` (`mychess.engine`), every read and write in
  try/catch; the page renders correctly without storage (off).
- A game opened with a saved analysis (R-289) shows the bar and graph at
  once from it, with the toggle off and no download; turning it on is only
  needed for a game with no saved analysis.
- The progress count ("evaluated 40 of 130") stays, beside the toggle.

### Saving

Unchanged (R-289, R-291 to R-293): saved when every position is evaluated
and the run is done. Turning the toggle off partway keeps the results in the
page only.

### Failure and unsupported browsers

Unchanged: no WebAssembly or Worker shows the unsupported message; an engine
that fails to start within 20 s fails the run (R-294) and the toggle shows
the failure with a retry.

## Rulings to amend

- R-286: analysis starts when the engine is switched on (remembered), not
  when Analyse is pressed; results arrive per position.
- R-288/R-290: no fixed quarters; a shared queue ordered by distance from
  the viewed move; each search starts from a clean hash so results stay
  device-independent; timing is stated as time to the first bar, not time
  to the whole game.
- ADR 0011 amended to match.

## Testing

- chess: the visit order by distance from a ply (ties: later ply first,
  to be confirmed), the win-chance fill, the bar's text (`+1.4`, `M3`).
- web: the pool with fake engines (queue order, re-order on step, stop and
  continue, one worker failing), the bar (orientation flip, neutral state,
  mate, label), the toggle (remembered, no worker before on, off disposes),
  the reducer unchanged.
- E2E: switch on, the bar shows before the run ends; step ahead and the bar
  updates; reload remembers the toggle.

## Out of scope

Multi-PV lines, an evaluation depth setting, analysis of an arbitrary
position the Player sets up, Coach visibility, re-running a saved analysis.
