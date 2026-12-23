// The prep check's moves (R-326): the self-test scoped to the lines through
// meeting points: the moves leading to one and every continuation after it,
// each key once, in line order, across the Player's repertoires of a side.
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import { positionKey, START_KEY } from '../position-key';
import type { Side } from '../repertoire/graph';
import type { TrainingRepertoire } from './scope';
import { prepCheckItems, selfTestItems } from './self-test';
import { movesThrough } from './through';

function rep(
  pgn: string,
  side: Side,
  id: string,
  paused = false,
): TrainingRepertoire {
  const imported = importPgn(pgn, side);
  if (!imported.ok) throw new Error(imported.refusal.reason);
  return { id, graph: imported.value.graph, paused };
}

function keyAfter(...moves: string[]): string {
  const chess = new Chess();
  for (const san of moves) chess.move(san);
  return positionKey(chess.fen());
}

const shown = (items: readonly { repertoireId: string; san: string }[]) =>
  items.map((i) => `${i.repertoireId} ${i.san}`);

// The Alapin with two replies to it, and the Ruy Lopez.
const ALAPIN = rep(
  '1. e4 c5 2. c3 d5 3. exd5 Qxd5 4. d4 *\n\n' +
    '1. e4 c5 2. c3 Nf6 3. e5 *\n\n' +
    '1. e4 e5 2. Nf3 Nc6 3. Bb5 *',
  'white',
  'a',
);
// The same Alapin line further, and the Caro-Kann.
const DEEPER = rep(
  '1. e4 c5 2. c3 d5 3. exd5 Qxd5 4. d4 Nf6 5. Nf3 *\n\n1. e4 c6 2. d4 d5 *',
  'white',
  'b',
);
const SICILIAN = new Set([keyAfter('e4', 'c5')]);

describe('prepCheckItems (R-326)', () => {
  it('asks the moves to a meeting point and every continuation, each key once, across repertoires', () => {
    expect(
      shown(
        prepCheckItems({ repertoires: [ALAPIN, DEEPER] }, 'white', SICILIAN),
      ),
    ).toEqual(['a e4', 'a c3', 'a exd5', 'a d4', 'a e5', 'b Nf3']);
  });
  it('asks the lines through a meeting point reached by a transposition', () => {
    const reti = rep('1. Nf3 d5 2. d4 Nf6 3. c4 *', 'white', 'r');
    const zukertort = new Set([keyAfter('d4', 'd5', 'Nf3')]);
    expect(
      shown(prepCheckItems({ repertoires: [reti] }, 'white', zukertort)),
    ).toEqual(['r Nf3', 'r d4', 'r c4']);
  });
  it('asks nothing of the other side or of a paused repertoire', () => {
    const black = rep('1. e4 c5 2. Nf3 d6 *', 'black', 'k');
    const paused = rep('1. e4 c5 2. Nf3 d6 3. d4 *', 'white', 'p', true);
    expect(
      prepCheckItems({ repertoires: [black, paused] }, 'white', SICILIAN),
    ).toEqual([]);
    expect(
      shown(
        prepCheckItems({ repertoires: [black, ALAPIN] }, 'black', SICILIAN),
      ),
    ).toEqual(['k c5', 'k d6']);
  });
});

describe('selfTestItems through meeting points', () => {
  const day = { repertoires: [ALAPIN, DEEPER] };
  it('asks the whole scope through the start position', () => {
    expect(selfTestItems(day, new Set([START_KEY]))).toEqual(
      selfTestItems(day),
    );
  });
  it('asks nothing through no position, or one no line reaches', () => {
    expect(selfTestItems(day, new Set())).toEqual([]);
    expect(selfTestItems(day, new Set([keyAfter('d4')]))).toEqual([]);
  });
  it('leaves a paused repertoire out of the lines through', () => {
    const paused = rep('1. e4 c5 2. Nf3 *', 'white', 'p', true);
    expect(
      shown(selfTestItems({ repertoires: [paused, ALAPIN] }, SICILIAN)),
    ).toEqual(['a e4', 'a c3', 'a exd5', 'a d4', 'a e5']);
  });
});

describe('movesThrough', () => {
  it("takes both sides' moves before and after the positions", () => {
    const through = movesThrough(
      [ALAPIN.graph],
      new Set([keyAfter('e4', 'c5', 'c3', 'Nf6')]),
    );
    expect([...through].map((k) => k.split('|')[1])).toEqual([
      'e4',
      'c5',
      'c3',
      'Nf6',
      'e5',
    ]);
  });
});
