# Persona journeys without a tagged E2E test: plan

Issue: #458 (part of #446). Owner, 2026-12-12: no grilling needed.
Rule: `docs/personas/README.md` "How personas are used" 2: every journey ID
maps to at least one happy-path E2E test whose name carries the ID.

The journeys are the persona docs' M1 tables; where a step names something
the product does not have, the test covers what exists and the gap is
reported, not invented.

## ID -> test

| ID | Spec | Test | What it asserts |
|---|---|---|---|
| C-M1-2 | `apps/web/e2e/coaching.spec.ts` (tagged, extended) | `C-M1-1, C-M1-2, U1-M1-1, G-M1-1: ...` | Each player is absent from the group's players until they accept; once accepted, listed (Q2, Q34). |
| U1-M1-6 | `apps/web/e2e/assigned-note.spec.ts` (new) | `U1-M1-6: ...` | On the assigned Italian there is no Edit; a move it lacks is refused with "Make my own copy" (the fork offer). A personal note on 4.c3 saves and stays after a reload; the coach's own Italian and his page of Rokas never contain it (Q28, R-21). |
| D-M1-2 | `apps/web/e2e/catalan-import.spec.ts` (new); `apps/web/test/feature/persona-pgn-fixtures.test.ts` (tagged) | `D-M1-2: ...` | `persona-katalonu.pgn` imports with nothing skipped; the summary's counts; comments, a variation intro and the NAG glyphs show on their moves. The feature test proves the file imports whole. |
| D-M1-4 | `apps/web/e2e/forks.spec.ts` (new) | `D-M1-4: ...` | With every move of the coach's Najdorf learned (seeded), Dovydas forks it: the fork is Mastered, the fork is "Own copy" on his Today and on the coach's assignee row; 6.h3 and 6.Bc4 are added from PGN and are new (to learn); 6...Ng4 after 6.Be3 is refused (`repertoire.secondAnswer`); a later coach edit does not reach the fork. |
| D-M1-6 | `apps/web/e2e/coach-who-trains.spec.ts` (new) | `D-M1-6: ...` | Dovydas, linked to Rimantas, switches Coach mode on and invites two students: his Coach area lists the students only, his My coaches lists Rimantas only, the students' My coaches lists Dovydas, not Rimantas; Rimantas's dashboard does not list the students (Q25). |
| D-M1-7 | `apps/web/e2e/two-answers.spec.ts` (new) | `D-M1-7: ...` | Both Catalans and the 6...Ng4 Najdorf import with nothing skipped; the 8.a4 line added to "Katalonų pradžia" is listed as skipped, a second answer (`pgn.secondAnswer`), and cannot be added. Reviewing each Catalan at 7...a6 asks that repertoire's move and shows the two-answers notice naming the other; reviewing 6...Ng4 names the two coach-assigned Najdorfs (R-54). |

New fixtures (`apps/web/e2e/fixtures/`, lines copied from
`docs/personas/2000plus.md`, proven legal by `bookOf` / `importPgn`):
`naidorfas.pgn`, `naidorfas-papildymai.pgn`, `naidorfas-e6.pgn`,
`naidorfas-ng4.pgn`, `katalonu-a4.pgn`.

## Steps

1. Fixtures; prove each imports whole for its side.
2. Tag and extend C-M1-2; add U1-M1-6, D-M1-2, D-M1-4, D-M1-6, D-M1-7.
3. Run each new or changed spec on desktop-chromium, and on pixel-7 where
   tagged `@mobile`; then `node quality/gate.mjs check --static`.

## Gaps found (reported, not invented)

- D-M1-4 "fork keeps existing progress": the history is seeded in the
  database (as C-M1-5 does), not learned through the drill.
- D-M1-6: the students' starter-repertoire copies come with M2; not tested.
- D-M1-2 "completes in a few seconds": no number is ruled; the test records
  the time as an annotation only.
- C-M1-2 "until then he sees nothing of theirs": before accepting there is
  no player page to open; the test checks the player is not listed.
