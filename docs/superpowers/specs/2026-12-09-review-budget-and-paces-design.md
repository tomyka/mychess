# Training: a daily review budget and pace levels

Date: 2026-12-09. Status: draft, slice 1 approved by the owner 2026-12-09
(budget, the four paces and their numbers: R-300, R-301). Issue #480.
Builds on R-62, R-142, R-146, R-269, R-278 and ADR 0004. Mockups:
`review-budget.html` in the session artifact "Review Budget Proposal".

## Goal

A Player with a large repertoire is never asked for more reviews in a day
than they chose, from any entry point. What does not fit waits, the most
at-risk moves first, and the app says when the backlog will be caught up.
Players pick a pace (Gentle, Steady, Intensive, Full) instead of tuning
numbers.

## Why (found in the code)

- A review of one repertoire holds every due move (R-278,
  `reviewLimits(..., 'repertoire')` returns `reviews: null`); only Today's
  review is capped by the session size (R-62).
- A variation is taught whole (R-269) and FSRS fuzz is off
  (`enable_fuzz: false`, `packages/chess/src/training/schedule.ts`), so its
  moves fall due together.
- The app shows a count (`today.dueCount`) with no plan, and learning can
  start while many reviews wait.

## Decisions (owner, 2026-12-09)

1. **Daily review budget (R-300):** the player's reviews a day, 10 to 100,
   default 20, replaces the session size (R-62, R-146) and covers every
   entry point, a single repertoire included (reverses R-278). Moves over
   the budget wait; they are offered most at-risk first (lowest
   retrievability), not earliest due.
2. **Paces (R-301):** four presets that set the budget and its companions.
   Named by workload, suggested by the R-2 tiers, never a gate, every number
   editable (editing one makes the pace Custom).

   | | Gentle | Steady | Intensive | Full |
   |---|---|---|---|---|
   | Suggested for | 0-1400 | 1400-2000 | 2000+ | coaches, heavy trainers |
   | Reviews a day | 10 | 20 | 40 | 80 |
   | Break every | 5 | 10 | 10 | 20 |
   | Hold learning above | 20 waiting | 40 waiting | 80 waiting | off |
   | Variations a day | 1 | 1 | 2 | 3 |

   "Variations a day" is the R-269 setting the mockups called chapters.

## Slice 1 (this spec's build)

### Chess (packages/chess, pure)

- `packages/chess/src/training/pace.ts`: `PACES` (the table above),
  `paceOf(settings)` returning a pace name or `'custom'`, and
  `settingsOf(pace)`.
- Budget: `reviewedToday(reviews, now)` counts own-side Reviews whose
  `last_review` is within the player's day (`dayStart` to `dayEnd`; a move
  reviewed twice counts once); `budgetLeft = max(0, budget - reviewedToday)`.
- `buildQueue` takes the budget left for every scope. `reviewLimits(budget
  left, scope)` loses its `null` case; `QueueLimits.reviews` is always a
  number. Order: lowest retrievability first (ties: earliest due).
- Learning hold: `learningHeld(dueNow, hold)`: true when `hold` is not null
  and `dueNow > hold`. It stops starting a new variation; continuing the
  variation in progress is never held (it uses no allowance, R-269).
  "Learn anyway" starts one regardless, for that press only.
- Plan: `catchUpDays(waiting, budget)` = `ceil(waiting / budget)`, and
  `forecast(reviews, budget, now, days)`: per day the reviews planned
  (`min(budget, due that day + carried over)`), from the stored due dates;
  new variations are not predicted.

### Database (packages/db)

One migration, generated and reviewed (never edit one that reached `main`):

- `accounts.session_size` renamed `review_budget` (same 10-100 check and
  default 20; existing values are kept).
- `accounts.break_every integer null` (null = no breaks; 5-50 when set,
  default 10) and `accounts.learning_hold integer null` (null = off; 10-500
  when set, default 40).
- `accounts.pace text not null default 'steady'`, one of the four names or
  `custom`. An existing account becomes `steady` when its values equal that
  pace, else `custom`.
- Repositories: `settings.ts` reads and writes the new columns; the
  training snapshot carries the reviewed-today count.

### Domain (packages/domain)

`trainingSettingsSchema` gains `breakEvery`, `learningHold` and `pace`;
choosing a pace writes its numbers, editing a number sets `custom`. Issue
messages are catalogue keys.

### Web (apps/web)

- **Today:** the hero reads "N of M waiting" (N = today's share), a bar of
  today against waiting, "Caught up in about D days at B a day" (hidden at
  one day or less: "Caught up tomorrow"), and one Start review. Each
  repertoire card's Review button is its moves inside today's queue ("Review
  12"), and its "due" pill the repertoire's own total. A pace chip
  ("Pace: Steady") opens the pace picker.
- **Learning hold:** when held, the Learn button becomes a note, "Learning is
  on hold: M moves wait, new variations open again under H" with "Learn
  anyway".
- **Session breaks:** after every `break_every` reviews a break screen shows
  the count reviewed, first-try and lapses, what is left of today's budget,
  Keep going and Stop for today. A Stop is a normal session end.
- **Done screen:** "Today's review is done", the counts, "M still waiting.
  The most at-risk come first tomorrow" and the 7-day forecast.
- **Settings:** the pace picker (four options), then the numbers: Daily
  review budget, Short breaks (switch and number), Hold new variations
  (switch and number), Variations a day with the per-repertoire numbers
  (R-238). A note: "Review timing still aims for 90% recall."
- **Onboarding:** a second step, "How much do you want to train?", with the
  four paces and nothing preselected (the rating suggestion is slice 2); it
  can be skipped, which keeps Steady.
- All text through the catalogue; times in UTC, the day in the player's time
  zone (R-146).

### Rulings and docs

R-300 and R-301 (written with this spec); R-302 (learning hold), R-303
(session breaks), R-304 (plan: caught-up estimate and forecast) once this
spec is approved. R-62, R-142, R-146, R-278 are amended; CONTEXT.md gets
**Review budget**, **Pace** and **Learning hold**; ADR 0004 gets a line.

## Slice 2 (waiting for the owner)

Built (#482, R-306): a pace suggested at onboarding from the signed-in
Lichess account's rating. Built (#483, R-307): suggestions to move a pace
up or down after a week of easy or hard days, never applied automatically.
Decided 2026-12-14 (#480): FSRS fuzz on (R-316) and the deadline estimate
with a one-tap raise (R-317). The 90% target stays (R-76).

- Fuzz: `enable_fuzz: true` in `packages/chess/src/training/schedule.ts`.
  ts-fsrs seeds its fuzz from the card and review time, so a grade is
  still reproducible in tests; tests that assert exact due dates assert the
  fuzz range instead. Existing due dates are not rewritten.
- Deadline estimate (lead's choice, open to a veto): only learning is
  estimated, since reviews never end. Days to finish = the variations of
  the repertoire not yet started, divided by its chapters a day (its own
  number, else the player's default, R-269), rounded up; the variation in
  progress counts as started. Day one is today when no variation of it was
  started today, else tomorrow. The learning hold (R-302) and other
  repertoires sharing the day are not modelled. Late = the last learning
  day falls after the deadline day (Europe/Vilnius unless the player's
  zone says otherwise). Chapters a day 0 (review only) with variations left
  is late with no finish date: the message says it will not finish at this
  pace. The raise sets the repertoire's own chapters a day to the smallest
  value up to 5 that finishes in time, or 5 when none does (the message
  then shows the new, still late, estimate). The rule lives in
  `packages/chess` (training) with the deadline from the domain; the web
  shows it on the assigned repertoire's card and page.

## Testing

- chess: `reviewedToday` (day edges, a move twice), `budgetLeft`, queue
  order by retrievability and the budget cap for both scopes, `learningHeld`
  (threshold, null), `catchUpDays`, `forecast` (carry-over, empty days),
  `paceOf` and `settingsOf` round-trip, property test: the queue never
  exceeds the budget left.
- db: the migration keeps existing sizes, pace derived, constraints reject
  out-of-range values, reviewed-today count in the snapshot.
- domain: settings schema (pace writes numbers, an edit makes custom).
- web: Today hero and cards (budget share, caught-up text, hold note and
  Learn anyway), break screen, done screen, settings and onboarding forms,
  pace chip.
- E2E: a seeded player with 60 due moves sees 20 of 60, finishes, sees 40
  waiting and a forecast; Gentle breaks after 5.

## Out of scope

Lower-priority sidelines, a retention setting, coach-set paces.
