# Policy out of web - design

Issue: #450 (part of the #446 audit). Owner, 2026-12-12: no grilling
needed. No behaviour changes and no ruling changes: policy that
`apps/web` decides today gets one home in `packages/domain`; web
authenticates, loads, calls the domain and maps its answer to words,
tones and markup.

## The rulings applied

- **R-231** (with R-129, R-132): a coach progress row leads with its first
  status flag on, in the order Overdue, Paused, Done; else "Nothing to
  learn" for an empty repertoire; else "Not started" when nothing is
  started; else the share learned. The pills show in the same order.
- **R-155**: a fork has no deadline or done of its own, so a status line
  shows nothing of a forked assignment.
- **R-229, R-231**: a deadline is near from today up to three days ahead
  (`deadlineNearness`, already domain); a done or overdue assignment's
  deadline is never in the near tone, and with no deadline a done or
  overdue assignment says nothing of one.
- **R-221, R-230**: Today lists the repertoires the account trains;
  teaching material is not trained, so it is not on Today.
- **Today block** (spec of U1-M1-3): the minutes estimate is the due
  moves at `SECONDS_PER_REVIEW` each, rounded up to whole minutes.
- **#316 (security, task 4)**: a started FIDE ID search's progress can be
  polled for an hour, then the token expires.
- **R-42**: the share form; at most 100 coach ids are read from one form.
  No ruling sets the number: it is the input guard as it stands, kept.
- **My games (#434)**: 25 games a page, at most 200 pages shown. 200 pages
  of 25 are the 5,000 games a player keeps (`GAMES_PER_PLAYER_MAX`, owner
  delegated to the lead, 2026-12-01), so the cap is written as that.

## Lead decisions

- Each rule becomes one pure, exported function or constant with unit
  tests; web imports it from `@mychess/domain`.
- Web keeps the signing and checking of the FIDE search token (crypto is
  web's); only its lifetime and when it has expired move.

## Design

### domain

New `coach-status.ts`, what a coach status line and progress row say:

- `STATUS_FLAGS`, `StatusFlag`, `StatusFlags` (moved from web).
- `statusFlagsOn(status)`: the flags on, in precedence order.
- `coachStatusWord(counts, status)`: the old web `standingHeadline`, as
  the `CoachStatusWord` union (`status`, `nothing`, `notStarted`,
  `counts`).
- `liveStatus(status)`: moved from web; null for no status or a fork.
- `deadlineStatus(status, today)`: `unshown` (no deadline, done or
  overdue), `noDeadline`, or `dated` with the deadline, the days to it,
  `near` (in the due tone: near and neither done nor overdue) and
  `settled` (done or overdue).

The entry point `index.ts` was at its 400-line limit, so the coach-read
exports (coach-access, coach-attention, coach-progress, coach-player-page,
coach-view, coach-status) move to the sub-barrel `coach-reads.ts`, which
`index.ts` re-exports whole; the barrel still exports only what other
packages import (#453).

Elsewhere:

- `trainsToday(card)` in `card-order.ts`: a card with a Today row.
- `estimatedMinutes(due)` in `training.ts`.
- `FIDE_SEARCH_LIFETIME_MS`, `fideSearchExpiresAt(startedAt)` and
  `fideSearchExpired(expiresAt, now)` in `broadcast-game.ts`.
- `SHARE_COACHES_MAX` in `sharing.ts`.
- `GAMES_PAGE_SIZE`, `GAMES_PAGES_MAX` and `gamesShown(pages)` in
  `imported-game.ts`.

### web

- `app/coach/standing-headline.ts` and its test go; `players-list.tsx`,
  `progress-counts.tsx` and `group-cell.tsx` call `coachStatusWord`.
- `assignment-status-line.tsx` maps `deadlineStatus` to words and tone,
  and `statusFlagsOn` to pills; `liveStatus` callers import it from the
  domain.
- `today-page.ts` filters with `trainsToday`; `training.ts` uses
  `estimatedMinutes`; `fide-search-token.ts` uses the lifetime functions;
  `share-input.ts` uses `SHARE_COACHES_MAX`; `imported-games.ts` and
  `lib/routes.ts` use the games constants.

## Testing

Domain unit tests cover both branches and the boundaries: each flag
winning over the later ones, the counts alone with no status; fork, null
and live status; no deadline with done, overdue and neither; dated near,
far, past, done and overdue; a card with and without a row; 0, 1, 7, 8 and
15 due moves; a token at its lifetime less one millisecond and at it;
page 1 and 200. Web tests keep the mapping only (words and tones of the
status line, the token's signing and refusals, the query reading).

## Done means

Each policy above has one home in domain; web maps only; the full gate
passes.
