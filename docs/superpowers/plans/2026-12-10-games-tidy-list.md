# Games: the tidy list (option A): plan

Spec: `docs/superpowers/specs/2026-12-10-games-tidy-list-design.md`.
Issue: #484. Owner decision 2026-12-10 (option A, Opening filter by
family, stripe plus result word).

## Decisions taken while planning

- The opening family filter is SQL `trim(split_part(opening, ':', 1))`,
  which is what `openingFamily` computes; a db test holds the two together
  on names with and without a variation and with spaces around the colon.
- The family list is read as distinct opening names with counts and folded
  into families with `openingFamily`, so the rule stays in packages/chess.
- The Add menu and the filters reuse `Sheet`; no new modal primitive.
- `?from=file|paste` only picks the field to focus on Add games; nothing
  else on that page changes.
- Add games stays in the title row even with no games (the spec first had
  a second Add button in the empty state): a first Lichess sync refreshes
  the list, and a button that moved would take its open sheet with it.
- The search box has its own row on a phone; Filters sits under it.

## Tasks

1. [x] db: migration `0033_game_sync_synced_at` (`synced_at` added and
   backfilled from `updated_at`, `last_game_at` nullable);
   `markGameSynced`, `readGameSyncedAt`; `readGameSync` and the export
   skip a null cursor; `listImportedGames` filter gains `search` and
   `family`; `openingCounts(db, playerId)`. Tests.
2. [x] web server: `GamesQuery` gains `q` and `opening` (parse, path,
   tests); `myGames` passes them; `gameFamilies(account)`;
   `importFromLichess` marks the sync after any successful import;
   `lichessSyncedAt(account)`.
3. [x] web: `GamesHeader` (title, Add, tabs) used by both pages; `GamesTabs`
   replaces `GamesSwitch`; Opponents' header uses it.
4. [x] web: `AddGamesSheet` (file, paste, Lichess sync with last synced
   time or Connect Lichess); the empty state opens it; `ImportLichess`
   card removed; Add games page focuses by `from`.
5. [x] web: `GamesControls` (search form, filter sheet on a phone, inline
   selects from md, status line with Clear filters).
6. [x] web: rows: phone two-line row with stripe and word; md table with
   stretched link.
7. [x] catalogue strings; E2E `games.spec.ts`, `games-lichess.spec.ts` and
   their support helpers updated; screenshots phone and desktop, light and
   dark.
8. [x] static gate, changed packages' tests, push, CI green and deployed,
   close #484.
