import { describe, expect, it } from 'vitest';
import { importPgn } from './import-pgn';
import { AFTER_E4_E5_TAG } from './test-support';

/**
 * A file of five games: a line, a test, a broken game, a played game and a
 * line. As White, the test's 3. d4 and the played game's 1. d4 would each be
 * a second answer to the lines.
 */
const FILE = `[Event "Italian"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 *

[Event "Test 1"]

1. e4 e5 2. Nf3 Nc6 3. d4 *

[Event "Broken"]

1. e4 e5 2. Ke3 *

[Event "Linares"]
[White "Kasparov, G"]
[Black "Karpov, A"]
[Result "1-0"]

1. d4 d5 1-0

[Event "Giuoco"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *`;

function mustImport(...args: Parameters<typeof importPgn>) {
  const r = importPgn(...args);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value;
}

const ILLEGAL = { game: 3, reason: 'pgn.illegalMove', san: 'Ke3' };

describe('importPgn with a selection of games (R-324)', () => {
  it('lists every valid game with its number, name, opening and kind', () => {
    const { games } = mustImport(FILE, 'white', 'all');
    expect(games.map(({ game, name, kind }) => [game, name, kind])).toEqual([
      [1, 'Italian', 'line'],
      [2, 'Test 1', 'test'],
      [4, 'Linares', 'played'],
      [5, 'Giuoco', 'line'],
    ]);
    expect(games.map((g) => g.opening)).toEqual([
      'Italian Game',
      'Scotch Game',
      "Queen's Pawn Game",
      'Italian Game: Giuoco Piano',
    ]);
    expect(games.every((g) => g.selected)).toBe(true);
  });

  it('takes every game by default when no selection is given', () => {
    const { graph, skipped } = mustImport(FILE, 'white');
    expect(graph.variations).toHaveLength(3);
    expect(skipped).toEqual([
      { game: 2, reason: 'pgn.secondAnswer', san: 'd4', move: 3 },
      ILLEGAL,
      { game: 4, reason: 'pgn.secondAnswer', san: 'd4', move: 1 },
    ]);
  });

  it('leaves tests and played games out of the default selection, with their second answers', () => {
    const { graph, skipped, pgnGames, games } = mustImport(
      FILE,
      'white',
      'default',
    );
    expect(games.map((g) => [g.game, g.selected])).toEqual([
      [1, true],
      [2, false],
      [4, false],
      [5, true],
    ]);
    expect(skipped).toEqual([ILLEGAL]);
    expect(pgnGames).toEqual({ c1: 1, c2: 5 });
    expect(graph.moves.map((m) => m.san)).not.toContain('d4');
  });

  it('takes only the games numbered, kept at their numbers in the file', () => {
    // The test alone: its 3. d4 is no longer a second answer to 3. Bc4.
    const { graph, skipped, pgnGames } = mustImport(FILE, 'white', [2]);
    expect(pgnGames).toEqual({ c1: 2 });
    expect(skipped).toEqual([ILLEGAL]);
    expect(graph.moves.map((m) => m.san)).toEqual([
      'e4',
      'e5',
      'Nf3',
      'Nc6',
      'd4',
    ]);
  });

  it('still skips second answers between the games selected', () => {
    const { pgnGames, skipped } = mustImport(FILE, 'white', [5, 4]);
    expect(pgnGames).toEqual({ c1: 4 });
    expect(skipped).toEqual([
      ILLEGAL,
      { game: 5, reason: 'pgn.secondAnswer', san: 'e4', move: 1 },
    ]);
  });

  it('names the games over the whole file, whichever are selected', () => {
    const all = mustImport(FILE, 'white', 'all').games.map((g) => g.name);
    const some = mustImport(FILE, 'white', [5]).games.map((g) => g.name);
    expect(some).toEqual(all);
  });

  it('gives a game from a set-up position no opening', () => {
    const { games } = mustImport(`${AFTER_E4_E5_TAG}\n\n2. Nf3 Nc6 *`, 'white');
    expect(games).toEqual([
      {
        game: 1,
        name: null,
        opening: null,
        eco: null,
        kind: 'line',
        selected: true,
        // A position key has no move counter: numbered from its root (R-268).
        line: { lead: '1. Nf3', move: '1... Nc6', within: null, fullMoves: 1 },
      },
    ]);
  });

  it.each([
    ['no game', []],
    ['only a game that cannot be used', [3]],
  ])(
    'refuses a selection of %s, listing the games and the skipped ones',
    (_, selection) => {
      const r = importPgn(FILE, 'white', selection);
      expect(r.ok).toBe(false);
      if (r.ok || r.refusal.reason !== 'pgn.noGameSelected') return;
      expect(r.refusal.games.map((g) => [g.game, g.selected])).toEqual([
        [1, false],
        [2, false],
        [4, false],
        [5, false],
      ]);
      expect(r.refusal.skipped).toEqual([ILLEGAL]);
    },
  );

  it('refuses a file of played games only, by default, as no game selected', () => {
    const r = importPgn(
      '[White "A"]\n[Black "B"]\n[Result "0-1"]\n\n1. e4 e5 0-1',
      'white',
      'default',
    );
    expect(r.ok ? null : r.refusal.reason).toBe('pgn.noGameSelected');
  });

  it.each([[[0]], [[6]], [[1.5]], [[1, 6]]])(
    'refuses a selection %j naming a game the file does not have',
    (selection) => {
      expect(importPgn(FILE, 'white', selection)).toEqual({
        ok: false,
        refusal: { reason: 'pgn.gameNotInFile' },
      });
    },
  );

  it('still refuses a file with no valid game as such, whatever the selection', () => {
    const r = importPgn('1. e4 e5 2. Ke3 *', 'white', []);
    expect(r.ok ? null : r.refusal.reason).toBe('pgn.noValidGames');
  });
});
