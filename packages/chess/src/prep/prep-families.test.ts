// Pre-game prep's families (R-326, R-327): the opponent's games by opening
// family against the Player's lines, and the families the Player's own
// repertoires cover when no game was found.
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import { positionKey, START_KEY } from '../position-key';
import { addVariation } from '../repertoire/edit';
import { emptyGraph, type Side } from '../repertoire/graph';
import type { TrainingRepertoire } from '../training/scope';
import { ecoEntryId, openingOfGame } from './opening-of';
import {
  coveredFamilies,
  gameFamily,
  prepFamilies,
  prepMeetings,
  type PrepGame,
} from './prep-families';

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

function keyAfter(...moves: string[]): string {
  const chess = new Chess();
  for (const san of moves) chess.move(san);
  return positionKey(chess.fen());
}

function idOf(eco: string, name: string | null): number {
  const entry = openingOfGame(eco, name);
  if (entry === null) throw new Error(eco);
  return ecoEntryId(entry);
}

const WHITE = rep(
  '1. e4 c5 2. c3 d5 3. exd5 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 *',
  'white',
);

const NAJDORF: PrepGame = {
  eco: 'B90',
  opening: 'Sicilian Defense: Najdorf Variation',
};
const SICILIAN: PrepGame = { eco: 'B20', opening: null };
const CARO_KANN: PrepGame = { eco: 'B10', opening: 'Caro-Kann Defense' };
const FRENCH: PrepGame = { eco: 'C00', opening: 'French Defense' };
const UNKNOWN: PrepGame = { eco: 'Z99', opening: 'Nowhere Opening' };
const NO_CODE: PrepGame = { eco: null, opening: null };

describe('prepFamilies (R-326)', () => {
  const games = [
    NAJDORF,
    CARO_KANN,
    UNKNOWN,
    SICILIAN,
    FRENCH,
    CARO_KANN,
    NO_CODE,
  ];
  const rows = prepFamilies(games, [WHITE], 'white');

  it('orders families largest first, ties by name, "Other" last', () => {
    expect(rows.map((r) => [r.family, r.games])).toEqual([
      ['Caro-Kann Defense', 2],
      ['Sicilian Defense', 2],
      ['French Defense', 1],
      ['Nowhere Opening', 1],
      [null, 1],
    ]);
    expect(rows.map((r) => r.share)).toEqual([
      2 / 7,
      2 / 7,
      1 / 7,
      1 / 7,
      1 / 7,
    ]);
  });
  it("gives a prepared family its entries, meeting points and the Player's variations", () => {
    expect(rows[1]).toEqual({
      family: 'Sicilian Defense',
      games: 2,
      share: 2 / 7,
      // Both games meet the Player's lines at 1... c5: one entry is kept
      // for that meeting point, the first game's.
      entries: [idOf('B90', 'Sicilian Defense: Najdorf Variation')],
      meetings: [keyAfter('e4', 'c5')],
      lines: [{ repertoireId: 'r', variationId: 'c1' }],
      noLine: null,
      notMet: false,
      noRepertoire: false,
      unmatched: false,
      checkable: true,
      ticked: true,
    });
  });
  it('flags a family with no line, naming the move, unticked', () => {
    expect(rows[0]).toEqual({
      family: 'Caro-Kann Defense',
      games: 2,
      share: 2 / 7,
      entries: [],
      meetings: [],
      lines: [],
      noLine: {
        key: keyAfter('e4'),
        move: { san: 'c6', ply: 1, line: ['e4', 'c6'] },
      },
      notMet: false,
      noRepertoire: false,
      unmatched: false,
      checkable: false,
      ticked: false,
    });
  });
  it('keeps a named game the table does not match in its own family: counted, unmatched, nothing to check (#529)', () => {
    expect(rows[3]).toEqual({
      family: 'Nowhere Opening',
      games: 1,
      share: 1 / 7,
      entries: [],
      meetings: [],
      lines: [],
      noLine: null,
      notMet: false,
      noRepertoire: false,
      unmatched: true,
      checkable: false,
      ticked: false,
    });
  });
  it('counts a game with neither a name nor an entry under "Other", never checkable', () => {
    expect(rows[4]).toMatchObject({
      family: null,
      entries: [],
      noLine: null,
      notMet: false,
      unmatched: false,
      checkable: false,
      ticked: false,
    });
  });
  it("groups by the game's Lichess name, the taxonomy entry giving only the meeting point (#529)", () => {
    // The table names C42 "Petrov's Defense"; Lichess calls it the Russian Game.
    const russian = { eco: 'C42', opening: 'Russian Game' };
    const petrov = rep('1. e4 e5 2. Nf3 Nf6 3. Nxe5 d6 *', 'black');
    const [row] = prepFamilies([russian, russian], [petrov], 'black');
    expect(row).toMatchObject({
      family: 'Russian Game',
      games: 2,
      entries: [idOf('C42', null)],
      meetings: [keyAfter('e4', 'e5', 'Nf3', 'Nf6')],
      unmatched: false,
      checkable: true,
      ticked: true,
    });
  });
  it('matches a name with no ECO code and groups an ECO-only game by its entry (#529)', () => {
    const named = { eco: null, opening: 'Sicilian Defense: Najdorf Variation' };
    expect(prepFamilies([named, SICILIAN], [WHITE], 'white')).toEqual([
      {
        family: 'Sicilian Defense',
        games: 2,
        share: 1,
        entries: [idOf('B90', 'Sicilian Defense: Najdorf Variation')],
        meetings: [keyAfter('e4', 'c5')],
        lines: [{ repertoireId: 'r', variationId: 'c1' }],
        noLine: null,
        notMet: false,
        noRepertoire: false,
        unmatched: false,
        checkable: true,
        ticked: true,
      },
    ]);
  });
  it('keeps a family checkable when only some of its games are not in the table', () => {
    const odd = { eco: null, opening: 'Sicilian Defense: No Such Line' };
    const [row] = prepFamilies([odd, SICILIAN], [WHITE], 'white');
    expect(row).toMatchObject({
      family: 'Sicilian Defense',
      games: 2,
      unmatched: false,
      checkable: true,
    });
  });
  it('keeps a family with prepared and flagged games tickable, with its flag', () => {
    const black = rep('1. e4 c5 2. Nf3 d6 3. d4 cxd4 *', 'black');
    const [row] = prepFamilies(
      [SICILIAN, NAJDORF, { eco: 'B22', opening: null }],
      [black],
      'black',
    );
    expect(row).toMatchObject({
      family: 'Sicilian Defense',
      games: 3,
      entries: [idOf('B20', null)],
      meetings: [keyAfter('e4', 'c5')],
      checkable: true,
      ticked: true,
    });
    // The Najdorf line stops at 4. Nxd4, which has no reply; the Alapin
    // at 2. c3. The first flagged game names its move.
    expect(row?.noLine?.move.line).toEqual([
      'e4',
      'c5',
      'Nf3',
      'd6',
      'd4',
      'cxd4',
      'Nxd4',
    ]);
  });
  it("marks a family the Player's own first move avoids as not met: counted, not checkable, no lines", () => {
    const queens = rep('1. d4 d5 2. c4 *', 'white', 'q');
    const rows = prepFamilies([NAJDORF, SICILIAN, FRENCH], [queens], 'white');
    expect(rows[0]).toEqual({
      family: 'Sicilian Defense',
      games: 2,
      share: 2 / 3,
      entries: [],
      meetings: [],
      lines: [],
      noLine: null,
      notMet: true,
      noRepertoire: false,
      unmatched: false,
      checkable: false,
      ticked: false,
    });
    expect(prepMeetings([idOf('B20', null)], [queens], 'white')).toEqual(
      new Set(),
    );
  });
  it('keeps a family with not-met and prepared games checkable, the not-met games counted', () => {
    // The Borg Defense is 1. e4 g5 (avoided by 1. d4) and 1. d4 g5 (met).
    const queens = rep('1. d4 d5 2. c4 *\n\n1. d4 g5 2. Bxg5 *', 'white', 'q');
    const borgGambit = { eco: 'A40', opening: 'Borg Defense: Borg Gambit' };
    const rows = prepFamilies(
      [{ eco: 'B00', opening: 'Borg Defense' }, borgGambit],
      [queens],
      'white',
    );
    expect(rows).toEqual([
      {
        family: 'Borg Defense',
        games: 2,
        share: 1,
        entries: [idOf('A40', 'Borg Defense: Borg Gambit')],
        meetings: [keyAfter('d4', 'g5')],
        lines: [{ repertoireId: 'q', variationId: 'c2' }],
        noLine: null,
        notMet: false,
        noRepertoire: false,
        unmatched: false,
        checkable: true,
        ticked: true,
      },
    ]);
  });
  it('flags every family when the Player has no repertoire of the side', () => {
    const rows = prepFamilies([NAJDORF, CARO_KANN, NO_CODE], [WHITE], 'black');
    expect(rows.map((r) => [r.family, r.noRepertoire])).toEqual([
      ['Caro-Kann Defense', true],
      ['Sicilian Defense', true],
      // "Other" matches no entry, so nothing is met there at all.
      [null, false],
    ]);
    expect(rows[0]).toMatchObject({
      entries: [],
      lines: [],
      noLine: null,
      notMet: false,
      checkable: false,
      ticked: false,
    });
  });
  it('flags no repertoire when the side holds only an empty variation (#527)', () => {
    const empty: TrainingRepertoire = {
      id: 'e',
      graph: addVariation(emptyGraph('white'), START_KEY).graph,
      paused: false,
    };
    const [row] = prepFamilies([NAJDORF], [empty], 'white');
    expect(row).toMatchObject({
      noRepertoire: true,
      noLine: null,
      notMet: false,
      checkable: false,
      ticked: false,
    });
    expect(coveredFamilies([empty], 'white')).toEqual([]);
  });
  it('names the first move, not a missing repertoire, when the lines are rooted elsewhere', () => {
    const [row] = prepFamilies(
      [NAJDORF],
      [
        rep(
          '[FEN "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1"]\n\n1... d5 2. c4 *',
          'white',
        ),
      ],
      'white',
    );
    expect(row).toMatchObject({
      noRepertoire: false,
      noLine: {
        key: START_KEY,
        move: { san: 'e4', ply: 0, line: ['e4'] },
      },
      notMet: false,
      checkable: false,
    });
  });
  it('meets through an assigned repertoire and not a paused one', () => {
    const caro = '1. e4 c6 2. d4 d5 *';
    const assigned = prepFamilies(
      [CARO_KANN],
      [WHITE, rep(caro, 'white', 'a')],
      'white',
    );
    expect(assigned[0]).toMatchObject({
      checkable: true,
      lines: [{ repertoireId: 'a', variationId: 'c1' }],
    });
    const paused = prepFamilies(
      [CARO_KANN],
      [WHITE, rep(caro, 'white', 'a', true)],
      'white',
    );
    expect(paused[0]?.checkable).toBe(false);
  });
  it('gives no rows for no games', () => {
    expect(prepFamilies([], [WHITE], 'white')).toEqual([]);
  });
});

describe('coveredFamilies (R-327)', () => {
  const own = rep(
    '1. e4 c5 2. c3 d5 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 *\n\n1. e4 e6 2. d4 d5 *',
    'white',
  );
  const assigned = rep('1. e4 c5 2. c3 d5 3. exd5 Qxd5 *', 'white', 'a');
  const queens = rep('1. d4 d5 2. c4 *', 'white', 'q');

  it("names the Player's variations by their main line, grouped by family, none ticked", () => {
    const rows = coveredFamilies([own, assigned, queens], 'white');
    expect(rows.map((r) => [r.family, r.variations, r.ticked])).toEqual([
      ['Sicilian Defense', 2, false],
      ['French Defense', 1, false],
      ["Queen's Gambit", 1, false],
      ['Ruy Lopez', 1, false],
    ]);
    expect(rows.every((r) => r.checkable)).toBe(true);
  });
  it('gives each family the entries and meeting points a prep check asks through', () => {
    const [sicilian] = coveredFamilies([own, assigned], 'white');
    expect(sicilian?.entries).toHaveLength(2);
    expect(sicilian?.meetings).toEqual([
      // The Alapin (2. c3) and its Barmen Defense (3... Qxd5).
      keyAfter('e4', 'c5', 'c3'),
      keyAfter('e4', 'c5', 'c3', 'd5', 'exd5', 'Qxd5'),
    ]);
    expect(sicilian?.lines).toEqual([
      { repertoireId: 'r', variationId: 'c1' },
      { repertoireId: 'a', variationId: 'c1' },
    ]);
    expect(
      prepMeetings(sicilian?.entries ?? [], [own, assigned], 'white'),
    ).toEqual(new Set(sicilian?.meetings));
  });
  it('leaves out paused repertoires, the other side and unnamed variations', () => {
    const bare = rep(
      '[FEN "8/8/8/4k3/8/8/4K3/8 w - - 0 1"]\n\n1. Kf2 Kf4 *',
      'white',
      'e',
    );
    const pausedRep = rep('1. d4 d5 2. c4 *', 'white', 'p', true);
    const black = rep('1. e4 c5 *', 'black', 'b');
    expect(coveredFamilies([bare, pausedRep, black], 'white')).toEqual([]);
  });
});

describe('prepMeetings', () => {
  it('recomputes the meeting points of entry ids from the repertoires as they are', () => {
    const ids = [
      idOf('B90', 'Sicilian Defense: Najdorf Variation'),
      idOf('B20', null),
      idOf('B10', 'Caro-Kann Defense'),
      -1,
    ];
    expect(prepMeetings(ids, [WHITE], 'white')).toEqual(
      new Set([keyAfter('e4', 'c5')]),
    );
    expect(prepMeetings(ids, [], 'white')).toEqual(new Set());
  });
});

describe('gameFamily (R-189, #529, R-328)', () => {
  it.each([
    ['B90', 'Sicilian Defense: Najdorf Variation', 'Sicilian Defense'],
    [null, 'Russian Game: Three Knights Game', 'Russian Game'],
    ['C42', 'Russian Game', 'Russian Game'],
    ['B90', null, 'Sicilian Defense'],
    ['B90', ': no family', 'Sicilian Defense'],
  ])('reads ECO %j and name %j as the family %j', (eco, name, family) => {
    expect(gameFamily(eco, name)).toBe(family);
  });

  it.each([
    [null, null],
    ['Z99', null],
    [null, ': no family'],
  ])('gives "Other" (null) for ECO %j and name %j', (eco, name) => {
    expect(gameFamily(eco, name)).toBeNull();
  });
});
