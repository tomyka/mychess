# Games Section (My games and Opponents) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Opponents tab with a Games tab holding two sub-tabs, My games (PGN upload and paste, storage, list, in-app viewer) and Opponents (the existing FIDE ID search, moved to `/games/opponents`).

**Architecture:** Pure PGN reading and a game fingerprint in `packages/chess`; the Imported game rules (side, capacity, field checks) in `packages/domain`; one `imported_game` table and repository in `packages/db`; server use cases in `apps/web/src/server`; pages under `apps/web/src/app/games`. Spec: `docs/superpowers/specs/2026-12-01-games-section-design.md`. Issue: #434 (follow-ups #435, #436).

**Tech Stack:** TypeScript, chess.js, zod, Drizzle + Postgres (Testcontainers in tests), Next.js App Router, next-intl, chessground (shared `Board`), vitest, Playwright.

**Refinements to the spec found while planning (apply them, the spec is updated in Task 15):**
- `gameContentHash` becomes `gameFingerprint` in the chess package (a canonical string, pure). The db package hashes it with `node:crypto` (the chess package may not import node builtins).
- `resolveSide` reuses the existing name folding of `playerSide` (`packages/chess/src/pgn/player-side.ts`); it is exported as `sideFromNames` rather than duplicated.
- `capacityFor` becomes `roomLeft(stored)`: the repository stops at the cap itself, and a duplicate takes no room.
- A per-game size cap of 64 KiB (`GAME_PGN_MAX_BYTES`) bounds storage (5,000 games times 2 MB would otherwise be possible). A game over it is refused with `game.tooLong`.
- A game that starts from a custom position (`FEN` header) is refused with `game.customStart`; the viewer assumes the standard start.
- The opening is the `Opening` and `ECO` headers when present, else `classify(moves)`.

**Conventions to follow (from CLAUDE.md):** test first; refusals are values (`ok`, `refuse`); zod messages are catalogue keys; no user-visible string in code; no `any`, no `!`, no suppression comments; functions small (complexity <= 10); never edit gate config files. Before each commit run, from the repo root: `node quality/fix.mjs` then the changed package's tests. Commit message ends with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Push to `origin main` after each task's commit (project memory: mychess is not live, push automatically).

---

## File Structure

**Create**
- `packages/chess/src/pgn/chunks.ts` - the game-chunk splitter extracted from `import-pgn.ts`.
- `packages/chess/src/pgn/read-games.ts` (+ `.test.ts`) - `readGames`: per-game text, headers, main-line SAN.
- `packages/chess/src/pgn/game-fingerprint.ts` (+ `.test.ts`) - `gameFingerprint`.
- `packages/chess/src/pgn/game-positions.ts` (+ `.test.ts`) - `gamePositions` for the viewer.
- `packages/domain/src/game-fields.ts` (+ `.test.ts`) - shared result, outcome, text and date rules.
- `packages/domain/src/imported-game.ts` (+ `.test.ts`) - schema, `resolveSide`, `capacityFor`, `importedGameFromRead`.
- `packages/db/src/imported-game-schema.ts` - the table (drizzle-kit reads it; add to `drizzle.config.ts` is a gate-config edit and is NOT allowed, so the table goes in `packages/db/src/schema/imported-games.ts` and is exported from `schema/index.ts`).
- `packages/db/src/imported-games.ts` - repository.
- `packages/db/test/imported-games.test.ts`
- `apps/web/src/server/imported-games.ts` (+ `.test.ts`) - use cases.
- `apps/web/src/app/games/layout.tsx`, `games-switch.tsx`, `page.tsx`, `games-list.tsx`, `games-filters.tsx`, `loading.tsx`
- `apps/web/src/app/games/import/page.tsx`, `import-form.tsx`, `import-summary.tsx`, `actions.ts`
- `apps/web/src/app/games/[id]/page.tsx`, `game-viewer.tsx`, `game-actions.tsx`, `actions.ts`
- `apps/web/e2e/games.spec.ts`, `apps/web/e2e/support/games-page.ts`

**Move** `apps/web/src/app/fide/*` to `apps/web/src/app/games/opponents/*` (git mv).

**Modify** `packages/chess/src/pgn/import-pgn.ts`, `player-side.ts`, `packages/chess/src/index.ts`, `packages/domain/src/broadcast-game.ts`, `packages/domain/src/rate-limit.ts`, `packages/domain/src/index.ts`, `packages/db/src/schema/index.ts`, `packages/db/src/index.ts`, `packages/db/src/account-export.ts`, `apps/web/src/lib/routes.ts`, `apps/web/src/app/shell/nav-tabs.ts`, `nav-icons.tsx`, `apps/web/src/i18n/messages/en.json`, `apps/web/next.config.ts`, the tests and e2e helpers that name the Opponents tab, `docs/CONTEXT.md`, `docs/owner-rulings.md`, `docs/design/*`.

---

### Task 1: Chess - extract the chunk splitter and export the side matcher

**Files:**
- Create: `packages/chess/src/pgn/chunks.ts`
- Modify: `packages/chess/src/pgn/import-pgn.ts` (remove lines 93-160, import `chunks`)
- Modify: `packages/chess/src/pgn/player-side.ts`
- Modify: `packages/chess/src/index.ts`

- [ ] **Step 1: Move the splitter.** Create `packages/chess/src/pgn/chunks.ts` containing the helpers `quoteEnd`, `endOf`, `skip`, `lineEnd`, `firstContent` and `chunks` exactly as they are in `import-pgn.ts` lines 93-160, with `export function chunks` and this header:

```ts
/**
 * Splits PGN text into the pieces a game may start at: a line beginning with
 * `[` that follows movetext, outside a comment or quote. A single pass, so
 * hostile text (an unclosed comment or quote) cannot make it slow.
 */
```

In `import-pgn.ts` delete those functions and add `import { chunks } from './chunks';`.

- [ ] **Step 2: Export the side matcher.** In `player-side.ts` rename `sideIn` to an exported `sideFromNames` taking a plain list:

```ts
/** The colour one game names the player in; null for neither or both. */
export function sideFromNames(
  headers: PgnHeaders,
  names: readonly string[],
): Side | null {
  return sideIn(headers, new Set(names.map(fold).filter((n) => n !== '')));
}
```

Keep the private `sideIn` (set-based) as is; `playerSide` is unchanged.

- [ ] **Step 3: Export from the index.** In `packages/chess/src/index.ts` change `export { playerSide } from './pgn/player-side';` to `export { playerSide, sideFromNames } from './pgn/player-side';`.

- [ ] **Step 4: Add a test for `sideFromNames`.** Append to `packages/chess/src/pgn/player-side.test.ts`:

```ts
import { sideFromNames } from './player-side';

describe('sideFromNames', () => {
  it('finds the side by a name, ignoring case and spaces', () => {
    expect(sideFromNames({ White: ' Rokas ', Black: 'Ana' }, ['rokas'])).toBe(
      'white',
    );
    expect(sideFromNames({ White: 'Ana', Black: 'ROKAS' }, ['rokas'])).toBe(
      'black',
    );
  });

  it('is null for no name, both sides, or no names given', () => {
    expect(sideFromNames({ White: 'A', Black: 'B' }, ['rokas'])).toBeNull();
    expect(sideFromNames({ White: 'R', Black: 'r' }, ['r'])).toBeNull();
    expect(sideFromNames({ White: 'R', Black: 'B' }, [])).toBeNull();
  });
});
```

(If the file already imports `describe`/`it`/`expect` from vitest at the top, merge the import line instead of duplicating it.)

- [ ] **Step 5: Run.** `pnpm --filter @mychess/chess test` (or `npx vitest run --project chess` as the repo does; use the command the package's `package.json` lists). Expected: all existing import tests still PASS plus the new ones.

- [ ] **Step 6: Commit.** `git add packages/chess && git commit -m "refactor(chess): export the game chunk splitter and sideFromNames (#434)"`.

---

### Task 2: Chess - `readGames`

**Files:**
- Create: `packages/chess/src/pgn/read-games.ts`, `packages/chess/src/pgn/read-games.test.ts`
- Modify: `packages/chess/src/index.ts`

- [ ] **Step 1: Write the failing test** `read-games.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { readGames } from './read-games';

const GAME_1 = `[Event "Club"]
[White "Rokas"]
[Black "Ana"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 1-0`;

const GAME_2 = `[Event "Club"]
[White "Ana"]
[Black "Rokas"]
[Result "0-1"]

1. d4 d5 0-1`;

describe('readGames', () => {
  it('reads each game with its own text, headers and main line', () => {
    const read = readGames(`${GAME_1}\n\n${GAME_2}\n`);
    if (!read.ok) throw new Error('expected games');
    expect(read.value.skipped).toEqual([]);
    expect(read.value.games).toHaveLength(2);
    const [first, second] = read.value.games;
    expect(first?.game).toBe(1);
    expect(first?.headers['White']).toBe('Rokas');
    expect(first?.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(first?.pgn).toContain('[White "Rokas"]');
    expect(first?.pgn).not.toContain('Ana"]\n[Result "0-1"');
    expect(second?.moves).toEqual(['d4', 'd5']);
  });

  it('keeps only the main line when a game has a sideline', () => {
    const read = readGames(
      `[Event "x"]\n\n1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *`,
    );
    if (!read.ok) throw new Error('expected games');
    expect(read.value.games[0]?.moves).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('lists a game it cannot use and keeps the rest', () => {
    const read = readGames(
      `${GAME_1}\n\n[Event "bad"]\n\n1. e4 e4 *\n\n${GAME_2}`,
    );
    if (!read.ok) throw new Error('expected games');
    expect(read.value.games.map((g) => g.game)).toEqual([1, 3]);
    expect(read.value.skipped).toEqual([
      { game: 2, reason: 'pgn.illegalMove', san: 'e4' },
    ]);
  });

  it('skips a game with no moves and one from a custom position', () => {
    const read = readGames(
      `[Event "empty"]\n\n*\n\n[Event "fen"]\n[SetUp "1"]\n[FEN "8/8/8/8/8/8/4K3/4k3 w - - 0 1"]\n\n1. Kd2 *\n\n${GAME_1}`,
    );
    if (!read.ok) throw new Error('expected games');
    expect(read.value.skipped.map((s) => [s.game, s.reason])).toEqual([
      [1, 'pgn.noMoves'],
      [2, 'game.customStart'],
    ]);
    expect(read.value.games.map((g) => g.game)).toEqual([3]);
  });

  it('refuses over the upload limits and when nothing is usable', () => {
    expect(readGames('x'.repeat(2 * 1024 * 1024 + 1))).toEqual({
      ok: false,
      refusal: { reason: 'pgn.tooLarge', limit: 2 * 1024 * 1024 },
    });
    expect(readGames('[Event "x"]\n\n1. e4 e4 *')).toEqual({
      ok: false,
      refusal: { reason: 'pgn.noValidGames' },
    });
  });
});
```

- [ ] **Step 2: Run, expect FAIL** (`readGames` not defined): `npx vitest run packages/chess/src/pgn/read-games.test.ts`.

- [ ] **Step 3: Implement** `read-games.ts`:

```ts
/**
 * Reads PGN text as separate games to keep (My games, #434): each game's
 * own text, tag pairs and main-line moves. Like the repertoire import it is
 * lenient: a game that cannot be used is listed with its reason and the rest
 * are read; the text is refused only over the upload limits (R-66) or when no
 * game is usable.
 */
import { DEFAULT_POSITION, validateFen } from 'chess.js';
import { ok, refuse, type Result } from '../result';
import { chunks } from './chunks';
import type { ImportRefusal, Skipped } from './import-pgn';
import { checkLimits, PGN_LIMITS } from './limits';
import { replay, type ReplayedMove } from './replay';
import { splitGames, type PgnHeaders } from './split-games';
import { tokenize } from './tokenize';

/** A game of the text that can be kept. */
export interface ReadGame {
  /** Its 1-based number among the text's games. */
  readonly game: number;
  /** The game's own text, trimmed. */
  readonly pgn: string;
  readonly headers: PgnHeaders;
  /** The main line in SAN, sidelines left out. */
  readonly moves: readonly string[];
}

export interface ReadGames {
  readonly games: readonly ReadGame[];
  readonly skipped: readonly Skipped[];
}

type Read = Result<ReadGame, Skipped>;

const skip = (game: number, reason: 'pgn.unreadable' | 'pgn.noMoves' | 'pgn.invalidFen' | 'game.customStart'): Read => ({
  ok: false,
  refusal: { game, reason },
});

/**
 * The main line of replayed moves: from the root, the first move with each
 * parent. A sideline's first move shares its parent with the main move it
 * replaces and comes after it, so the first is always the main one.
 */
function mainLine(moves: readonly ReplayedMove[]): string[] {
  const line: string[] = [];
  let parent: number | null = null;
  for (;;) {
    const at: number = moves.findIndex((m) => m.parent === parent);
    const move = moves[at];
    if (at < 0 || move === undefined) return line;
    line.push(move.san);
    parent = at;
  }
}

const startsFromTheStandardPosition = (headers: PgnHeaders): boolean => {
  const fen = headers['FEN']?.trim();
  return fen === undefined || fen === DEFAULT_POSITION;
};

function readChunk(text: string, game: number): Read {
  const tokens = tokenize(text);
  if (!tokens.ok) return skip(game, 'pgn.unreadable');
  const raw = splitGames(tokens.value);
  const [only] = raw;
  // A chunk that holds several games has no single text to keep.
  if (raw.length !== 1 || only === undefined) return skip(game, 'pgn.unreadable');
  if (!startsFromTheStandardPosition(only.headers)) {
    return skip(game, 'game.customStart');
  }
  if (!validateFen(DEFAULT_POSITION).ok) return skip(game, 'pgn.invalidFen');
  const movetext = replay(DEFAULT_POSITION, only.body);
  if (!movetext.ok) return { ok: false, refusal: { game, ...movetext.refusal } };
  const moves = mainLine(movetext.value.moves);
  if (moves.length === 0) return skip(game, 'pgn.noMoves');
  return ok({ game, pgn: text.trim(), headers: only.headers, moves });
}

/** Reads `text`'s games; refused over the limits or with no usable game. */
export function readGames(text: string): Result<ReadGames, ImportRefusal> {
  const limits = checkLimits(text);
  if (!limits.ok) return limits;
  const pieces = chunks(text).filter((piece) => piece.trim() !== '');
  if (pieces.length > PGN_LIMITS.games) {
    return refuse('pgn.tooManyGames', { limit: PGN_LIMITS.games });
  }
  const read = pieces.map((piece, i) => readChunk(piece, i + 1));
  const games = read.flatMap((r) => (r.ok ? [r.value] : []));
  const skipped = read.flatMap((r) => (r.ok ? [] : [r.refusal]));
  if (games.length === 0) return refuse('pgn.noValidGames');
  return ok({ games, skipped });
}
```

Note: `Skipped` in `import-pgn.ts` types `reason` as `Exclude<SkipReason, 'pgn.secondAnswer'>`; extend `SkipReason` there with `| 'game.customStart'` (one line) so the type admits it. Remove the redundant `validateFen(DEFAULT_POSITION)` line if lint flags it (it is always valid); the standard position needs no check.

- [ ] **Step 4: Run, expect PASS.** Then `npx tsc --noEmit -p packages/chess` (the package's typecheck script).

- [ ] **Step 5: Export.** In `packages/chess/src/index.ts` add:

```ts
export {
  readGames,
  type ReadGame,
  type ReadGames,
} from './pgn/read-games';
```

- [ ] **Step 6: Commit.** `feat(chess): readGames reads a PGN as separate games to keep (#434)`.

---

### Task 3: Chess - `gameFingerprint` and `gamePositions`

**Files:**
- Create: `packages/chess/src/pgn/game-fingerprint.ts`, `game-fingerprint.test.ts`, `game-positions.ts`, `game-positions.test.ts`
- Modify: `packages/chess/src/index.ts`

- [ ] **Step 1: Failing tests.** `game-fingerprint.test.ts`:

```ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { gameFingerprint } from './game-fingerprint';

const game = (over: Partial<Parameters<typeof gameFingerprint>[0]> = {}) => ({
  headers: { White: 'Rokas', Black: 'Ana', Date: '2024.03.15' },
  moves: ['e4', 'e5'],
  ...over,
});

describe('gameFingerprint', () => {
  it('is the same for the same game whatever its comments or other tags', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (event, clock) => {
        expect(
          gameFingerprint(
            game({ headers: { White: 'Rokas', Black: 'Ana', Date: '2024.03.15', Event: event, TimeControl: clock } }),
          ),
        ).toBe(gameFingerprint(game()));
      }),
    );
  });

  it('ignores case and spaces in names', () => {
    expect(
      gameFingerprint(game({ headers: { White: ' ROKAS', Black: 'ana ', Date: '2024.03.15' } })),
    ).toBe(gameFingerprint(game()));
  });

  it('differs by players, date and moves', () => {
    const base = gameFingerprint(game());
    expect(gameFingerprint(game({ moves: ['d4', 'd5'] }))).not.toBe(base);
    expect(
      gameFingerprint(game({ headers: { White: 'Ana', Black: 'Rokas', Date: '2024.03.15' } })),
    ).not.toBe(base);
    expect(
      gameFingerprint(game({ headers: { White: 'Rokas', Black: 'Ana', Date: '2024.03.16' } })),
    ).not.toBe(base);
  });
});
```

`game-positions.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { gamePositions } from './game-positions';

describe('gamePositions', () => {
  it('starts at the standard position and follows every move', () => {
    const positions = gamePositions(['e4', 'e5']);
    expect(positions).toHaveLength(3);
    expect(positions[0]).toEqual({
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      san: null,
      lastMove: [],
      check: false,
    });
    expect(positions[1]?.san).toBe('e4');
    expect(positions[1]?.lastMove).toEqual(['e2', 'e4']);
    expect(positions[2]?.fen).toContain(' w KQkq e6 0 2');
  });

  it('stops at a move that is not legal', () => {
    expect(gamePositions(['e4', 'e4'])).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement.** `game-fingerprint.ts`:

```ts
/**
 * What makes two stored copies of one game the same game (#434): the
 * players (folded), the date as written and the main line. Comments, clocks,
 * the event and every other tag are not part of it, so the same game from
 * another export is a duplicate. The database hashes it.
 */
import type { PgnHeaders } from './split-games';

const fold = (name: string | undefined): string =>
  (name ?? '').normalize('NFC').trim().toLowerCase();

export function gameFingerprint(game: {
  readonly headers: PgnHeaders;
  readonly moves: readonly string[];
}): string {
  const { headers, moves } = game;
  return [
    fold(headers['White']),
    fold(headers['Black']),
    (headers['Date'] ?? '').trim(),
    moves.join(' '),
  ].join('|');
}
```

`game-positions.ts`:

```ts
/**
 * The positions of a stored game's main line, for the viewer (#434): the
 * start, then one per move with the move's squares. Stops at a move that is
 * not legal (a stored game was replayed once, so this is only a guard).
 */
import { Chess } from 'chess.js';

export interface GamePosition {
  readonly fen: string;
  /** The move that led here; null at the start. */
  readonly san: string | null;
  /** Its from and to squares; empty at the start. */
  readonly lastMove: readonly string[];
  /** Whether the side to move is in check. */
  readonly check: boolean;
}

export function gamePositions(moves: readonly string[]): GamePosition[] {
  const chess = new Chess();
  const positions: GamePosition[] = [
    { fen: chess.fen(), san: null, lastMove: [], check: false },
  ];
  for (const san of moves) {
    try {
      const played = chess.move(san);
      positions.push({
        fen: chess.fen(),
        san: played.san,
        lastMove: [played.from, played.to],
        check: chess.inCheck(),
      });
    } catch {
      return positions;
    }
  }
  return positions;
}
```

- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Export** from `index.ts`:

```ts
export { gameFingerprint } from './pgn/game-fingerprint';
export { gamePositions, type GamePosition } from './pgn/game-positions';
```

- [ ] **Step 6: Commit.** `feat(chess): game fingerprint and positions for My games (#434)`.

---

### Task 4: Domain - shared game field rules

**Files:**
- Create: `packages/domain/src/game-fields.ts`, `game-fields.test.ts`
- Modify: `packages/domain/src/broadcast-game.ts`

- [ ] **Step 1: Failing test** `game-fields.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  calendarDate,
  GAME_RESULTS,
  outcomeFor,
  singleLineText,
} from './game-fields';

describe('outcomeFor', () => {
  it.each([
    ['1-0', 'white', 'win'],
    ['1-0', 'black', 'loss'],
    ['0-1', 'white', 'loss'],
    ['0-1', 'black', 'win'],
    ['1/2-1/2', 'white', 'draw'],
    ['*', 'black', 'unknown'],
  ] as const)('%s for %s is %s', (result, side, outcome) => {
    expect(outcomeFor(result, side)).toBe(outcome);
  });

  it('knows the four results', () => {
    expect(GAME_RESULTS).toEqual(['1-0', '0-1', '1/2-1/2', '*']);
  });
});

describe('singleLineText', () => {
  const text = singleLineText(5, 'bad');
  it('trims, and refuses blank, long, control and bidi text', () => {
    expect(text.parse('  Ana ')).toBe('Ana');
    for (const bad of ['', '   ', 'abcdef', 'a\nb', 'a‮b', 'a​b']) {
      const parsed = text.safeParse(bad);
      expect(parsed.success).toBe(false);
      if (!parsed.success) expect(parsed.error.issues[0]?.message).toBe('bad');
    }
  });
});

describe('calendarDate', () => {
  const date = calendarDate('bad');
  it('accepts a real day only', () => {
    expect(date.parse('2024-02-29')).toBe('2024-02-29');
    expect(z.safeParse(date, '2023-02-29').success).toBe(false);
    expect(z.safeParse(date, '2024-2-9').success).toBe(false);
  });
});
```

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement** `game-fields.ts`, moving the definitions out of `broadcast-game.ts` (lines 5-44, 68-86):

```ts
// What every kind of stored game checks the same way (Broadcast games and
// Imported games): the four PGN results, a result seen from a side, a
// single-line text and a calendar date. Issue messages are message-catalogue
// keys the caller names.
import type { Side } from '@mychess/chess';
import { z } from 'zod';

/** The PGN game results. */
export const GAME_RESULTS = ['1-0', '0-1', '1/2-1/2', '*'] as const;

export type GameResult = (typeof GAME_RESULTS)[number];

/** A game's result from one player's side; `unknown` for an unfinished `*`. */
export type PlayerOutcome = 'win' | 'draw' | 'loss' | 'unknown';

const WHITE_OUTCOME: Readonly<Record<GameResult, PlayerOutcome>> = {
  '1-0': 'win',
  '0-1': 'loss',
  '1/2-1/2': 'draw',
  '*': 'unknown',
};

const BLACK_OUTCOME: Readonly<Record<GameResult, PlayerOutcome>> = {
  '1-0': 'loss',
  '0-1': 'win',
  '1/2-1/2': 'draw',
  '*': 'unknown',
};

/** `result` as the player on `side` sees it. */
export const outcomeFor = (result: GameResult, side: Side): PlayerOutcome =>
  side === 'white' ? WHITE_OUTCOME[result] : BLACK_OUTCOME[result];

/**
 * A C0 or C1 control character (a line break included) or a format
 * character: bidi controls and zero-width characters, which can make a name
 * show reversed or spoofed (#346). The integrations strip the same set.
 */
const CONTROL_CHARACTER = /[\p{Cc}\p{Cf}]/u;

/** A trimmed, single-line text of 1 to `max` characters, refused with `issue`. */
export const singleLineText = (max: number, issue: string) =>
  z
    .string()
    .trim()
    .min(1, issue)
    .max(max, issue)
    .refine((text) => !CONTROL_CHARACTER.test(text), issue);

/** Whether `text` (`YYYY-MM-DD`) names a day of the calendar. */
function isCalendarDate(text: string): boolean {
  const day = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text);
}

/** A `YYYY-MM-DD` day of the calendar, refused with `issue`. */
export const calendarDate = (issue: string) =>
  z
    .string()
    .regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, issue)
    .refine(isCalendarDate, issue);
```

- [ ] **Step 4: Use it in `broadcast-game.ts`.** Replace its local definitions: delete `BROADCAST_RESULTS`'s literal, `BroadcastResult`, `PlayerOutcome`, `WHITE_OUTCOME`, `BLACK_OUTCOME`, `CONTROL_CHARACTER`, `broadcastText`'s body, `isCalendarDate`, `calendarDate`; add

```ts
import {
  calendarDate,
  GAME_RESULTS,
  outcomeFor,
  singleLineText,
  type GameResult,
  type PlayerOutcome,
} from './game-fields';

export const BROADCAST_RESULTS = GAME_RESULTS;
type BroadcastResult = GameResult;
const broadcastText = singleLineText(BROADCAST_TEXT_MAX, BROADCAST_GAME_ISSUE);
const broadcastDate = calendarDate(BROADCAST_GAME_ISSUE);
```

use `broadcastDate.nullable()` where `calendarDate.nullable()` was, and in `gameForPlayer` replace the two `*_OUTCOME[game.result]` lookups with `outcomeFor(game.result, 'white')` and `outcomeFor(game.result, 'black')`. `BROADCAST_TEXT_MAX` must be declared before `broadcastText` (it already is).

- [ ] **Step 5: Run the whole domain suite** (`broadcast-game.test.ts` must pass unchanged): `npx vitest run packages/domain`. Expected PASS; then `tsc --noEmit -p packages/domain`.
- [ ] **Step 6: Commit.** `refactor(domain): share the game result, text and date rules (#434)`.

---

### Task 5: Domain - Imported game rules

**Files:**
- Create: `packages/domain/src/imported-game.ts`, `imported-game.test.ts`
- Modify: `packages/domain/src/rate-limit.ts`, `packages/domain/src/index.ts`

- [ ] **Step 1: Failing test** `imported-game.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  GAMES_PER_PLAYER_MAX,
  GAME_PGN_MAX_BYTES,
  importedGameFromRead,
  resolveSide,
  importedGameSchema,
  roomLeft,
} from './imported-game';

const read = {
  game: 1,
  pgn: '[White "Rokas"]\n\n1. e4 e5 *',
  headers: {
    White: 'Rokas',
    Black: 'Ana',
    Result: '1-0',
    Date: '2024.03.15',
    Event: 'Club',
    ECO: 'C20',
    Opening: "King's Pawn Game",
  },
  moves: ['e4', 'e5'],
};

describe('resolveSide', () => {
  it('uses the choice when it is a side', () => {
    expect(resolveSide(read.headers, 'black', [])).toEqual({
      ok: true,
      value: 'black',
    });
  });
  it('matches the names for auto, and refuses when none matches', () => {
    expect(resolveSide(read.headers, 'auto', ['rokas'])).toEqual({
      ok: true,
      value: 'white',
    });
    expect(resolveSide(read.headers, 'auto', ['someone'])).toEqual({
      ok: false,
      refusal: { reason: 'game.sideUnknown' },
    });
  });
});

describe('roomLeft', () => {
  it('is what is left under the cap', () => {
    expect(roomLeft(10)).toBe(GAMES_PER_PLAYER_MAX - 10);
    expect(roomLeft(GAMES_PER_PLAYER_MAX - 2)).toBe(2);
  });
  it('is never negative', () => {
    expect(roomLeft(GAMES_PER_PLAYER_MAX)).toBe(0);
    expect(roomLeft(GAMES_PER_PLAYER_MAX + 3)).toBe(0);
  });
  it('caps at 5,000', () => {
    expect(GAMES_PER_PLAYER_MAX).toBe(5000);
  });
});

describe('importedGameFromRead', () => {
  it('builds the stored fields from the headers', () => {
    const game = importedGameFromRead(read, 'white', 'pgn');
    expect(game).toEqual({
      ok: true,
      value: {
        source: 'pgn',
        sourceGameId: null,
        pgn: read.pgn,
        white: 'Rokas',
        black: 'Ana',
        result: '1-0',
        playedOn: '2024-03-15',
        event: 'Club',
        eco: 'C20',
        opening: "King's Pawn Game",
        side: 'white',
      },
    });
  });

  it('falls back for missing or partial headers', () => {
    const game = importedGameFromRead(
      { ...read, headers: { Date: '2024.??.??' }, moves: ['e4', 'e5'] },
      'black',
      'pgn',
    );
    if (!game.ok) throw new Error('expected a game');
    expect(game.value.white).toBe('?');
    expect(game.value.result).toBe('*');
    expect(game.value.playedOn).toBeNull();
    expect(game.value.event).toBe('?');
    expect(game.value.opening).toBe("King's Pawn Game");
    expect(game.value.eco).toBe('C20');
  });

  it('refuses a game over the size cap and text with control characters', () => {
    const big = { ...read, pgn: 'x'.repeat(GAME_PGN_MAX_BYTES + 1) };
    expect(importedGameFromRead(big, 'white', 'pgn')).toEqual({
      ok: false,
      refusal: { reason: 'game.tooLong' },
    });
    const bad = { ...read, headers: { ...read.headers, White: 'a‮b' } };
    expect(importedGameFromRead(bad, 'white', 'pgn')).toEqual({
      ok: false,
      refusal: { reason: 'game.invalid' },
    });
  });

  it('is what the schema accepts', () => {
    const game = importedGameFromRead(read, 'white', 'pgn');
    if (!game.ok) throw new Error('expected a game');
    expect(importedGameSchema.safeParse(game.value).success).toBe(true);
  });
});
```

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement** `imported-game.ts`:

```ts
/**
 * An Imported game (docs/CONTEXT.md, #434): a real game of a player, stored
 * as its own PGN with the fields the list filters on. One kind whatever the
 * source (an uploaded or pasted PGN now, a Lichess or Chess.com account
 * later). The player's side is kept with it.
 */
import {
  classify,
  sideFromNames,
  SIDES,
  type ReadGame,
  type Side,
} from '@mychess/chess';
import { z } from 'zod';
import {
  calendarDate,
  GAME_RESULTS,
  singleLineText,
  type GameResult,
} from './game-fields';
import { refuse, ok, type Result } from './result-reexport';

export const GAME_SOURCES = ['pgn', 'lichess', 'chesscom'] as const;
export type GameSource = (typeof GAME_SOURCES)[number];

/** Most games a player keeps (owner delegated to the lead, 2026-12-01). */
export const GAMES_PER_PLAYER_MAX = 5_000;

/** The largest PGN one stored game may have, in bytes. */
export const GAME_PGN_MAX_BYTES = 64 * 1024;

/** The most characters a name, event, ECO or opening keeps. */
export const GAME_TEXT_MAX = 200;

export const GAME_ISSUE = 'game.invalid';

const text = singleLineText(GAME_TEXT_MAX, GAME_ISSUE);

/** A game as stored, without its owner, id or time. */
export const importedGameSchema = z.object({
  source: z.enum(GAME_SOURCES),
  sourceGameId: z.string().min(1).max(64).nullable(),
  pgn: z
    .string()
    .min(1, GAME_ISSUE)
    .refine(
      (pgn) => new TextEncoder().encode(pgn).length <= GAME_PGN_MAX_BYTES,
      'game.tooLong',
    ),
  white: text,
  black: text,
  result: z.enum(GAME_RESULTS, GAME_ISSUE),
  playedOn: calendarDate(GAME_ISSUE).nullable(),
  event: text,
  eco: text.nullable(),
  opening: text.nullable(),
  side: z.enum(SIDES),
});

export type ImportedGameInput = z.input<typeof importedGameSchema>;
export type ImportedGameValue = z.infer<typeof importedGameSchema>;

/** The side an upload names: a side, or `auto` to match the player's names. */
export type SideChoice = Side | 'auto';

/** Why a game is not stored; each is a message-catalogue key. */
export type GameRefusal =
  | { readonly reason: 'game.sideUnknown' }
  | { readonly reason: 'game.invalid' }
  | { readonly reason: 'game.tooLong' };

/**
 * The player's side in a game: the choice when it is a side, else the side
 * the player's `names` take in the White and Black tags; refused when they
 * name neither or both.
 */
export function resolveSide(
  headers: Readonly<Record<string, string>>,
  choice: SideChoice,
  names: readonly string[],
): Result<Side, { readonly reason: 'game.sideUnknown' }> {
  if (choice !== 'auto') return ok(choice);
  const found = sideFromNames(headers, names);
  return found === null ? refuse('game.sideUnknown') : ok(found);
}

/** How many more games a player with `stored` games may keep. */
export const roomLeft = (stored: number): number =>
  Math.max(0, GAMES_PER_PLAYER_MAX - stored);

/** A PGN `Date` tag (`2024.03.15`) as `YYYY-MM-DD`; null when partial or absent. */
function dayOf(date: string | undefined): string | null {
  const match = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(date?.trim() ?? '');
  return match === null ? null : `${match[1] ?? ''}-${match[2] ?? ''}-${match[3] ?? ''}`;
}

const resultOf = (tag: string | undefined): GameResult =>
  GAME_RESULTS.find((r) => r === tag?.trim()) ?? '*';

const present = (tag: string | undefined): string | null => {
  const value = tag?.trim();
  return value === undefined || value === '' || value === '?' ? null : value;
};

/** The opening: the game's own tags, else the table's name for its moves. */
function openingOf(game: ReadGame): { eco: string | null; opening: string | null } {
  const eco = present(game.headers['ECO']);
  const opening = present(game.headers['Opening']);
  if (eco !== null || opening !== null) return { eco, opening };
  const named = classify(game.moves);
  return { eco: named?.code ?? null, opening: named?.name ?? null };
}

/**
 * The stored game for a game read from a PGN, as played from `side`; refused
 * when a field fails the schema (`game.invalid`) or the PGN is over the cap
 * (`game.tooLong`).
 */
export function importedGameFromRead(
  game: ReadGame,
  side: Side,
  source: GameSource,
): Result<ImportedGameValue, GameRefusal> {
  const { headers } = game;
  const candidate: ImportedGameInput = {
    source,
    sourceGameId: null,
    pgn: game.pgn,
    white: present(headers['White']) ?? '?',
    black: present(headers['Black']) ?? '?',
    result: resultOf(headers['Result']),
    playedOn: dayOf(headers['Date']),
    event: present(headers['Event']) ?? '?',
    ...openingOf(game),
    side,
  };
  const parsed = importedGameSchema.safeParse(candidate);
  if (parsed.success) return ok(parsed.data);
  const tooLong = parsed.error.issues.some((i) => i.message === 'game.tooLong');
  return tooLong ? refuse('game.tooLong') : refuse('game.invalid');
}
```

Fix the import: domain already exports `ok`, `refuse`, `Result` from `@mychess/chess` (index line 218). In this file use `import { classify, ok, refuse, sideFromNames, SIDES, type ReadGame, type Result, type Side } from '@mychess/chess';` and delete the `./result-reexport` line. Confirm `SIDES` is exported by chess (`import-preview.ts` imports it from `@mychess/chess`, so it is).

- [ ] **Step 4: Rate limit.** In `packages/domain/src/rate-limit.ts` add after `IMPORT_PREVIEW_RATE_LIMIT`:

```ts
/** An account adds games to My games at most ten times a minute (#434). */
export const GAMES_ADD_RATE_LIMIT = {
  windowMs: 60_000,
  max: 10,
  reason: 'games.tooManyUploads',
} as const satisfies RateRule;

/** The counter of an account's game uploads (#434). */
export const gamesAddRateKey = (accountId: string): string =>
  `games-add:${accountId}`;
```

and a case in `rate-limit.test.ts` next to the import ones:

```ts
it('limits game uploads to ten a minute per account', () => {
  expect(GAMES_ADD_RATE_LIMIT).toEqual({ windowMs: 60_000, max: 10, reason: 'games.tooManyUploads' });
  expect(gamesAddRateKey('a')).toBe('games-add:a');
  expect(gamesAddRateKey('b')).not.toBe(gamesAddRateKey('a'));
  expect(gamesAddRateKey('a')).not.toBe(importRateKey('a'));
});
```

- [ ] **Step 5: Export** from `packages/domain/src/index.ts` (beside the broadcast-game and rate-limit exports):

```ts
export {
  GAME_ISSUE,
  GAME_PGN_MAX_BYTES,
  GAME_SOURCES,
  GAME_TEXT_MAX,
  GAMES_PER_PLAYER_MAX,
  importedGameFromRead,
  importedGameSchema,
  resolveSide,
  roomLeft,
  type GameRefusal,
  type GameSource,
  type ImportedGameValue,
  type SideChoice,
} from './imported-game';
export { outcomeFor, GAME_RESULTS, type GameResult, type PlayerOutcome } from './game-fields';
```

and add `GAMES_ADD_RATE_LIMIT, gamesAddRateKey` to the existing rate-limit export list.

- [ ] **Step 6: Run** `npx vitest run packages/domain` and `tsc --noEmit -p packages/domain`. PASS.
- [ ] **Step 7: Commit.** `feat(domain): Imported game rules, side, capacity and upload rate limit (#434)`.

---

### Task 6: DB - the `imported_games` table and migration

**Files:**
- Create: `packages/db/src/schema/imported-games.ts`
- Modify: `packages/db/src/schema/index.ts`
- Generated: `packages/db/migrations/0028_*.sql` and `meta/`

- [ ] **Step 1: Write the schema** `packages/db/src/schema/imported-games.ts`:

```ts
// A player's own games (#434): the Imported game of docs/CONTEXT.md. Private
// to the player in this slice; the coach's view (R-39, R-48) comes with the
// Deviation slice.
import {
  GAME_RESULTS,
  GAME_SOURCES,
  GAME_TEXT_MAX,
} from '@mychess/domain';
import { SIDES } from '@mychess/chess';
import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, oneOf } from '../schema-columns';
import { accounts } from './accounts';

export const importedGames = pgTable(
  'imported_games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    playerAccountId: text('player_account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    source: text('source', { enum: GAME_SOURCES }).notNull(),
    /** The source's id for the game; null for an uploaded or pasted PGN. */
    sourceGameId: text('source_game_id'),
    /** sha256 of the game's fingerprint (chess gameFingerprint), hex. */
    contentHash: text('content_hash').notNull(),
    pgn: text('pgn').notNull(),
    white: text('white').notNull(),
    black: text('black').notNull(),
    result: text('result', { enum: GAME_RESULTS }).notNull(),
    playedOn: date('played_on', { mode: 'string' }),
    event: text('event').notNull(),
    eco: text('eco'),
    opening: text('opening'),
    side: text('side', { enum: SIDES }).notNull(),
    createdAt: at('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('imported_games_player_hash_idx').on(
      t.playerAccountId,
      t.contentHash,
    ),
    uniqueIndex('imported_games_player_source_idx')
      .on(t.playerAccountId, t.source, t.sourceGameId)
      .where(sql`${t.sourceGameId} is not null`),
    index('imported_games_player_day_idx').on(
      t.playerAccountId,
      sql`${t.playedOn} desc nulls last`,
      t.createdAt,
    ),
    check('imported_games_source_check', oneOf(t.source, GAME_SOURCES)),
    check('imported_games_result_check', oneOf(t.result, GAME_RESULTS)),
    check('imported_games_side_check', oneOf(t.side, SIDES)),
    check(
      'imported_games_text_check',
      sql`char_length(${t.white}) between 1 and ${sql.raw(String(GAME_TEXT_MAX))} and char_length(${t.black}) between 1 and ${sql.raw(String(GAME_TEXT_MAX))} and char_length(${t.event}) between 1 and ${sql.raw(String(GAME_TEXT_MAX))}`,
    ),
  ],
);
```

Add `GAME_TEXT_MAX` to the domain's `imported-game` exports in `index.ts` if Task 5 did not (it is `export const` there; add it to the export list).

- [ ] **Step 2: Export the table.** In `packages/db/src/schema/index.ts` add `export * from './imported-games';`.

- [ ] **Step 3: Generate the migration.** `cd packages/db && pnpm db:generate`. Expected: a new `migrations/0028_<name>.sql` creating `imported_games` with the indexes and checks. Review it: the unique index on `(player_account_id, content_hash)`, the partial unique one, the desc index, the four checks, the cascade foreign key. Do not hand-edit if it is right; if drizzle names it randomly that is fine.

- [ ] **Step 4: Schema test.** Add to `packages/db/test/schema.test.ts` (follow the file's existing helper for listing tables/constraints; if it queries `information_schema`, add a case) or create `packages/db/test/imported-games-schema.test.ts`:

```ts
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { useTestDatabase } from '../src/testing';

describe('imported_games schema', () => {
  const database = useTestDatabase();

  it('has the table with its unique indexes', async () => {
    const { db } = database();
    const rows = await db.execute(
      sql`select indexname from pg_indexes where tablename = 'imported_games'`,
    );
    const names = rows.rows.map((r) => String(r['indexname']));
    expect(names).toEqual(
      expect.arrayContaining([
        'imported_games_player_hash_idx',
        'imported_games_player_source_idx',
        'imported_games_player_day_idx',
      ]),
    );
  });
});
```

(Use the same `useTestDatabase()` call shape the neighbouring tests use; read `packages/db/test/schema.test.ts` first and copy its setup lines exactly.)

- [ ] **Step 5: Run** `cd packages/db && npx vitest run test/imported-games-schema.test.ts` (Docker needed). PASS.
- [ ] **Step 6: Commit** schema, migration (including `meta/`), test: `feat(db): imported_games table (#434)`.

---

### Task 7: DB - repository

**Files:**
- Create: `packages/db/src/imported-games.ts`, `packages/db/test/imported-games.test.ts`
- Modify: `packages/db/src/index.ts`

Interface:

```ts
export interface StoredGame { id: string; source: GameSource; white: string; black: string; result: GameResult; playedOn: string | null; event: string; eco: string | null; opening: string | null; side: Side; createdAt: Date }
export interface GameFilter { side: Side | null; outcome: PlayerOutcome | null }   // outcome from the player's side
export interface AddedGames { added: number; duplicates: number; notStored: number }
addImportedGames(db, playerId, games: {value: ImportedGameValue; fingerprint: string}[], now): Promise<AddedGames>
listImportedGames(db, playerId, filter, page: {offset: number; limit: number}): Promise<{games: StoredGame[]; total: number}>
getImportedGame(db, playerId, id): Promise<(StoredGame & {pgn: string}) | undefined>
setImportedGameSide(db, playerId, id, side, ): Promise<boolean>
deleteImportedGame(db, playerId, id): Promise<boolean>
countImportedGames(db, playerId): Promise<number>
```

- [ ] **Step 1: Failing tests** `packages/db/test/imported-games.test.ts` (copy the account-insert setup from `personal-notes.test.ts`: read its first 40 lines and reuse `signedUpAccount`). Cases, each with real assertions:

```ts
// Setup: insert accounts 'p1' and 'p2' with signedUpAccount, as personal-notes.test.ts does.
const game = (n: number, over = {}) => ({
  value: { source: 'pgn' as const, sourceGameId: null, pgn: `1. e4 *${n}`, white: 'Rokas', black: `Opp ${n}`, result: '1-0' as const, playedOn: `2024-01-${String(n).padStart(2, '0')}`, event: 'Club', eco: null, opening: null, side: 'white' as const, ...over },
  fingerprint: `fp-${n}`,
});

it('adds games and counts a repeat as a duplicate', async () => {
  expect(await addImportedGames(db, 'p1', [game(1), game(2)], NOW)).toEqual({ added: 2, duplicates: 0, notStored: 0 });
  expect(await addImportedGames(db, 'p1', [game(2), game(3)], NOW)).toEqual({ added: 1, duplicates: 1, notStored: 0 });
  expect(await countImportedGames(db, 'p1')).toBe(3);
});

it('keeps two players\' copies of one game apart', async () => {
  await addImportedGames(db, 'p1', [game(1)], NOW);
  expect(await addImportedGames(db, 'p2', [game(1)], NOW)).toMatchObject({ added: 1 });
});

/** Fills a player's games up to `count` with throwaway rows, in one insert. */
async function seed(db: Db, playerId: string, count: number): Promise<void> {
  await db.insert(importedGames).values(
    Array.from({ length: count }, (_, i) => ({
      playerAccountId: playerId,
      source: 'pgn' as const,
      contentHash: `seed-${playerId}-${String(i)}`,
      pgn: '1. e4 *',
      white: 'W',
      black: 'B',
      result: '*' as const,
      event: 'E',
      side: 'white' as const,
      createdAt: NOW,
    })),
  );
}

it('stores what fits under the cap, in order, and reports the rest', async () => {
  await seed(db, 'p1', GAMES_PER_PLAYER_MAX - 2);
  const five = [1, 2, 3, 4, 5].map((n) => game(n));
  expect(await addImportedGames(db, 'p1', five, NOW)).toEqual({
    added: 2,
    duplicates: 0,
    notStored: 3,
  });
  expect(await countImportedGames(db, 'p1')).toBe(GAMES_PER_PLAYER_MAX);
  const stored = await listImportedGames(db, 'p1', { side: null, outcome: null }, { offset: 0, limit: 5 });
  expect(stored.games.map((g) => g.black).toSorted()).toEqual(
    expect.arrayContaining(['Opp 1', 'Opp 2']),
  );
});

it('does not count a duplicate against the cap', async () => {
  await seed(db, 'p1', GAMES_PER_PLAYER_MAX - 2);
  await addImportedGames(db, 'p1', [game(1)], NOW);
  expect(await addImportedGames(db, 'p1', [game(1), game(2), game(3)], NOW)).toEqual({
    added: 1,
    duplicates: 1,
    notStored: 1,
  });
});

it('never exceeds the cap when two uploads race', async () => {
  await seed(db, 'p1', GAMES_PER_PLAYER_MAX - 1);
  const [a, b] = await Promise.all([
    addImportedGames(db, 'p1', [game(1)], NOW),
    addImportedGames(db, 'p1', [game(2)], NOW),
  ]);
  expect((a?.added ?? 0) + (b?.added ?? 0)).toBe(1);
  expect(await countImportedGames(db, 'p1')).toBe(GAMES_PER_PLAYER_MAX);
});

it('lists newest first with undated last, filtered by side and outcome, paged', async () => {
  await addImportedGames(
    db,
    'p1',
    [
      game(1),
      game(2, { result: '0-1' }),
      game(3, { side: 'black', result: '0-1' }),
      game(4, { playedOn: null }),
    ],
    NOW,
  );
  const all = { side: null, outcome: null } as const;
  const everything = await listImportedGames(db, 'p1', all, { offset: 0, limit: 10 });
  expect(everything.total).toBe(4);
  expect(everything.games.map((g) => g.black)).toEqual(['Opp 3', 'Opp 2', 'Opp 1', 'Opp 4']);
  const asBlack = await listImportedGames(db, 'p1', { side: 'black', outcome: null }, { offset: 0, limit: 10 });
  expect(asBlack.games.map((g) => g.black)).toEqual(['Opp 3']);
  const wins = await listImportedGames(db, 'p1', { side: null, outcome: 'win' }, { offset: 0, limit: 10 });
  expect(wins.games.map((g) => g.black)).toEqual(['Opp 3', 'Opp 1']);
  const losses = await listImportedGames(db, 'p1', { side: null, outcome: 'loss' }, { offset: 0, limit: 10 });
  expect(losses.games.map((g) => g.black)).toEqual(['Opp 2']);
  const second = await listImportedGames(db, 'p1', all, { offset: 1, limit: 2 });
  expect(second.games.map((g) => g.black)).toEqual(['Opp 2', 'Opp 1']);
  expect(second.total).toBe(4);
});

it("reads, flips the side of and deletes only the player's own game", async () => {
  await addImportedGames(db, 'p1', [game(1)], NOW);
  const { games } = await listImportedGames(db, 'p1', { side: null, outcome: null }, { offset: 0, limit: 1 });
  const id = games[0]?.id ?? '';
  expect(await getImportedGame(db, 'p2', id)).toBeUndefined();
  expect(await setImportedGameSide(db, 'p2', id, 'black')).toBe(false);
  expect(await deleteImportedGame(db, 'p2', id)).toBe(false);
  expect((await getImportedGame(db, 'p1', id))?.pgn).toBe('1. e4 *1');
  expect(await setImportedGameSide(db, 'p1', id, 'black')).toBe(true);
  expect((await getImportedGame(db, 'p1', id))?.side).toBe('black');
  expect(await deleteImportedGame(db, 'p1', id)).toBe(true);
  expect(await getImportedGame(db, 'p1', id)).toBeUndefined();
});

it('treats a malformed id as no game', async () => {
  expect(await getImportedGame(db, 'p1', 'not-a-uuid')).toBeUndefined();
  expect(await setImportedGameSide(db, 'p1', 'not-a-uuid', 'black')).toBe(false);
  expect(await deleteImportedGame(db, 'p1', 'not-a-uuid')).toBe(false);
});

it('is removed with the account', async () => {
  await addImportedGames(db, 'p1', [game(1), game(2)], NOW);
  await db.delete(accounts).where(eq(accounts.id, 'p1'));
  expect(await countImportedGames(db, 'p1')).toBe(0);
});
```

Imports for the test file: `GAMES_PER_PLAYER_MAX` from `@mychess/domain`; `accounts`, `importedGames` from `../src/schema`; `eq` from `drizzle-orm`; the repository functions from `../src/imported-games`; `Db` from `../src/client`. `NOW` is a fixed `new Date('2026-12-01T10:00:00Z')`. `db` comes from the `useTestDatabase` setup copied from `personal-notes.test.ts`, which also inserts accounts `p1` and `p2` in a `beforeEach` with `signedUpAccount`. The tests with `Promise.all` need a connection pool of at least two, which `connect` provides.

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement** `packages/db/src/imported-games.ts`:

```ts
/**
 * Imported games (#434), the player's own, private to them. Every function
 * is scoped to `playerId`: the session account, never a value from a form
 * (CLAUDE.md, Q26). A malformed id names nothing (isUuid).
 */
import { createHash } from 'node:crypto';
import type { Side } from '@mychess/chess';
import {
  capacityFor,
  type GameResult,
  type GameSource,
  type ImportedGameValue,
  type PlayerOutcome,
} from '@mychess/domain';
import { and, count, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { Executor } from './client';
import { isUuid } from './ids';
import { importedGames } from './schema';

export interface StoredGame {
  readonly id: string;
  readonly source: GameSource;
  readonly white: string;
  readonly black: string;
  readonly result: GameResult;
  readonly playedOn: string | null;
  readonly event: string;
  readonly eco: string | null;
  readonly opening: string | null;
  readonly side: Side;
  readonly createdAt: Date;
}

export interface GameFilter {
  readonly side: Side | null;
  /** The result as the player's side sees it. */
  readonly outcome: PlayerOutcome | null;
}

export interface AddedGames {
  readonly added: number;
  readonly duplicates: number;
  /** Games the cap left out. */
  readonly notStored: number;
}

const sha256 = (text: string): string =>
  createHash('sha256').update(text).digest('hex');

const columns = {
  id: importedGames.id,
  source: importedGames.source,
  white: importedGames.white,
  black: importedGames.black,
  result: importedGames.result,
  playedOn: importedGames.playedOn,
  event: importedGames.event,
  eco: importedGames.eco,
  opening: importedGames.opening,
  side: importedGames.side,
  createdAt: importedGames.createdAt,
};

const ownedBy = (playerId: string): SQL =>
  eq(importedGames.playerAccountId, playerId);

/** Locks the player's account row so two uploads count and insert one after the other. */
async function lockPlayer(tx: Executor, playerId: string): Promise<void> {
  await tx.execute(
    sql`select 1 from accounts where id = ${playerId} for update`,
  );
}

export async function countImportedGames(
  db: Executor,
  playerId: string,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(importedGames)
    .where(ownedBy(playerId));
  return row?.n ?? 0;
}

/** Inserts one game; false when the player already has it (same content hash). */
async function insertOne(
  tx: Executor,
  playerId: string,
  { value, fingerprint }: GameToStore,
  now: Date,
): Promise<boolean> {
  const rows = await tx
    .insert(importedGames)
    .values({
      ...value,
      playerAccountId: playerId,
      contentHash: sha256(fingerprint),
      createdAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: importedGames.id });
  return rows.length > 0;
}

/**
 * Stores the games in order, skipping those already stored (same content
 * hash; a duplicate takes no room), until the cap is reached; the games not
 * yet tried then are `notStored`. The count and the inserts run under one
 * lock on the account row, so parallel uploads cannot pass the cap together.
 */
export function addImportedGames(
  db: Executor,
  playerId: string,
  games: readonly GameToStore[],
  now: Date,
): Promise<AddedGames> {
  return db.transaction(async (tx) => {
    await lockPlayer(tx, playerId);
    let room = roomLeft(await countImportedGames(tx, playerId));
    let added = 0;
    let duplicates = 0;
    for (const game of games) {
      if (room === 0) break;
      if (await insertOne(tx, playerId, game, now)) {
        added += 1;
        room -= 1;
      } else {
        duplicates += 1;
      }
    }
    return { added, duplicates, notStored: games.length - added - duplicates };
  });
}
```

Add above it, beside `AddedGames`:

```ts
/** A game to store, with the fingerprint its content hash is made from. */
export interface GameToStore {
  readonly value: ImportedGameValue;
  readonly fingerprint: string;
}
```

and replace the domain import `capacityFor,` with `roomLeft,`. Note: at the cap, nothing more is tried, so a repeat upload then reports its games as not stored (limit reached) rather than as duplicates.

List, get, flip, delete:

```ts
/** The outcome filter as SQL over the stored result and side. */
function outcomeIs(outcome: PlayerOutcome): SQL {
  const winResults = { white: '1-0', black: '0-1' } as const;
  switch (outcome) {
    case 'win':
      return sql`(${importedGames.side} = 'white' and ${importedGames.result} = ${winResults.white}) or (${importedGames.side} = 'black' and ${importedGames.result} = ${winResults.black})`;
    case 'loss':
      return sql`(${importedGames.side} = 'white' and ${importedGames.result} = ${winResults.black}) or (${importedGames.side} = 'black' and ${importedGames.result} = ${winResults.white})`;
    case 'draw':
      return sql`${importedGames.result} = '1/2-1/2'`;
    case 'unknown':
      return sql`${importedGames.result} = '*'`;
  }
}

const filtered = (playerId: string, f: GameFilter): SQL | undefined =>
  and(
    ownedBy(playerId),
    f.side === null ? undefined : eq(importedGames.side, f.side),
    f.outcome === null ? undefined : sql`(${outcomeIs(f.outcome)})`,
  );

export async function listImportedGames(
  db: Executor,
  playerId: string,
  filter: GameFilter,
  page: { readonly offset: number; readonly limit: number },
): Promise<{ readonly games: StoredGame[]; readonly total: number }> {
  const where = filtered(playerId, filter);
  const games = await db
    .select(columns)
    .from(importedGames)
    .where(where)
    .orderBy(sql`${importedGames.playedOn} desc nulls last`, desc(importedGames.createdAt), desc(importedGames.id))
    .offset(page.offset)
    .limit(page.limit);
  const [row] = await db.select({ n: count() }).from(importedGames).where(where);
  return { games, total: row?.n ?? 0 };
}

export async function getImportedGame(
  db: Executor,
  playerId: string,
  id: string,
): Promise<(StoredGame & { readonly pgn: string }) | undefined> {
  if (!isUuid(id)) return undefined;
  const [row] = await db
    .select({ ...columns, pgn: importedGames.pgn })
    .from(importedGames)
    .where(and(ownedBy(playerId), eq(importedGames.id, id)));
  return row;
}

export async function setImportedGameSide(
  db: Executor,
  playerId: string,
  id: string,
  side: Side,
): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await db
    .update(importedGames)
    .set({ side })
    .where(and(ownedBy(playerId), eq(importedGames.id, id)))
    .returning({ id: importedGames.id });
  return rows.length > 0;
}

export async function deleteImportedGame(
  db: Executor,
  playerId: string,
  id: string,
): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await db
    .delete(importedGames)
    .where(and(ownedBy(playerId), eq(importedGames.id, id)))
    .returning({ id: importedGames.id });
  return rows.length > 0;
}
```

Drizzle returns rows typed from the column enums, so `games` fits `StoredGame` without a cast; if the compiler disagrees on `playedOn` (string | null) adjust the interface, not with a cast. Parse at the edge only matters for external input; these are our own rows.

- [ ] **Step 4: Run, expect PASS** (`cd packages/db && npx vitest run test/imported-games.test.ts`); `tsc --noEmit -p packages/db`.
- [ ] **Step 5: Export** from `packages/db/src/index.ts`:

```ts
export {
  addImportedGames,
  countImportedGames,
  deleteImportedGame,
  getImportedGame,
  listImportedGames,
  setImportedGameSide,
  type AddedGames,
  type GameFilter,
  type StoredGame,
} from './imported-games';
```

- [ ] **Step 6: Commit.** `feat(db): imported games repository with cap and dedup (#434)`.

---

### Task 8: DB - the account export includes the player's games

**Files:**
- Modify: `packages/db/src/account-export.ts`, `packages/db/test/account-lifecycle.test.ts` (or the export test it contains)

- [ ] **Step 1: Failing test.** In the existing export test (find it with `grep -n "exportAccount" packages/db/test/*.ts`), add a case: insert one imported game for the exported account and one for another account; assert `export.games` equals `[{ white, black, result, playedOn, event, opening, side, source, pgn, addedAt }]` for the first only, with no ids.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Add to `AccountExport` a `games: readonly ExportedGame[]` where

```ts
export interface ExportedGame {
  readonly source: string;
  readonly white: string;
  readonly black: string;
  readonly result: string;
  readonly playedOn: string | null;
  readonly event: string;
  readonly opening: string | null;
  readonly side: string;
  readonly pgn: string;
  readonly addedAt: string;
}
```

built by a function `exportedGames(db, accountId)` in `imported-games.ts` (select all columns for the player ordered by `createdAt`, map `addedAt: iso(createdAt)` using `iso` from `./export-values`), and called from `exportAccount` beside the other sections. Follow how `exportAccount` composes the other sections (read lines 60-end of `account-export.ts` first).
- [ ] **Step 4: Run `npx vitest run test/account-lifecycle.test.ts test/imported-games.test.ts`, expect PASS.** Also confirm the existing "deletes the account's data" test passes (cascade); add one assertion that games are gone if the test inserts rows per table.
- [ ] **Step 5: Commit.** `feat(db): include imported games in the account export (#434)`.

---

### Task 9: Web server - use cases

**Files:**
- Create: `apps/web/src/server/imported-games.ts`, `apps/web/src/server/imported-games.test.ts`

Mirror `import-preview.ts`: `'server-only'`, `getDb()`, `countRateLimited`, `refusalOf` for zod, account-scoped. Read `import-preview.ts` lines 80-300 and `parse-refusal.ts` once to copy `refusalOf` usage exactly.

Public surface:

```ts
export type AddGamesRefusal = { reason: string; limit?: number };
export interface GameNotStored { game: number; label: string; reason: string; limit?: number }
export interface AddGamesSummary { added: number; duplicates: number; notStored: GameNotStored[]; slotsLeft: number }
export type AddGamesOutcome = { ok: true; summary: AddGamesSummary } | { ok: false; refusal: AddGamesRefusal };
export function addGames(account: Account, input: unknown, now: Date): Promise<AddGamesOutcome>
export function myGames(account: Account, query: GamesQuery): Promise<GamesPage>
export function myGame(account: Account, id: string): Promise<GameView | null>
export function flipGameSide(account: Account, id: string): Promise<boolean>
export function removeGame(account: Account, id: string): Promise<boolean>
export function ownGameNames(account: Account, lichess: string | null): string[]
```

- [ ] **Step 1: Failing tests** (`imported-games.test.ts`, with the db mocked the way `import-preview.test.ts` mocks `./db` and `@mychess/db`; read its first 60 lines for the mock shape). Cases:
  - input parsing: `{ text: 5 }` is refused with a parse refusal; `side` outside `auto|white|black` refused; text over 2 MB refused `pgn.tooLarge` before reading.
  - rate limit refused returns `{ reason: 'games.tooManyUploads', limit: 10 }` and stores nothing.
  - a two-game text: one matches the names, one does not, side `auto` -> `summary.notStored` has the second with `reason: 'game.sideUnknown'`, label `White vs Black`, and `addImportedGames` was called with only the first.
  - `pgn.noValidGames` refusal passes through; skipped games from `readGames` appear in `notStored` with their reasons and `san` dropped.
  - capacity: `addImportedGames` returning `notStored: 2` adds two `games.limitReached` entries, labelled for the last two offered games, and `slotsLeft` is `GAMES_PER_PLAYER_MAX - stored - added`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**

```ts
import 'server-only';
import {
  gameFingerprint,
  PGN_LIMITS,
  readGames,
  type ReadGame,
} from '@mychess/chess';
import {
  addImportedGames,
  countImportedGames,
  countRateLimited,
  deleteImportedGame,
  getImportedGame,
  listImportedGames,
  setImportedGameSide,
} from '@mychess/db';
import {
  GAMES_ADD_RATE_LIMIT,
  gamesAddRateKey,
  GAMES_PER_PLAYER_MAX,
  importedGameFromRead,
  resolveSide,
  type Account,
  type ImportedGameValue,
  type SideChoice,
} from '@mychess/domain';
import { z } from 'zod';
import { getDb } from './db';
import { refusalOf } from './parse-refusal';

const addInputSchema = z.object({
  text: z.string().max(PGN_LIMITS.bytes * 2, 'pgn.tooLarge'),
  side: z.enum(['auto', 'white', 'black']),
});

const labelOf = (game: ReadGame): string =>
  `${game.headers['White'] ?? '?'} vs ${game.headers['Black'] ?? '?'}`;
```

Flow of `addGames` (split into small functions to stay under complexity 10): `parse` -> `countRateLimited(getDb(), gamesAddRateKey(account.id), GAMES_ADD_RATE_LIMIT, now)` -> `readGames(text)` (refusal returns as `{ok:false, refusal}`) -> `prepare(read.games, side, names)` mapping each game through `resolveSide` then `importedGameFromRead(game, side, 'pgn')` into `{ ok: value+fingerprint } | { notStored }` -> `addImportedGames(getDb(), account.id, ready, now)` -> assemble the summary: `notStored` = skipped from `readGames` (`{game, label: '#' + game, reason}`; the label for a skipped game is its number since its headers are not read) + refused-at-prepare + `games.limitReached` entries for the trailing `over` ready games, `slotsLeft = roomLeft(await countImportedGames(getDb(), account.id))` (import `roomLeft` from `@mychess/domain`; drop the `GAMES_PER_PLAYER_MAX` import there unless the `games.limitReached` entries need it for their `limit`, which they do: keep it for that).

Names: `ownGameNames(account, lichess)` returns `[account.displayName, ...(lichess === null ? [] : [lichess])]` (the same as `ownNames()` in the repertoire import page). The action reads `lichessUsername()` from `./provider-links` and passes it.

Reading functions:

```ts
export interface GamesQuery { readonly side: Side | null; readonly outcome: PlayerOutcome | null; readonly page: number }
export const GAMES_PAGE_SIZE = 25;

export async function myGames(account: Account, query: GamesQuery) {
  const { games, total } = await listImportedGames(getDb(), account.id,
    { side: query.side, outcome: query.outcome },
    { offset: 0, limit: GAMES_PAGE_SIZE * query.page });
  return { games: games.map((g) => ({ ...g, outcome: outcomeFor(g.result, g.side) })), total };
}
```

"Show more" re-requests with `page + 1` and the same filters (the URL carries `page`), so the list stays server-rendered and linkable; limit grows by 25 per page.

```ts
export async function myGame(account: Account, id: string) {
  const row = await getImportedGame(getDb(), account.id, id);
  if (row === undefined) return null;
  const read = readGames(row.pgn);
  const moves = read.ok ? (read.value.games[0]?.moves ?? []) : [];
  return { ...row, outcome: outcomeFor(row.result, row.side), positions: gamePositions(moves) };
}
export const flipGameSide = async (account: Account, id: string) => {
  const row = await getImportedGame(getDb(), account.id, id);
  return row !== undefined && (await setImportedGameSide(getDb(), account.id, id, row.side === 'white' ? 'black' : 'white'));
};
export const removeGame = (account: Account, id: string) => deleteImportedGame(getDb(), account.id, id);
```

(import `gamePositions`, `outcomeFor`, `Side`, `PlayerOutcome` accordingly; the flip's read-then-write is fine for one player's own game, a lost race only flips twice.)

- [ ] **Step 4: Run, expect PASS**; `npx tsc --noEmit -p apps/web` (use the app's typecheck script).
- [ ] **Step 5: Commit.** `feat(web): My games use cases (#434)`.

---

### Task 10: Web - routes, tab rename, redirect, move Opponents

**Files:**
- Modify: `apps/web/src/lib/routes.ts`, `routes.test.ts`, `shell/nav-tabs.ts`, `shell/nav-tabs.test.ts`, `shell/account-links.test.ts`, `shell/account-menu.test.tsx`, `shell/nav-icons.tsx`, `settings/page.test.tsx`, `card-skeletons.test.tsx`, `i18n/messages/en.json`, `next.config.ts`, `e2e/support/nav.ts`, `e2e/shell.spec.ts`, `e2e/fide-search.spec.ts`, `e2e/community-broadcasts.spec.ts`, `e2e/support/fide-page.ts`
- Move: `apps/web/src/app/fide/*` to `apps/web/src/app/games/opponents/*`
- Create: `apps/web/src/app/games/layout.tsx`, `games-switch.tsx`

- [ ] **Step 1: Update the tests first** (they define the new behaviour):
  - `nav-tabs.test.ts`: every `['opponents', '/fide']` becomes `['games', '/games']`; `'opponents'` in the tab-order list becomes `'games'`; path-to-tab cases `['/fide', 'opponents']` become `['/games', 'games']`, and add `['/games/opponents', 'games']`, `['/games/import', 'games']`, `['/games/<uuid>', 'games']`; `it.each(['/', '/repertoires', '/fide', '/coach'])` becomes `'/games'` (only `/games` is a tab root, so `/games/opponents` is not: add `expect(isTabRoot('/games/opponents')).toBe(false)`).
  - `account-links.test.ts`, `account-menu.test.tsx`: `['/fide', 'opponents']` becomes `['/games', 'games']`.
  - `settings/page.test.tsx:242`: `['games', 'Back to Games', '/games']`.
  - `routes.test.ts:284-285`: `from: ['games', 'coach']` expects `'games'`.
  - `card-skeletons.test.tsx`: `MESSAGES.nav.opponents` becomes `MESSAGES.nav.games` and the import `./fide/loading` becomes `./games/opponents/loading`.
  - e2e: `Tab` type and `openTab` take `'games'`; `shell.spec.ts` expects `/\/games$/`; the FIDE specs open `Games` then the Opponents switch (Task 10 step 6) and expect `/\/games\/opponents$/`; `page.goto('/fide')` becomes `page.goto('/games/opponents')`.
- [ ] **Step 2: Run the web unit tests, expect FAIL** (`pnpm --filter @mychess/web test` or the repo's command).
- [ ] **Step 3: routes.** In `routes.ts`: replace `fideSearch: '/fide'` with

```ts
  /** The Games tab: My games (#434). */
  games: '/games',
  /** Add games to My games from a PGN file or text (#434). */
  gamesImport: '/games/import',
  /** The FIDE ID search, the Opponents part of Games (#316, #434); the ID is posted, never in the URL. */
  opponents: '/games/opponents',
```

change `TabId` to `'today' | 'repertoires' | 'games' | 'coach'`, and add path builders and the My games query reader beside the repertoire list's:

```ts
/** One stored game's page (#434). */
export const gamePath = (id: string): string =>
  `${ROUTES.games}/${encodeURIComponent(id)}`;

const OUTCOME_PARAM = 'result';
const PAGE_PARAM = 'page';
const outcomeParam = z.enum(['win', 'draw', 'loss']).nullable().catch(null);
const pageParam = z.coerce.number().int().min(1).max(200).catch(1);

/** My games' query: the side and result filters (null for All) and how many pages are shown. */
export const readGamesQuery = (
  params: SearchParams,
): {
  readonly side: Side | null;
  readonly outcome: 'win' | 'draw' | 'loss' | null;
  readonly page: number;
} => ({
  side: sideParam.parse(firstValue.parse(params[SIDE_PARAM]) ?? null),
  outcome: outcomeParam.parse(firstValue.parse(params[OUTCOME_PARAM]) ?? null),
  page: pageParam.parse(firstValue.parse(params[PAGE_PARAM]) ?? 1),
});

/** My games with the given filters and pages shown; defaults are left out. */
export const gamesListPath = (q: {
  readonly side: Side | null;
  readonly outcome: 'win' | 'draw' | 'loss' | null;
  readonly page: number;
}): string => {
  const query = new URLSearchParams();
  if (q.side !== null) query.set(SIDE_PARAM, q.side);
  if (q.outcome !== null) query.set(OUTCOME_PARAM, q.outcome);
  if (q.page > 1) query.set(PAGE_PARAM, String(q.page));
  const text = query.toString();
  return text === '' ? ROUTES.games : `${ROUTES.games}?${text}`;
};
```

`SIDE_PARAM` and `sideParam` are declared later in the file (line ~360); move this block below them. Add tests to `routes.test.ts` for `readGamesQuery` (defaults, repeated param takes the first, bad values fall back) and `gamesListPath` (omits defaults, builds each filter).

- [ ] **Step 4: nav-tabs.ts.** `{ id: 'games', href: ROUTES.games }`. `activeTab` and `isTabRoot` already work from the TABS table (`within('/games/opponents', '/games')` is true).
- [ ] **Step 5: Move and fix imports.** `git mv apps/web/src/app/fide apps/web/src/app/games/opponents`. Then fix relative imports in the moved files: every `'../../server/...'` becomes `'../../../server/...'`, `'../surfaces'` becomes `'../../surfaces'`, and `'../shell/...'` likewise (run `grep -rn "from '\.\./" apps/web/src/app/games/opponents` and add one `../`). In `fide-header.tsx` change `t('nav.opponents')` to `t('games.opponents.title')` (new key, same text "Opponents") and in the catalogue add `"games": { "opponents": { "title": "Opponents" } }` (the full `games` block is written in Tasks 10-13; add keys as each task needs them).
- [ ] **Step 6: Catalogue and switch.** In `en.json` `nav`: replace `"opponents": "Opponents"` with `"games": "Games"`. Add a `games` section start:

```json
"games": {
  "switchLabel": "Games",
  "mine": "My games",
  "opponents": { "title": "Opponents" }
}
```

Create `games/games-switch.tsx`:

```tsx
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import { ROUTES } from '../../lib/routes';

/** The two parts of Games: My games and Opponents (#434). */
export function GamesSwitch({
  current,
}: {
  readonly current: 'mine' | 'opponents';
}): JSX.Element {
  const t = useTranslations('games');
  const items = [
    { id: 'mine', href: ROUTES.games, label: t('mine') },
    { id: 'opponents', href: ROUTES.opponents, label: t('opponents.title') },
  ] as const;
  return (
    <nav aria-label={t('switchLabel')} className="flex gap-2">
      {items.map((item) => (
        <Link
          key={item.id}
          href={item.href}
          aria-current={item.id === current ? 'page' : undefined}
          className={`min-h-touch rounded-pill border px-4 py-2 font-semibold ${item.id === current ? 'border-accent bg-accent-subtle text-fg' : 'border-border text-fg-muted'}`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
```

(Check the token class names against `apps/web/src/app/surfaces.ts` and `tokens.css`; `bg-accent-subtle` may not exist: use the tokens the repertoire side filter uses, found via `grep -rn "aria-current" apps/web/src/app/repertoires`.) In `games/opponents/page.tsx` and `loading.tsx` render `<GamesSwitch current="opponents" />` directly under the header (header component `FideHeader` renders the title; put the switch inside it so both page and loading show it).

`nav-icons.tsx`: the icon keyed `opponents` is keyed by tab id; rename its key to `games` (read the file; it is a map from `TabId`).

- [ ] **Step 7: Redirect and referrer header.** In `next.config.ts` add

```ts
  redirects: () =>
    Promise.resolve([
      { source: '/fide', destination: '/games/opponents', permanent: true },
    ]),
```

and change the headers entry `source: '/fide'` to `source: '/games/opponents'` with the comment updated. Add a unit test only if the repo tests `next.config` (grep `next.config` in tests); otherwise the e2e covers it (Task 14).
- [ ] **Step 8: Run** unit tests, `tsc --noEmit`, lint (`node quality/fix.mjs`). Expected PASS. Run the shell e2e only in Task 14.
- [ ] **Step 9: Commit.** `feat(web): Games tab replaces Opponents, FIDE search moves to /games/opponents (#434)`.

---

### Task 11: Web - My games page

**Files:**
- Create: `apps/web/src/app/games/page.tsx`, `games-list.tsx`, `games-filters.tsx`, `loading.tsx`, `games-list.test.tsx`, `page.test.tsx`
- Modify: `apps/web/src/i18n/messages/en.json`

Catalogue (`games`): `title` "Games", `mine` (exists), `intro` "Your own games, stored for review.", `empty` "No games yet. Add a PGN file or paste games to review them here.", `add` "Add games", `filters.side` "Side", `filters.result` "Result", `filters.all` "All", `filters.white` "White", `filters.black` "Black", `filters.win` "Won", `filters.draw` "Drew", `filters.loss` "Lost", `row.vs` "vs {name}", `row.asWhite` "White", `row.asBlack` "Black", `row.unknownDate` "Date unknown", `outcome.win|draw|loss|unknown` ("Won", "Drew", "Lost", "Unfinished"), `more` "Show more", `shown` "{shown} of {total} games", `noneMatch` "No games match these filters.".

- [ ] **Step 1: Failing tests.** `games-list.test.tsx` (use the repo's `renderWithIntl`/`NextIntlClientProvider` helper; copy the setup from `fide/game-list.test`-style tests, e.g. `apps/web/src/app/fide/fide-search.test.tsx` first 40 lines): given two `GameRow`s, it renders each opponent (the side's opponent: white-side game shows `black` name), an outcome badge text, a link to `/games/<id>`, the "Date unknown" fallback, and the empty state with the Add games link to `/games/import` when there are none, and `noneMatch` (without the add link) when `total === 0` but a filter is set. `page.test.tsx`: mock `../../server/session` and `../../server/imported-games` (as `repertoires/import/page.test.tsx` does) and assert the page passes the parsed query to `myGames`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**

`games-list.tsx` (server-compatible, no hooks beyond `useTranslations`/`useFormatter`):

```tsx
import { useFormatter, useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import { gamePath, gamesListPath, type ROUTES } from '../../lib/routes';
import { CARD } from '../surfaces';

export interface GameRow {
  readonly id: string;
  readonly white: string;
  readonly black: string;
  readonly side: 'white' | 'black';
  readonly outcome: 'win' | 'draw' | 'loss' | 'unknown';
  readonly playedOn: string | null;
  readonly event: string;
  readonly opening: string | null;
  readonly eco: string | null;
}
```

Row layout copies `GameItem` in `games/opponents/game-list.tsx`: date and event line (`text-sm text-fg-muted`), a line with the opponent name (`side === 'white' ? black : white`) in `font-semibold` and the outcome badge (reuse the OUTCOME_BADGE classes: extract them from `opponents/game-list.tsx` into `apps/web/src/app/games/outcome-badge.tsx` exporting `OutcomeBadge({ outcome })` and use it in both, so the styling lives once), a side swatch (`size-4 rounded-pill border border-piece-outline bg-piece-white|bg-piece-black`, `aria-hidden`) plus `t('row.asWhite'|'row.asBlack')`, and the opening text. The whole row is one `<Link href={gamePath(id)} className="block min-h-touch ...">` inside `<li>`. Dates format with `format.dateTime(new Date(`${playedOn}T00:00:00Z`), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })` as `DATE_FORMAT` does there.

`games-filters.tsx`: two `nav`-like groups of links built with `gamesListPath({ ...current, side: s, page: 1 })`, `aria-current` on the active option, using the same pill classes as `GamesSwitch`.

`page.tsx`:

```tsx
export default async function MyGamesPage({ searchParams }: { readonly searchParams: Promise<SearchParams> }): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const query = readGamesQuery(await searchParams);
  const { games, total } = await myGames(account, query);
  return (
    <main className={`${CONTENT} gap-6`}>
      <PageHeader title={t('nav.games')}> ... </PageHeader>
      <GamesSwitch current="mine" />
      <GamesFilters query={query} />
      <GamesList games={games} total={total} query={query} />
    </main>
  );
}
```

(The page is an async server component, so it cannot call `useTranslations`; use `getTranslations` from `next-intl/server` as other async pages do: `grep -rn "getTranslations" apps/web/src/app | head -3` and copy the pattern. `PageHeader` usage: copy from `fide-header.tsx`.) "Show more" is a `Link` to `gamesListPath({ ...query, page: query.page + 1 })` shown while `games.length < total`, with the `shown` status line. `loading.tsx` renders the header, switch and three `h-24` skeleton cards in the style of `opponents/loading.tsx`.
- [ ] **Step 4: Run tests, expect PASS;** lint; typecheck.
- [ ] **Step 5: Commit.** `feat(web): My games list with filters (#434)`.

---

### Task 12: Web - add games (upload and paste)

**Files:**
- Create: `apps/web/src/app/games/import/page.tsx`, `import-form.tsx`, `import-summary.tsx`, `actions.ts`, `actions.test.ts`, `import-form.test.tsx`, `import-summary.test.tsx`
- Modify: `apps/web/src/i18n/messages/en.json`; the repertoire import's `file-step.tsx` only if sharing is cheap (see Step 3)

Catalogue (`games.import`): `title` "Add games", `intro` "Upload a PGN file or paste games. Each game is stored once, even if you add it again.", `file`, `fileHint`, `fileChosen`, `paste` (reuse the texts of `repertoires.import`, copied), `sideTitle` "Which side were you?", `auto` "Detect from my name", `white` "White", `black` "Black", `autoHint` "Matches your display name and linked Lichess name against the players.", `submit` "Add games", `adding` "Adding", `noFile` "Choose a PGN file or paste games."; summary: `summaryTitle` "Result", `added` "{count, plural, one {# game added} other {# games added}}", `duplicates` "{count, plural, one {# game was already stored} other {# games were already stored}}", `notStoredTitle` "Not stored", `notStoredItem` "Game {game}, {label}: {reason}", `slotsLeft` "You can store {count} more games.", `view` "View my games", `more` "Add more"; refusal reasons in a `games.reasons` group: `game.sideUnknown` "Could not tell which side you were. Add it again choosing White or Black.", `game.invalid` "A name or date in this game could not be read.", `game.tooLong` "This game is too long to store.", `game.customStart` "This game starts from a custom position, which is not supported.", `games.limitReached` "Your game limit ({limit}) is reached. Delete games to make room.", `games.tooManyUploads` "Too many uploads. Try again in a minute."; the existing `pgn.*` reasons already live under `pgn` in the catalogue (the message-catalogue test `refusals.test.ts` lists every key the server can return: add the new ones to it).

- [ ] **Step 1: Failing tests.**
  - `actions.test.ts`: mock `../../../server/session` (`requireOnboarded` resolves an account), `../../../server/provider-links` (`lichessUsername` resolves `'rokasp'`) and `../../../server/imported-games` (`addGames`, `ownGameNames` real or mocked). Assert: the action calls `addGames(account, input, expect.any(Date))` with the account, passes `names` (display name and lichess username) through to the use case, and returns the outcome unchanged. A signed-out request redirects (the mocked `requireOnboarded` throws the redirect).
  - `import-form.test.tsx`: renders; submitting with nothing shows `noFile` and does not call the action; choosing a file larger than 2 MB shows the `pgn.tooLarge` text with "2" MB and does not call it; typing text and submitting calls the action with `{ text, side: 'auto' }`; choosing Black sends `side: 'black'`; while pending the button is disabled.
  - `import-summary.test.tsx`: renders added/duplicates counts, each not-stored line with its translated reason, `slotsLeft`, and the two buttons; hides the not-stored list when empty.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**

`actions.ts`:

```ts
'use server';

import { addGames, ownGameNames, type AddGamesOutcome } from '../../../server/imported-games';
import { lichessUsername } from '../../../server/provider-links';
import { requireOnboarded } from '../../../server/session';

/**
 * Stores the uploaded or pasted games for the session account. The side
 * choice and text are parsed by the use case; the account is never taken
 * from the request.
 */
export async function addGamesAction(input: unknown): Promise<AddGamesOutcome> {
  const account = await requireOnboarded();
  const names = ownGameNames(account, await lichessUsername());
  return addGames(account, input, new Date(), names);
}
```

Update Task 9's `addGames` signature to `(account, input, now, names)` (names come from the action, not the use case), and `ownGameNames` to `(account: Account, lichess: string | null): string[]`.

`import-form.tsx` (`'use client'`): state `{ file, pasted, side: 'auto' | 'white' | 'black', pending, outcome | null, error | null }` kept in `useReducer` or `useState`; reuse the file chooser and paste field. The repertoire import's `FileField` and `PasteField` are private to `file-step.tsx` and typed to its `repertoires.import` messages; extract them to `apps/web/src/app/pgn-source-fields.tsx` taking a `namespace` prop (`'repertoires.import' | 'games.import'`) and use `useTranslations(namespace)` inside, then import them from both `file-step.tsx` and `import-form.tsx` (the file/paste message keys `file`, `fileHint`, `fileChosen`, `paste` exist in both namespaces). Run the existing `import-flow.test.tsx` and `page.test.tsx` of the repertoire import after the extraction: they must pass unchanged. Source rules: a file or a paste, one of the two (`source` logic copied from `import-flow-state.ts`: `heldSource`, `withSource`, `sourceRefusal`; import `sourceRefusal` and `byteLength` from there rather than copying). On submit: `const text = typeof source === 'string' ? source : await source.text()`; call `addGamesAction({ text, side })` inside `startTransition`; store the outcome. A refusal outcome (`ok: false`) shows its translated reason (`pgn.*` or `games.*`) above the form; success renders `ImportSummary` below the form and clears the source.

`import-summary.tsx`: props `{ summary: AddGamesSummary }`; each not-stored item `t('notStoredItem', { game, label, reason: t(`reasons.${reason}` ...) })`. The limit-bearing reasons take `limit`: `games.limitReached` uses `GAMES_PER_PLAYER_MAX`, the `pgn.*` ones use the entry's `limit`. Buttons: `View my games` is a `Link` to `ROUTES.games` with `PRIMARY_BUTTON`, `Add more` a button resetting the form with `SECONDARY_BUTTON` (both from `app/buttons`).

`page.tsx`: `PageHeader` with `back={{ href: ROUTES.games, parent: t('nav.games') }}`, title `games.import.title`, the intro, then `<ImportForm />`. Add `loading.tsx` if the repertoire import has one (it does not list one; skip).
- [ ] **Step 4: Run tests, expect PASS;** run the repertoire import tests too; lint; typecheck.
- [ ] **Step 5: Commit.** `feat(web): add games by PGN upload or paste (#434)`.

---

### Task 13: Web - the game page

**Files:**
- Create: `apps/web/src/app/games/[id]/page.tsx`, `game-viewer.tsx`, `game-viewer.test.tsx`, `game-actions.tsx`, `actions.ts`, `actions.test.ts`, `not-found.tsx` only if the app's pattern needs one (see Step 3)
- Modify: `apps/web/src/i18n/messages/en.json`

Catalogue (`games.game`): `title` "{white} vs {black}", `back` "Back to My games" (use `PageHeader back`), `start` "Start", `previous` "Previous move", `next` "Next move", `end` "End", `boardLabel` "Game board", `moves` "Moves", `startPosition` "Start position", `meta` "{date} · {event}", `flip` "I was {side}" with `flipTo` "Switch my side to {side}", `delete` "Delete game", `confirmDelete` "Delete this game? This cannot be undone.", `confirm` "Delete", `cancel` "Cancel", `result` per outcome reuse `games.outcome.*`.

- [ ] **Step 1: Failing tests.**
  - `game-viewer.test.tsx`: given positions for `['e4','e5','Nf3']` it shows the start position first and the move list `1. e4 e5 2. Nf3`; Next moves to the e4 position (assert the board's FEN: render with a mocked `Board` that exposes `view.fen` in the DOM, as `board-thumbnail` tests do; read `apps/web/src/app/board/board.test.tsx` for how it stubs chessground); Previous and Start work and Next is disabled at the end; ArrowRight/ArrowLeft/Home/End keys move; clicking a move in the list jumps to it; the board orientation is the player's side.
  - `actions.test.ts`: `flipGameSideAction(id)` and `deleteGameAction(id)` call the use cases with the session account and the id; delete redirects to `/games`; an id that is not the player's (use case returns false) calls `notFound()` / returns without redirect (assert as the use cases return).
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**

`page.tsx`:

```tsx
export default async function GamePage({ params }: { readonly params: Promise<{ readonly id: string }> }): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const { id } = await params;
  const game = await myGame(account, id);
  if (game === null) notFound();
  const t = await getTranslations('games');
  return (
    <main className={`${CONTENT} gap-6`}>
      <PageHeader back={{ href: ROUTES.games, parent: t('mine') }} title={t('game.title', { white: game.white, black: game.black })}>
        <p className="text-fg-muted">{/* date, event, opening, outcome badge */}</p>
      </PageHeader>
      <GameViewer positions={game.positions} orientation={game.side} />
      <GameActions id={game.id} side={game.side} />
    </main>
  );
}
```

`notFound` from `next/navigation`; `not-found` pages already exist app-wide (`notFound` namespace in the catalogue).

`game-viewer.tsx` (`'use client'`): `const [ply, setPly] = useState(0)`; build the `BoardView` for `positions[ply]`:

```ts
const view: BoardView = {
  fen: position.fen,
  orientation,
  turnColor: position.fen.split(' ')[1] === 'w' ? 'white' : 'black',
  check: position.check,
  lastMove: position.lastMove as Key[],
  dests: new Map(),
  shapes: [],
  autoShapes: [],
  drawing: false,
  picking: false,
  picked: null,
  revision: 0,
};
```

(`Key` is the chessground type: `import type { Key } from '@lichess-org/chessground/types'`. `GamePosition.lastMove` is `readonly string[]` from the chess package, so the cast to `Key[]` is the one place the squares are narrowed; they come from chess.js, so they are always board squares.) `Board` props: `view`, `label={t('game.boardLabel')}`, `describe` (copy `describe` from where the repertoire view builds it: `grep -rn "describe=" apps/web/src/app` and reuse that function through `board-words.tsx`), `onMove={() => undefined}` (read-only: `dests` empty). Buttons Start/Previous/Next/End use `SECONDARY_BUTTON` with `disabled` at the ends. Key handling: an `onKeyDown` on a wrapper with `tabIndex={0}`... chessground's own keyboard cursor exists (`stepCursor`), so attach the arrow keys to the controls row only (focusable buttons) and to `window` while the viewer is mounted via `useEffect` with `keydown` for ArrowLeft/ArrowRight/Home/End, ignoring events whose target is an input or textarea. Move list: an ordered grid of `<button>`s per ply, labelled with the move number for White's moves (`1.`), `aria-current="true"` on the active one, `onClick={() => setPly(i + 1)}`; scroll the active one into view using `reveal-in-scroller.ts` (`apps/web/src/app/repertoire-view/reveal-in-scroller.ts`: read its signature and call it in a `useEffect` on `ply`).

`game-actions.tsx` (`'use client'`): "I was {side}" shows the current side and a button `flipTo` calling `flipGameSideAction(id)` in a transition then `router.refresh()`; Delete opens an inline confirm (`confirmDelete`, `confirm`, `cancel`) then calls `deleteGameAction(id)`, which redirects.

`actions.ts`:

```ts
'use server';

import { notFound, redirect } from 'next/navigation';
import { ROUTES } from '../../../lib/routes';
import { flipGameSide, removeGame } from '../../../server/imported-games';
import { requireOnboarded } from '../../../server/session';

export async function flipGameSideAction(id: string): Promise<void> {
  const account = await requireOnboarded();
  if (!(await flipGameSide(account, id))) notFound();
}

export async function deleteGameAction(id: string): Promise<void> {
  const account = await requireOnboarded();
  if (!(await removeGame(account, id))) notFound();
  redirect(ROUTES.games);
}
```

(`id` arrives from the client as a string and is only ever used by the repository after `isUuid`, scoped to the session player; no parsing beyond that is needed, but add `z.uuid()` parse here if the project's action tests expect every action input parsed: `grep -rn "z.uuid" apps/web/src/app/*/actions.ts` and follow it.)
- [ ] **Step 4: Run tests, expect PASS;** lint; typecheck.
- [ ] **Step 5: Commit.** `feat(web): the game page with board, move list, flip side and delete (#434)`.

---

### Task 14: E2E

**Files:**
- Create: `apps/web/e2e/games.spec.ts`, `apps/web/e2e/support/games-page.ts`, `apps/web/e2e/support/games-fixture.pgn` (two small games)
- Modify: the FIDE specs updated in Task 10

Read `apps/web/e2e/fide-search.spec.ts` lines 1-70 and `support/training.ts` first to copy how a signed-in persona test starts and how fixtures are cleaned up (project memory: delete test accounts after the run).

- [ ] **Step 1: Write the journey** in `games.spec.ts` (tagged `@mobile` where the repertoire specs tag theirs):
  1. Sign in as the u1400 persona, open the Games tab (`openTab(page, en, 'games')`), see the empty state and `Add games`.
  2. Add games: upload `games-fixture.pgn` (two games, the persona's name on White in one and Black in the other) with side Auto; the summary shows "2 games added".
  3. Add the same file again: "2 games were already stored", none added.
  4. Paste a game where neither player is the persona with Auto: it is listed under "Not stored" with the side-unknown text; paste it with White chosen: it is added.
  5. View my games: three rows, newest first; filter side Black narrows them (`?side=black` in the URL).
  6. Open a game: board shown, press Next twice, the move list highlights the second move; "I was ..." flips the side and the label changes; Delete confirms and returns to the list with two rows.
  7. Open `/fide` and expect the URL to become `/games/opponents` and the Opponents heading.
  8. Cleanup: delete the games added in the test through the UI (steps above already delete one; delete the rest with the same action) so no data piles up.
- [ ] **Step 2: Run** the e2e against the local stack the way `docs/quality-gates.md` and `package.json` say (`pnpm --filter @mychess/web e2e games.spec.ts`; needs the persona stack running). Expected: PASS on desktop and the Pixel 7 project for the `@mobile` tests.
- [ ] **Step 3: Update and run the shell and FIDE e2e specs** changed in Task 10. Expected PASS.
- [ ] **Step 4: Commit.** `test(e2e): My games journey and the Opponents move (#434)`.

---

### Task 15: Docs, gate, review, close

**Files:**
- Modify: `docs/CONTEXT.md`, `docs/owner-rulings.md`, `docs/design/README.md`, `docs/design/repertoire-screen.md`, `docs/design/fide-search.md`, `docs/superpowers/specs/2026-12-01-games-section-design.md`, `docs/personas/u1400.md` (journey note)

- [ ] **Step 1: CONTEXT.md.** In **Imported game** add: "Also from an uploaded or pasted PGN (#434). Private to the Player until the coach view ships. At most 5,000 per Player." Keep the Broadcast game entry unchanged.
- [ ] **Step 2: owner-rulings.md.** Append one line after the highest ruling number (read the file's tail for the next `R-` number): "**R-<next>** (#434, 2026-12-01): The Opponents tab is now Games, with My games and Opponents (`/games/opponents`; `/fide` redirects). R-218's tab list reads Today, Repertoires, Games, Coach. A Player keeps at most 5,000 Imported games, delegated to the lead and open to change by the owner." Do not edit R-218 itself.
- [ ] **Step 3: design docs.** Replace "Opponents" tab names with "Games" in `docs/design/README.md` (lines naming the tab list and `?from=`) and `repertoire-screen.md` tab-bar sketches; in `fide-search.md` add the header note that the screen is the Opponents part of Games at `/games/opponents`.
- [ ] **Step 4: Spec refinements.** Update the spec for the five refinements listed at the top of this plan.
- [ ] **Step 5: Gate.** `node quality/fix.mjs` then `node quality/gate.mjs check` (needs Docker; do not pipe it into `tail`; grep its log for `PASSED` as the project memory says). Expected PASSED. Fix findings by strengthening tests or splitting functions; never edit gate config.
- [ ] **Step 6: Review skills (CLAUDE.md).** Run `mp-code-review` on the diff since the commit before Task 1, fix what it finds; this is a new feature, so also run `improve-codebase-architecture` on the new files and implement every `Strong` or `Worth exploring` candidate (skip `Speculative`), keeping tests green, then `mp-code-review` again.
- [ ] **Step 7: Persona walk and clean-up.** Dispatch the `persona-u1400` agent for the U1 My games journey on the local persona stack; record findings as issues. Delete any `e2e-*@mychess.test` or throwaway accounts created (project memory).
- [ ] **Step 8: Close.** Push, wait for CI green, then `gh issue close 434 --comment "<commit range and CI result>"`. Ask the owner about the open points in the spec (cap, ruling line, custom-start and per-game size refusals) in the closing summary.
- [ ] **Step 9: Commit docs.** `docs: Games section rulings, glossary and design notes (#434)`.

---

## Self-review against the spec

- Navigation, `/fide` redirect, tab id and `?from=`: Task 10. Opponents unchanged except the switch: Task 10 step 5-6.
- Chess `splitPgnGames`/hash: Tasks 1-3 as `readGames`, `gameFingerprint`, `gamePositions` (refinements listed at the top and fixed in the spec in Task 15).
- Domain `ImportedGame`, `resolveSide`, `roomLeft` (the cap; the spec's `capacityFor` became this), shared rules: Tasks 4-5.
- Table, constraints, repository, player scoping, cascade, cap under concurrency: Tasks 6-7; export: Task 8.
- Upload flow, summary, rate limit, side choice, refusals: Tasks 5, 9, 12.
- List, filters in URL, paging, empty state: Task 11. Viewer, flip, delete, 404 for another player: Tasks 9, 13.
- Out of scope items are not built. Tests per layer and e2e: every task plus Task 14. Gate, reviews, issue close: Task 15.
- Type consistency: `readGames` returns `ReadGame { game, pgn, headers, moves }` (Task 2) and is consumed by `importedGameFromRead(game: ReadGame, side, source)` and `gameFingerprint({ headers, moves })` (Tasks 3, 5, 9); `GamePosition` gains `check` in Task 3 and is consumed in Task 13; `addGames(account, input, now, names)` is defined in Task 9 and called with four arguments in Task 12; `AddedGames { added, duplicates, notStored }` (Task 7) maps to `AddGamesSummary` (Task 9).
