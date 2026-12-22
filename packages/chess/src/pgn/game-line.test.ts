import { describe, expect, it } from 'vitest';
import { START_KEY } from '../position-key';
import { gameLines, type LinedGame } from './game-line';
import { importPgn } from './import-pgn';

/** Games of one file, each `[Event]`-less so none is named. */
const fileOf = (...lines: readonly string[]): string =>
  lines.map((moves) => `[Result "*"]\n\n${moves} *`).join('\n\n');

function linesOf(text: string) {
  const r = importPgn(text, 'white', 'all');
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.games.map(({ game, opening, eco, line }) => ({
    game,
    opening,
    eco,
    ...line,
  }));
}

const JOBAVA = 'Rapport-Jobava System';

/**
 * Five Rapport-Jobava games: they share 1. d4 d5 2. Nc3 Nf6 3. Bf4; game 3
 * repeats game 1, game 4 stops inside it.
 */
const FILE = fileOf(
  '1. d4 d5 2. Nc3 Nf6 3. Bf4 e6 4. e3 Bd6 5. Nb5',
  '1. d4 d5 2. Nc3 Nf6 3. Bf4 c5 4. e3',
  '1. d4 d5 2. Nc3 Nf6 3. Bf4 e6 4. e3 Bd6 5. Nb5',
  '1. d4 d5 2. Nc3 Nf6 3. Bf4 e6 4. e3',
  '1. d4 d5 2. Nc3 Nf6 3. Bf4 Bf5',
);

describe('the line each listed game is told apart by (R-325)', () => {
  const lines = linesOf(FILE);

  it('groups the games by the opening they reach, with its ECO code', () => {
    expect(lines.map((l) => [l.opening, l.eco])).toEqual(
      Array.from({ length: 5 }, () => [JOBAVA, 'D01']),
    );
  });

  it("tells the group's first game by its first move past the moves the whole group shares", () => {
    expect(lines[0]).toMatchObject({
      lead: '… 2. Nc3 Nf6 3. Bf4',
      move: '3... e6',
      within: null,
    });
  });

  it('tells a later game by its first move no earlier game shares, at a Black move', () => {
    expect(lines[1]).toMatchObject({
      lead: '… 2. Nc3 Nf6 3. Bf4',
      move: '3... c5',
      within: null,
      fullMoves: 4,
    });
    expect(lines[4]).toMatchObject({ move: '3... Bf5', within: null });
  });

  it('names the earlier game that holds the whole line of a game identical to it', () => {
    expect(lines[2]).toMatchObject({
      lead: '… 4. e3 Bd6 5. Nb5',
      move: null,
      within: 1,
      fullMoves: 5,
    });
  });

  it('names the earlier game that holds a game ending inside its line', () => {
    expect(lines[3]).toMatchObject({
      lead: '… 3. Bf4 e6 4. e3',
      move: null,
      within: 1,
      fullMoves: 4,
    });
  });

  it('tells a game that extends an earlier one by its first move past it', () => {
    const [shorter, longer] = linesOf(
      fileOf('1. d4 d5 2. Nf3 Nf6 3. Bf4', '1. d4 d5 2. Nf3 Nf6 3. Bf4 c5'),
    );
    expect(longer).toMatchObject({
      lead: '… 2. Nf3 Nf6 3. Bf4',
      move: '3... c5',
      within: null,
    });
    expect(shorter).toMatchObject({ move: '3. Bf4', within: null });
  });

  it('tells a game alone in its group by its last move, with the moves before it from the start', () => {
    const [only] = linesOf(fileOf('1. e4 c5'));
    expect(only).toMatchObject({
      opening: 'Sicilian Defense',
      eco: 'B20',
      lead: '1. e4',
      move: '1... c5',
      fullMoves: 1,
    });
  });

  it('compares a game only with the games of its own group', () => {
    const lines2 = linesOf(fileOf('1. d4 g6', '1. d4 e6'));
    expect(lines2.map((l) => [l.opening, l.lead, l.move])).toEqual([
      ["Queen's Pawn Game: Modern Defense", '1. d4', '1... g6'],
      ['Horwitz Defense', '1. d4', '1... e6'],
    ]);
  });

  it('numbers a line from a position with Black to move, counting its full moves from there', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const [game] = linesOf(`[FEN "${fen}"]\n\n1... c5 2. Nf3 Nc6 3. d4 *`);
    expect(game).toMatchObject({
      opening: null,
      eco: null,
      lead: '1... c5 2. Nf3 Nc6',
      move: '3. d4',
      fullMoves: 3,
    });
  });
});

describe('gameLines for games without moves', () => {
  const empty = (game: number): LinedGame => ({
    game,
    kind: 'line',
    opening: null,
    eco: null,
    root: START_KEY,
    line: [],
  });

  it('writes nothing for a first game with no moves, and holds a later one by it', () => {
    const told = gameLines([empty(1), empty(2)]).map((g) => g.told);
    expect(told).toEqual([
      { lead: '', move: null, within: null, fullMoves: 0 },
      { lead: '', move: null, within: 1, fullMoves: 0 },
    ]);
  });
});
