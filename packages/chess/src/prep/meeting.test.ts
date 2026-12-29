// The meeting point (R-326): an opponent's opening walked by position key
// through the Player's repertoires of one side, stopping at the deepest
// position they reach.
import { Chess } from 'chess.js';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { EcoEntry } from '../openings/data/eco';
import { importPgn } from '../pgn/import-pgn';
import { positionKey, START_KEY } from '../position-key';
import { addVariation } from '../repertoire/edit';
import { emptyGraph, type Side } from '../repertoire/graph';
import type { TrainingRepertoire } from '../training/scope';
import { meetingPoint, sideLines, variationsReaching } from './meeting';
import { ECO_ENTRY_COUNT, ecoEntryById, openingOfGame } from './opening-of';

/** A repertoire of `side` from `pgn`, one variation per game. */
function rep(
  pgn: string,
  side: Side,
  id = 'r',
  paused = false,
): TrainingRepertoire {
  const imported = importPgn(pgn, side);
  if (!imported.ok) throw new Error(imported.refusal.reason);
  return { id, graph: imported.value.graph, paused };
}

/** A repertoire of `side` whose one variation, rooted after `before`, is `pgn`. */
function rootedAfter(
  before: readonly string[],
  pgn: string,
  side: Side,
): TrainingRepertoire {
  const chess = new Chess();
  for (const san of before) chess.move(san);
  return rep(`[FEN "${chess.fen()}"]\n\n${pgn}`, side, 'rooted');
}

/** A repertoire of `side` holding one empty variation rooted at `rootKey`. */
function emptyRep(side: Side, rootKey: string): TrainingRepertoire {
  return {
    id: 'empty',
    graph: addVariation(emptyGraph(side), rootKey).graph,
    paused: false,
  };
}

/** The key after `moves` from the start. */
function keyAfter(...moves: string[]): string {
  const chess = new Chess();
  for (const san of moves) chess.move(san);
  return positionKey(chess.fen());
}

function entry(eco: string, name: string): EcoEntry {
  const found = openingOfGame(eco, name);
  if (found === null) throw new Error(name);
  return found;
}

/** A PGN of `moves` from the start, numbered. */
const pgnOf = (moves: readonly string[]): string =>
  `${moves
    .map((san, ply) => (ply % 2 === 0 ? `${String(ply / 2 + 1)}. ${san}` : san))
    .join(' ')} *`;

const NAJDORF = entry('B90', 'Sicilian Defense: Najdorf Variation');
const CARO_KANN = entry('B10', 'Caro-Kann Defense');
const ZUKERTORT = entry('D02', "Queen's Pawn Game: Zukertort Variation");

// Alapin against the Sicilian; Ruy Lopez against 1... e5.
const WHITE = rep(
  '1. e4 c5 2. c3 d5 3. exd5 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 *',
  'white',
);

describe('meetingPoint', () => {
  it("counts the Player's own deviation as prepared where they are to move", () => {
    // 2. c3 against a Najdorf player still meets the Sicilian at 1... c5.
    expect(meetingPoint(NAJDORF, sideLines([WHITE], 'white'))).toEqual({
      kind: 'prepared',
      key: keyAfter('e4', 'c5'),
    });
  });
  it('flags the opponent move the Player has no reply to, named', () => {
    expect(meetingPoint(CARO_KANN, sideLines([WHITE], 'white'))).toEqual({
      kind: 'noLine',
      key: keyAfter('e4'),
      move: { san: 'c6', ply: 1, line: ['e4', 'c6'] },
    });
  });
  it('follows a transposition into the entry by position key', () => {
    // 1. Nf3 d5 2. d4 reaches 1. d4 d5 2. Nf3, the entry's last position.
    const reti = rep('1. Nf3 d5 2. d4 Nf6 3. c4 *', 'white');
    expect(meetingPoint(ZUKERTORT, sideLines([reti], 'white'))).toEqual({
      kind: 'prepared',
      key: ZUKERTORT.key,
    });
  });
  it("flags the opponent's next move after a line ending on the Player's own move", () => {
    const black = rep('1. e4 c5 2. Nf3 d6 *', 'black');
    expect(meetingPoint(NAJDORF, sideLines([black], 'black'))).toEqual({
      kind: 'noLine',
      key: keyAfter('e4', 'c5', 'Nf3', 'd6'),
      move: {
        san: 'd4',
        ply: 4,
        line: ['e4', 'c5', 'Nf3', 'd6', 'd4'],
      },
    });
  });
  it("flags White's first move when the Player of Black has no line against it", () => {
    const dutch = rep('1. d4 f5 2. c4 Nf6 *', 'black');
    expect(meetingPoint(NAJDORF, sideLines([dutch], 'black'))).toEqual({
      kind: 'noLine',
      key: START_KEY,
      move: { san: 'e4', ply: 0, line: ['e4'] },
    });
  });
  it("does not meet an opening the Player of White's own first move avoids", () => {
    const queens = rep('1. d4 d5 2. c4 *', 'white');
    expect(meetingPoint(NAJDORF, sideLines([queens], 'white'))).toEqual({
      kind: 'notMet',
    });
  });
  it('meets no repertoire when the Player has none of the side', () => {
    expect(meetingPoint(NAJDORF, sideLines([], 'white'))).toEqual({
      kind: 'noRepertoire',
    });
    expect(meetingPoint(NAJDORF, sideLines([], 'black'))).toEqual({
      kind: 'noRepertoire',
    });
  });
  it('meets no repertoire when every variation of the side is empty (#527)', () => {
    const empty = emptyRep('white', START_KEY);
    expect(meetingPoint(NAJDORF, sideLines([empty], 'white'))).toEqual({
      kind: 'noRepertoire',
    });
    expect(sideLines([empty], 'white').positions).toEqual(new Set());
  });
  it('flags 1. e4 when the empty start variation sits beside lines rooted elsewhere (#527)', () => {
    // 1. d4 lines rooted after 1. d4 d5: the start is reached by no move.
    const queens = rootedAfter(['d4', 'd5'], '2. c4 e6 *', 'white');
    const lines = sideLines([emptyRep('white', START_KEY), queens], 'white');
    expect(meetingPoint(NAJDORF, lines)).toEqual({
      kind: 'noLine',
      key: START_KEY,
      move: { san: 'e4', ply: 0, line: ['e4'] },
    });
  });
  it('meets the Sicilian through a White repertoire rooted after 1. e4, and flags what it lacks', () => {
    const afterE4 = rootedAfter(['e4'], '1... c5 2. c3 *', 'white');
    const lines = sideLines([afterE4], 'white');
    expect(meetingPoint(NAJDORF, lines)).toEqual({
      kind: 'prepared',
      key: keyAfter('e4', 'c5'),
    });
    expect(meetingPoint(CARO_KANN, lines)).toEqual({
      kind: 'noLine',
      key: keyAfter('e4'),
      move: { san: 'c6', ply: 1, line: ['e4', 'c6'] },
    });
  });
  it("flags White's first move against an entry a White repertoire rooted elsewhere never reaches", () => {
    const afterE4 = rootedAfter(['e4'], '1... c5 2. c3 *', 'white');
    expect(meetingPoint(ZUKERTORT, sideLines([afterE4], 'white'))).toEqual({
      kind: 'noLine',
      key: START_KEY,
      move: { san: 'd4', ply: 0, line: ['d4'] },
    });
  });
  it('reads only the repertoires of the side, and not paused ones', () => {
    const black = rep('1. e4 c6 2. d4 d5 *', 'black');
    const paused = rep('1. e4 c6 2. d4 d5 *', 'white', 'p', true);
    expect(
      meetingPoint(CARO_KANN, sideLines([black, paused], 'white')),
    ).toEqual({ kind: 'noRepertoire' });
  });
  it('meets through an assigned repertoire as through an own one', () => {
    const assigned = rep('1. e4 c6 2. d4 d5 *', 'white', 'assigned');
    expect(
      meetingPoint(CARO_KANN, sideLines([WHITE, assigned], 'white')),
    ).toEqual({ kind: 'prepared', key: CARO_KANN.key });
  });
  it('meets any entry at its end in a repertoire made of its own line', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: ECO_ENTRY_COUNT - 1 }),
        fc.constantFrom<Side>('white', 'black'),
        (id, side) => {
          const named = ecoEntryById(id) ?? NAJDORF;
          const lines = sideLines([rep(pgnOf(named.moves), side)], side);
          expect(meetingPoint(named, lines)).toEqual({
            kind: 'prepared',
            key: named.key,
          });
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('variationsReaching', () => {
  it('names the variations holding any of the keys, in order', () => {
    const lines = sideLines(
      [WHITE, rep('1. e4 e6 2. d4 *\n\n1. e4 c5 2. Nf3 *', 'white', 'r2')],
      'white',
    );
    expect(variationsReaching(lines, new Set([keyAfter('e4', 'c5')]))).toEqual([
      { repertoireId: 'r', variationId: 'c1' },
      { repertoireId: 'r2', variationId: 'c2' },
    ]);
    expect(
      variationsReaching(
        lines,
        new Set([keyAfter('e4', 'e6'), keyAfter('e4', 'e5')]),
      ),
    ).toEqual([
      { repertoireId: 'r', variationId: 'c2' },
      { repertoireId: 'r2', variationId: 'c1' },
    ]);
    expect(variationsReaching(lines, new Set([START_KEY]))).toHaveLength(4);
    expect(variationsReaching(lines, new Set())).toEqual([]);
  });
});
