# Review replays the line - design

Issue: #489. Owner request, 2026-12-12 (answers in the issue). Ruling
R-308, amending R-143's "opens at its position".

## The rulings applied

- **R-308**: when a Review item loads, the board starts from the initial
  position and plays the line's moves one after another, about 0.3 s a
  move, to the asked position, then waits. A tap or click on the board, or
  any key, jumps to the asked position. No move is taken before it is
  reached. No replay for an item chained after a right answer (R-143,
  "asked at once": the reply slides in as before), none in Learn, none
  under `prefers-reduced-motion: reduce`.
- **R-143**: everything else about the review item stands.
- **R-282**: the learn lead-in is unchanged (200 ms a move, its own rules).

## Lead decisions

- Presentation only: what is asked, graded and recorded is unchanged, so
  nothing moves to `packages/chess` or `packages/domain`. The replay lives
  in `apps/web/src/app/training`.
- The "initial position" is the line's root (`line.rootKey`): the start
  position for every line that begins there, which is every line built
  from a game. A variation rooted elsewhere has no moves before its root.
- A move asked at the root (nothing before it) has no replay.
- A repeat (R-78) is a new item loading, so it replays.
- An item that loads behind a break (R-303) replays again from the root
  when the player presses Keep going, so the replay is seen.
- While the line replays, the line so far shows the moves played so far,
  the status line says "Here is the line so far. Tap the board or press any
  key to skip." (the learn lead-in's words, plus how to skip), and the side
  to move is the asked side, so the live region does not change every move.

## Design (web)

- `line-replay.ts` (pure): `REPLAY_STEP_MS = 300`; `replayOf(view)` gives
  0 (root, no move shown) for a new item with moves before its asked one,
  else null; `replayedOn(replay, view)` the next count, null once the next
  move brings the asked position.
- `review-drill-state.ts`: `replay` in the state, set on start and on
  `released`; `advanced` steps it; `skipped` ends it; `replayedAgain`
  restarts it. `playedMoves` and the board position follow it; the frame's
  new `asks` field keeps the asked position (legal moves, side to move)
  while the board shows an earlier one; `playable` is false meanwhile.
- `use-drill.ts`: an optional `slideMs` rule, so the review's slide timer
  runs 300 ms during the replay and `MOVE_DURATION` for the reply.
- `use-line-replay.ts`: `useReducedMotion` (a `useSyncExternalStore` over
  the media query, false on the server) and `useReplaySkip`: a window
  `keydown` listener while replaying, or an immediate skip under reduced
  motion.
- `drill-shell.tsx`: `onBoardPress` (the board's square handler) and the
  break's `resume`. `review-drill.tsx` wires both and the `leadIn` status.

## Testing

- `line-replay.test.ts`: start, nothing to replay, chained, none, the
  step sequence and its end.
- `review-replay.test.tsx`: the positions at 300 ms steps in order; the
  line so far as it plays; the asked side named throughout; moves and Hint
  refused during the replay, accepted after; skip by a board press and by
  a key; no replay for a chained item; a replay for the next new item; the
  replay again after a break; none under reduced motion; Learn has none.
- `review-drill.test.tsx` runs under reduced motion (each item opens on
  its position, as before).
- E2E: `answer` and `drillToDone` (`e2e/support/training.ts`) skip a
  replay with a key, as a player may (a 30-ply backlog line would take 9 s
  a card); the Hint step and the layout's measures skip it first
  (`askHint`, `skipReplay`), as they read the asked position.

## Done means

R-308 in `docs/owner-rulings.md`, the tests above green, the static gate
and the web component tests green, the review journeys passing.
