# Per-repertoire daily new moves: design

Issue #405. Owner request and brainstorm, 2026-11-29. Amends R-142 and
R-146 through R-238 and R-239 (added to `docs/owner-rulings.md` with this
spec). Size: medium (chess, db, web; one migration).

## Problem

"New moves a day" (R-146, default 10) is one allowance shared by every
repertoire the player trains (R-142). Learning 10 moves in one repertoire
leaves nothing for the others, so a player cannot work on each repertoire
separately.

## Rulings (owner, 2026-11-29)

- **R-238:** The daily new-move limit applies to each repertoire on its own.
  Settings keeps "New moves a day" (0-50, default 10) as the player's
  default, and under it lists every repertoire the player trains (own and
  assigned, paused ones too), each with its own optional number (0-50). A
  repertoire's allowance is its own number if set, else the default; 0 means
  review only for that repertoire. Changing the default changes only the
  repertoires without their own number. A move counts against the
  repertoire whose learn pass taught it; "I know this" counts against none
  (R-147, unchanged). Session size stays one per-player setting. Amends
  R-142 and R-146.
- **R-239:** Today's hero "Learn N new moves" starts a learn session in the
  first repertoire, in R-145 order, that still has new moves left today,
  with up to that repertoire's remaining allowance; the other repertoires
  keep their own Learn in Today's list (R-221). Refines R-145 for the
  hero.

## Domain and data

### Attribution (`reviews.learned_from_repertoire_id`)

Training state is per player and move key (Q29), so a move two repertoires
share has one Review. To count a move against the repertoire that taught it,
`reviews` gains `learned_from_repertoire_id uuid null`, foreign key to
`repertoires(id) on delete set null`.

- Set when a learn result creates the Review: the result already carries
  its `repertoireId` (`review_results.repertoire_id`).
- Null for "I know this", for Reviews learned before the migration, and
  after the repertoire is deleted. A null never counts against any
  repertoire. On release day a player may get up to one extra allowance per
  repertoire; accepted.
- "Learn again" (R-147) and reconciliation (Q29) clear or keep it with the
  Review as they do `learned_at`; a re-learned move takes the new
  repertoire.
- The data export is unchanged: it carries no repertoire ids by design
  (`packages/db/src/training/export.ts`).

### Per-repertoire numbers (`repertoire_training_settings`)

New table: `player_id` (accounts, cascade), `repertoire_id` (repertoires,
cascade), `new_per_day integer not null check 0..50`, primary key
(`player_id`, `repertoire_id`). A row exists only when the player set a
number; clearing the field deletes it.

- A row for a repertoire the player no longer trains (unassigned,
  unlinked, left group) is kept but never read: every reader filters to
  the repertoires the player trains now, and a writer ignores any other
  id. Re-assigned, the repertoire gets its number back.
- Account deletion removes the rows (cascade). The data export carries no
  training settings today and stays so.

### Learned today

`learnedBetween` becomes `learnedBetweenByRepertoire(db, playerId, from,
to): Map<repertoireId, number>`, grouping by `learned_from_repertoire_id`
and leaving nulls out. The snapshot carries the map.

### Allowance (`packages/chess`)

- `QueueLimits.newPerDay` stays the player's default. `QueueInput` gains
  `newPerDayOf: ReadonlyMap<repertoireId, number>` (own numbers) and
  `learnedToday` becomes `ReadonlyMap<repertoireId, number>`.
- One function decides a repertoire's allowance left:
  `allowanceIn(day, repertoireId)` = max(0, (own number ?? default) -
  learned today in it). The training day, the learn plan, the summary line
  and Today read only this.
- The learn plan decides which new moves a session teaches, each
  repertoire within its allowance left. A key two repertoires share is
  taught once, by the first session that reaches it, and counts against
  the repertoire whose learn pass taught it (R-238): a repertoire with no
  allowance left does not hold the key back from a later one.
- Learn scope: a learn session scoped to a repertoire takes only its moves.
  An unscoped learn session takes the moves of the first repertoire in
  R-145 order with an allowance left and unlearned moves (R-239). The hero
  links to a session scoped to that repertoire, so it is titled by it
  (R-224). An unscoped review session is unchanged.
- The validation of R-62 ranges stays in the domain (`packages/domain`
  training settings): the default 0-50, each own number 0-50 or empty.

## Screens

### Settings, Training card

Under "New moves a day" (the default), a sub-list headed "Per repertoire"
with one row per repertoire the player trains, in R-145 order: the
repertoire's name (and side), then a number field (128px, as other number
fields) whose placeholder is the default and whose value is the own
number, empty when none. Paused repertoires show "Paused" after the name.
One help line: "Empty uses the default." The card's one Save saves the
default, session size, arrows and every row; a refused row marks its field
(`aria-invalid`) with the catalogue message, as the default's field does.
With no repertoires the sub-list is left out.

At 390px each row is the name on one line (truncated) and the field at the
end of the same row. No new primary button (Settings has none).

### Today

- Hero: "Learn N new moves" where N is the R-239 repertoire's allowance
  left (capped by its unlearned moves); hidden when no repertoire has any.
- Rows: each Learn shows its own repertoire's count, from the same
  function.

### Repertoire page

The summary line's learn part and "limit reached" text use the
repertoire's allowance; the limit named is the repertoire's own number or
the default. At 0 it reads "Review only: no new moves a day for this
repertoire." (R-238: 0 means review only), with the same link to the
setting.

### Text

All new text in the message catalogue: "Per repertoire", "Empty uses the
default.", the "Paused" tag (reuse the existing one if present), and the
setting's label changes to "New moves a day (default)".

## Testing

- `packages/chess`: allowance per repertoire (own number, default, 0);
  learned-today per repertoire; a shared key counts once, against the
  repertoire it was offered under; the unscoped learn session picks the
  first repertoire with an allowance left and skips one at 0 or done;
  property test: no repertoire ever gets more new moves than its allowance
  left.
- `packages/domain`: settings parse (default and rows, ranges, empty).
- `packages/db`: migration; learn result sets the column, "I know this"
  does not; deleting the repertoire nulls it; grouping by repertoire;
  per-repertoire settings upsert, clear, cascade, untrained ids ignored.
- `apps/web`: Training card rows, placeholder, save and refusal; Today
  hero and rows counts; summary line.
- E2E: a player with two repertoires learns A to its limit and B still
  offers its own; setting B to 3 offers 3.

## Acceptance

- R-238 and R-239 are in `docs/owner-rulings.md`; CONTEXT.md's training
  terms say the allowance is per repertoire.
- Each repertoire offers new moves up to its own allowance per day,
  independently of the others; the Settings list sets each repertoire's
  number; the hero learns the next repertoire only.
- Signed off at 390px and 1280px in light and dark (Settings Training card,
  Today).
- The gate passes; the E2E above passes.
