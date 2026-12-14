import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import { positionKey, START_KEY } from '../position-key';
import { moveKey, type RepertoireGraph, type Side } from '../repertoire/graph';
import {
  coverOf,
  firstMistake,
  gameTrace,
  TRACE_POSITIONS_MAX,
  type GameTrace,
} from './game-trace';
import type { TrainingRepertoire } from './scope';

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

const repertoire = (
  id: string,
  pgn: string,
  side: Side,
  paused = false,
): TrainingRepertoire => ({ id, graph: graph(pgn, side), paused });

const AFTER_E4 = positionKey(
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
);
const AFTER_E4_E5 = positionKey(
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
);

describe('gameTrace', () => {
  it('lists the positions where it is the white player to move, with the move played', () => {
    expect(gameTrace(['e4', 'e5', 'Nf3'], 'white')).toEqual([
      { key: START_KEY, san: 'e4' },
      { key: AFTER_E4_E5, san: 'Nf3' },
    ]);
  });

  it('lists the black player positions, the last reached one without a move', () => {
    expect(gameTrace(['e4', 'e5', 'Nf3'], 'black')).toEqual([
      { key: AFTER_E4, san: 'e5' },
      {
        key: positionKey(
          'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
        ),
        san: null,
      },
    ]);
  });

  it('stops at a move that is not legal', () => {
    expect(gameTrace(['e4', 'Ke2', 'Nf3'], 'white')).toEqual([
      { key: START_KEY, san: 'e4' },
    ]);
  });

  it('keeps at most the first positions of a long game', () => {
    const shuffle = Array.from({ length: 40 }, () => [
      'Nf3',
      'Nf6',
      'Ng1',
      'Ng8',
    ]).flat();
    const trace = gameTrace(shuffle, 'white');
    expect(trace).toHaveLength(TRACE_POSITIONS_MAX);
    expect(trace[2]).toEqual({ key: START_KEY, san: 'Nf3' });
  });
});

const whiteRep = repertoire('w', '1. e4 e5 2. Nf3 Nc6 3. Bc4 *', 'white');
const coverW = coverOf([whiteRep], 'white');

describe('coverOf', () => {
  it('holds the player moves of the repertoires of the side, by position', () => {
    expect(coverW.get(START_KEY)).toEqual(new Set(['e4']));
    expect(coverW.get(AFTER_E4)).toBeUndefined();
  });

  it('leaves out repertoires of the other side and paused ones', () => {
    const black = repertoire('b', '1. e4 c5 *', 'black');
    const paused = repertoire('p', '1. d4 *', 'white', true);
    const cover = coverOf([black, paused], 'white');
    expect(cover.size).toBe(0);
  });

  it('joins the moves several repertoires give in one position', () => {
    const other = repertoire('o', '1. d4 *', 'white');
    expect(coverOf([whiteRep, other], 'white').get(START_KEY)).toEqual(
      new Set(['e4', 'd4']),
    );
  });
});

const trace = (moves: string[], side: Side): GameTrace =>
  gameTrace(moves, side);

describe('firstMistake', () => {
  it('finds none when the player follows the repertoire', () => {
    expect(
      firstMistake(trace(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], 'white'), coverW),
    ).toBeNull();
  });

  it('names the position, the move played and the repertoire move', () => {
    expect(
      firstMistake(trace(['e4', 'e5', 'Bc4', 'Nc6'], 'white'), coverW),
    ).toEqual({
      fromKey: AFTER_E4_E5,
      played: 'Bc4',
      expected: [moveKey(AFTER_E4_E5, 'Nf3')],
    });
  });

  it('counts only the first mistake of a game', () => {
    const mistake = firstMistake(
      trace(['d4', 'e5', 'e4', 'Nc6'], 'white'),
      coverW,
    );
    expect(mistake?.fromKey).toBe(START_KEY);
  });

  it('is not a mistake when the opponent leaves the book (R-57)', () => {
    expect(
      firstMistake(trace(['e4', 'c5', 'Nf3', 'd6'], 'white'), coverW),
    ).toBeNull();
  });

  it('finds a mistake in a position reached by transposition', () => {
    const rep = repertoire('t', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *', 'black');
    const cover = coverOf([rep], 'black');
    // 1. Nf3 Nc6 2. e4 e5 3. Bc4 reaches the repertoire's position after 3. Bc4.
    const mistake = firstMistake(
      trace(['Nf3', 'Nc6', 'e4', 'e5', 'Bc4', 'd6'], 'black'),
      cover,
    );
    const position = positionKey(
      'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
    );
    expect(mistake).toEqual({
      fromKey: position,
      played: 'd6',
      expected: [moveKey(position, 'Bc5')],
    });
  });

  it('reads the player side of the trace, never the opponent moves', () => {
    const black = repertoire('b', '1. e4 c5 2. Nf3 d6 *', 'black');
    const cover = coverOf([black], 'black');
    expect(firstMistake(trace(['e4', 'c5', 'd4'], 'black'), cover)).toBeNull();
    expect(firstMistake(trace(['e4', 'e5'], 'black'), cover)).toEqual({
      fromKey: AFTER_E4,
      played: 'e5',
      expected: [moveKey(AFTER_E4, 'c5')],
    });
  });

  it('is never a move the cover holds', () => {
    const moves = fc.constantFrom('e4', 'd4', 'c4', 'Nf3');
    fc.assert(
      fc.property(moves, (first) => {
        const mistake = firstMistake(trace([first], 'white'), coverW);
        expect(mistake === null).toBe(first === 'e4');
      }),
    );
  });
});
