# Codebase scan: quality, architecture, security (2026-12-15)

Issue #505. A whole-tree scan (not a diff review) of `packages/*`,
`apps/web`, `infra/`, `Dockerfile` and `.github/workflows/`; `archive/` was
left out. The architecture sweep was done by the `architect` role, the
security sweep by `security-reviewer`; every finding below was checked
against the code.

Status: **applied** (in the #505 commit, or the issue named), **owner**
(needed an owner ruling), **dropped** (checked and not worth changing).
Every finding is now applied or dropped: the follow-up issues #506 to
#510 and the owner's #511 all landed on `main` by 2026-12-16.

## Automated checks

| Check | Result |
| --- | --- |
| Static gate (`node quality/gate.mjs check --static`) | pass: format, lint, typecheck, markers, deadcode, architecture |
| `pnpm audit --prod` | 3 moderate: esbuild (via `better-auth > drizzle-kit`) and `@vitest/mocker` (via `better-auth > vitest`). Not reachable at runtime: both are peer or test-utility paths better-auth never imports from the app, and neither is in the production image. No action. |
| `knip --include-entry-exports` | 4 values exported from package entry points but used only inside their package (A8). The `PERSONA_*` exports are used by E2E, outside knip's view. |
| CRAP top list | Not meaningful locally: `coverage/coverage-final.json` predated the files it scored as 0%. Highest complexity in the top 20 is 7 (limit 10). CI computes it fresh. |

## Security

No high or medium findings. No IDOR, access-rule bypass (Q26), account
takeover path or secret leak was found. Checked and sound: Better Auth
configuration (PKCE, encrypted OAuth tokens, token endpoints off, fresh
session to link, `input: false` on privileged fields), email folding and
provider joins, invite tokens (hashed, single use, `?next=` restricted),
every server action authenticating from the session and zod-parsing ids,
repositories re-checking ownership or coach access inside the write's
transaction, route handlers (rate limit, capped body, JSON content type,
constant-time cron and test secrets), integrations (`redirect: 'error'`,
byte caps, zod, regex-checked path segments), Caddy header overwrite, image
running as `node`, workflows with minimal `permissions` and SHA-pinned
actions.

| # | Severity | Finding | Status |
| --- | --- | --- | --- |
| S1 | low-medium | `.github/workflows/dependabot-automerge.yml` auto-merges patch updates of any dev dependency, then CI deploys. Some dev dependencies run in the image build (`tailwindcss`, `@tailwindcss/postcss`, `typescript`), so a hijacked patch release could reach production unreviewed. Mitigated today by the 7-day `minimumReleaseAge`, Dependabot cooldown and `onlyBuiltDependencies`. Suggested: allowlist auto-merge to test and lint tools only. | applied #511 |
| S2 | low | The CSP in `apps/web/next.config.ts` sets only `frame-ancestors`, `object-src`, `base-uri`, `form-action`; no `default-src`, `script-src` or `connect-src`. No XSS exists today (no `dangerouslySetInnerHTML`, external hrefs regex-checked), so this is defence in depth. Needs a choice between nonces (middleware, dynamic rendering) and `'unsafe-inline'`, and an E2E run with the Stockfish wasm engine. Landed first with `'unsafe-inline'` scripts, every other load and fetch limited to this site, `'wasm-unsafe-eval'` for the engine, and every E2E journey failing on a CSP violation (#509); then with a per-page nonce and `'strict-dynamic'` from `src/proxy.ts` instead of `'unsafe-inline'` (#512). | applied #509, #512 |
| S3 | low (policy) | `pnpm/action-setup` was used in `ci.yml`, `contract.yml` and `dependabot-lockfile.yml`; the organisation allows actions only from approved orgs. Replaced with `npm install -g` of the exact `packageManager` version from `package.json`, before `actions/setup-node` so its pnpm cache still works. | applied |
| S4 | info | The 3 audit advisories above are unreachable at runtime. | dropped |

## Architecture and code health

The codebase holds its rules well: no refusal thrown as an exception, server
actions authenticate, parse, call the deciding function and save, zod issue
messages are catalogue keys, no hard-coded English in TSX, no naming drift
from `docs/CONTEXT.md`, knip clean in default mode.

| # | Finding | Rule | Status |
| --- | --- | --- | --- |
| A1 | `packages/db/src/training/pace-hint.ts` used two query results raw (the week's results and `paceHintAt`). Now parsed with `weekRowsSchema` and `hintAtSchema`, like the other repositories. | Parse at the edges | applied |
| A2 | Half of the R-307 pace-suggestion rule lives in db: the 7-day window, which result kinds count as answers and that only `pass` is right (`db/src/training/pace-hint.ts`), and which settings changes restart the quiet week (`sameNumbers` in `db/src/training/settings.ts`). Move to chess as `PACE_WEEK_DAYS`, `weekDays(results, now)` and `restartsPaceWeek(before, after)`; db only selects rows. Landed as `PACE_WEEK_DAYS`, `PACE_ANSWER_KINDS`, `weekDays(answers)` (db dates each answer in the player's day) and `restartsPaceWeek`. | Rules live in domain objects | applied #506 |
| A3 | Today's due cap is applied in `apps/web/src/server/training.ts` (`Math.min(waiting, day.limits.reviews)`) although chess applies the same R-300 cap in `today-rows.ts`; `FORECAST_DAYS = 7` is declared twice in web (`server/training.ts`, `app/training/use-drill.ts`). Add a chess `todaySummary(...)` owning the cap, catch-up, hold, minutes and forecast; export the forecast length from chess. Landed as `todaySummary` in domain, not chess, as the minutes estimate, the pace of settings and the Vilnius day bounds are domain's; `FORECAST_DAYS` is exported from chess. | Rules live in domain objects | applied #507 |
| A4 | The game-outcome filter values were written by hand three times in web. Now `FILTER_OUTCOMES` / `FilterOutcome` in `packages/domain/src/game-fields.ts`, used by `lib/routes/games.ts` (then `lib/routes.ts`) and `games-controls.tsx`, like `GAME_PLAYS` and `GAME_SPEEDS`. | - | applied |
| A5 | `TrainingRepertoireEntry.coachName: string \| null` (`db/src/training/entries.ts`) forces a second "assigned entry names its coach" throw in `apps/web/src/server/training.ts` after db already throws. Make the entry a union on `kind`. Touches db construction code and several fixtures (one web test asserts that throw), and db tests need Docker. | - | applied #508 |
| A6 | `DAY_MS` / `86_400_000` was defined about eight times across chess, domain and db (and once as `24 * 60 * 60 * 1000`). All now import the one exported from `@mychess/chess`. | - | applied |
| A7 | The "Needs you today" predicate is in `apps/web/src/app/repertoires/repertoire-list.tsx`. It only reads whether chess's `todayAction` returned an action; the rule itself is already in chess. | - | dropped |
| A8 | `numberedMove`, `hasGlyph` (chess) and `CHESSCOM_CODE_MINUTES`, `chesscomAccountId` (domain) were exported from the package entry points but used only inside their package. Removed from the entry points. Unused exported *types* that name the return values of public functions (`ChesscomGamesResult` and similar) were kept: callers may need to name them. | - | applied |
| A9 | `apps/web/src/lib/routes.ts` (555 lines) holds every feature's path builders and query readers. Split by feature behind the same exports. Low value. Landed as `lib/routes/` with one module and test per feature behind `index.ts`. | - | applied #510 |
| A10 | `acceptPaceHintAction` saves a pace's numbers without `parseTrainingSettings`, unlike the deadline-raise action. Paces are fixed presets, so instead of an unreachable runtime branch a domain test now asserts every pace parses unchanged (`packages/domain/src/training.test.ts`). An `acceptPace` domain function was considered in #506 and not added, as this test covers the risk. | Parse at the edges | applied (test) |

Checked and dropped by the architect: the Chess.com username regex in both
domain and integrations (layering forbids integrations importing domain;
documented), the two capped body readers (request vs response, different
contracts), and `fetched` counted per source in account import (documented).
