# Live advantage bar: plan

Spec: `docs/superpowers/specs/2026-12-03-live-advantage-bar-design.md` (approved 2026-12-03).

Each task is test first.

1. **chess**: `visitOrder(count, from, skip)` (plies by distance from a ply, later ply first on ties) and `advantageFill(score)` (White's share of the bar, 2..98). Remove `splitIntoParts` (no caller left); `ENGINE_PARTS` stays as the worker count.
2. **engine**: `ucinewgame` before every search so a result depends on the position and budget only.
3. **pool**: `runParts` becomes `runQueue`: ENGINE_PARTS workers pull the next unevaluated ply nearest `focus()`.
4. **hook**: `useGameAnalysis` takes the viewed ply and passes it as `focus`.
5. **bar**: `AdvantageBar` beside the board (orientation, number, neutral state, text alternative).
6. **toggle**: `useEngineSwitch` (localStorage `mychess.engine`, try/catch) and a switch replacing the Analyse/Stop button; on starts or continues, off stops.
7. **docs**: owner-rulings R-297..R-299, ADR 0011 amendment, message catalogue.
8. **verify**: package tests, static gate.
