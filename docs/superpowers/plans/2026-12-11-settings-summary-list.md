# Settings: the summary list (option B): plan

Spec: `docs/superpowers/specs/2026-12-11-settings-summary-list-design.md`.
Issue: #485. Owner decision 2026-12-10 (option B with C's fold).

## Decisions taken while planning

- Each screen is its own App Router page under `app/settings/`; a server
  layout loads what the list shows and renders a client `SettingsPanes`,
  which reads the path to show the list alone (phone, `/settings`), the open
  screen alone (phone, elsewhere), or both (from `lg`).
- The list is rendered once, in the layout. On `/settings` the page renders
  the Training screen only from `lg` (`hidden lg:flex`), so a phone sees the
  list alone.
- Per repertoire gets its own action, `updateRepertoireLimitsAction`, which
  reads the stored settings and parses them with the form's repertoire
  fields: the domain's `parseTrainingSettings` stays the one rule, and only
  the repertoires sent are written (as today).
- The Fine-tune fold is a `<details>`: its fields stay in the form, so Save
  sends them folded or not; it is open when a refusal names one of them.
- Rows keep `?from=` with `useSearchParams`, so the list's back link returns
  to the tab Settings was opened from.
- Old `#training` and `#coaches` links are replaced on the client
  (`location.hash` is never sent to the server).
- The Lichess notice moves to the layout, above both panes.

## Tasks

1. [x] routes: `ROUTES.trainingSettings`, `ROUTES.myCoaches`, `myCoachesPath`,
   and the screens' paths (`SETTINGS_SCREENS`); a back-to-list path keeping
   `from`. Tests.
2. [x] actions: `updateRepertoireLimitsAction`; provider callbacks to
   `/settings/sign-in`. Tests.
3. [x] layout and list: `layout.tsx` (load), `settings-panes.tsx`,
   `settings-list.tsx` (rows, values, Coach mode switch, Install row),
   hash redirect. Tests.
4. [x] screens: training (pace, fold, Per repertoire row), repertoires,
   profile, sign-in, coaches, install, export, delete; each with its
   header. Loading skeleton. Tests.
5. [x] en.json: the list's labels and values, the fold, the empty
   Per repertoire line, the no-install line.
6. [x] E2E: settings, coaching, games-lichess, sharing, shell, training-learn,
   training-pace, training-per-repertoire, variation-learning follow the
   new screens.
7. [x] Screenshots: phone and desktop, light and dark.
8. [ ] Static gate, web tests, push, CI green, close #485.
