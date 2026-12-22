import { describe, expect, it } from 'vitest';
import type { GameKind } from './game-kind';
import { gameGroups, type GroupedGame } from './game-groups';

const game = (
  number: number,
  kind: GameKind,
  opening: string | null = null,
  eco: string | null = null,
): GroupedGame => ({ game: number, kind, opening, eco });

const LONDON = 'Queen’s Pawn Game: London System';
const JOBAVA = 'Rapport-Jobava System';

const heads = (games: readonly GroupedGame[]) =>
  gameGroups(games).map(({ kind, name, eco, games: numbers }) => [
    kind,
    name,
    eco,
    numbers,
  ]);

describe('gameGroups (R-325)', () => {
  it('groups lines by opening name and ECO code, in order of their first game', () => {
    expect(
      heads([
        game(1, 'line', JOBAVA, 'D01'),
        game(2, 'line', LONDON, 'D02'),
        game(3, 'line', JOBAVA, 'D01'),
        game(4, 'line', LONDON, 'D02'),
      ]),
    ).toEqual([
      ['opening', JOBAVA, 'D01', [1, 3]],
      ['opening', LONDON, 'D02', [2, 4]],
    ]);
  });

  it('keeps apart openings sharing a name or an ECO code but not both', () => {
    expect(
      heads([
        game(1, 'line', 'Horwitz Defense', 'A40'),
        game(2, 'line', 'Modern Defense', 'A40'),
        game(3, 'line', 'Horwitz Defense', 'A41'),
      ]),
    ).toEqual([
      ['opening', 'Horwitz Defense', 'A40', [1]],
      ['opening', 'Modern Defense', 'A40', [2]],
      ['opening', 'Horwitz Defense', 'A41', [3]],
    ]);
  });

  it('puts the tests, then the played games, last, each one group whatever their opening', () => {
    expect(
      heads([
        game(1, 'played', JOBAVA, 'D01'),
        game(2, 'test', JOBAVA, 'D01'),
        game(3, 'line', JOBAVA, 'D01'),
        game(4, 'test', LONDON, 'D02'),
        game(5, 'played'),
      ]),
    ).toEqual([
      ['opening', JOBAVA, 'D01', [3]],
      ['test', null, null, [2, 4]],
      ['played', null, null, [1, 5]],
    ]);
  });

  it('gathers the lines reaching no opening in one group, in file order among the openings', () => {
    expect(
      heads([game(1, 'line'), game(2, 'line', JOBAVA, 'D01'), game(3, 'line')]),
    ).toEqual([
      ['other', null, null, [1, 3]],
      ['opening', JOBAVA, 'D01', [2]],
    ]);
  });

  it('gives each group its own key', () => {
    const keys = gameGroups([
      game(1, 'line', JOBAVA, 'D01'),
      game(2, 'line'),
      game(3, 'test'),
      game(4, 'played'),
    ]).map((group) => group.key);
    expect(new Set(keys).size).toBe(4);
  });

  it('lists no group for no game', () => {
    expect(gameGroups([])).toEqual([]);
  });
});
