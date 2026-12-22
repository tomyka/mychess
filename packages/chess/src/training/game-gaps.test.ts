import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { legalMoves, positionAfterMove } from '../legal-moves';
import { importPgn } from '../pgn/import-pgn';
import { START_KEY } from '../position-key';
import {
  isPlayerMove,
  type RepertoireGraph,
  type Side,
} from '../repertoire/graph';
import { gameGaps, gapLines, type GapGame, type GapMistake } from './game-gaps';
import { gameTrace } from './game-trace';

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

/** The key after `moves` from the start. */
function after(...moves: string[]): string {
  let key = START_KEY;
  for (const san of moves) {
    const move = legalMoves(key).find((m) => m.san === san);
    if (move === undefined) throw new Error(`not legal: ${san}`);
    key = positionAfterMove(key, move);
  }
  return key;
}

const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date('2026-12-01T12:00:00Z');
const daysAfter = (days: number): Date => new Date(T0.getTime() + days * DAY);

function game(
  id: string,
  moves: string[],
  side: Side,
  options: { readonly day?: number; readonly mistake?: GapMistake } = {},
): GapGame {
  return {
    id,
    playedAt: daysAfter(options.day ?? 0),
    trace: gameTrace(moves, side),
    mistake: options.mistake ?? null,
  };
}

// White: 1. e4 e5 2. Nf3 Nc6 3. Bb5, and 1... c5 2. Nf3.
const OPEN = graph('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 3. Bb5 *', 'white');

// Black: 1. d4 Nf6 2. c4 e6 3. Nf3, and 1. c4 e6 2. d4 Nf6, which transposes.
const INDIAN = graph(
  '1. d4 (1. c4 e6 2. d4 Nf6) 1... Nf6 2. c4 e6 3. Nf3 *',
  'black',
);

describe('gameGaps', () => {
  it('finds an opponent move the repertoire does not hold where it holds replies', () => {
    expect(gameGaps(OPEN, [game('g1', ['e4', 'd5', 'exd5'], 'white')])).toEqual(
      [
        {
          fromKey: after('e4'),
          san: 'd5',
          games: 1,
          lastPlayedAt: T0,
          lastGameId: 'g1',
        },
      ],
    );
  });

  it('finds a gap on the last opponent move of a game', () => {
    const gaps = gameGaps(OPEN, [game('g1', ['e4', 'e6'], 'white')]);
    expect(gaps.map((g) => g.san)).toEqual(['e6']);
  });

  it('finds none while the opponent plays the prepared replies', () => {
    const moves = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'];
    expect(gameGaps(OPEN, [game('g1', moves, 'white')])).toEqual([]);
  });

  it('is not a gap at the end of a prepared line (a leaf)', () => {
    const games = [
      game('g1', ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4'], 'white'),
      game('g2', ['e4', 'c5', 'Nf3', 'd6', 'd4'], 'white'),
    ];
    expect(gameGaps(OPEN, games)).toEqual([]);
  });

  it('needs the game to reach the position with an own repertoire move', () => {
    // 1. d4 is not in the repertoire, so 1... d5 is no gap of it.
    expect(gameGaps(OPEN, [game('g1', ['d4', 'd5', 'c4'], 'white')])).toEqual(
      [],
    );
  });

  it('finds none in a game that ends on the Player move', () => {
    expect(gameGaps(OPEN, [game('g1', ['e4'], 'white')])).toEqual([]);
  });

  it('reads the gaps of a Black repertoire', () => {
    const sicilian = graph('1. e4 c5 2. Nf3 (2. Nc3 Nc6) 2... d6 *', 'black');
    const gaps = gameGaps(sicilian, [
      game('g1', ['e4', 'c5', 'c3', 'Nf6'], 'black'),
      game('g2', ['d4', 'Nf6'], 'black'),
    ]);
    expect(gaps).toEqual([
      {
        fromKey: after('e4', 'c5'),
        san: 'c3',
        games: 1,
        lastPlayedAt: T0,
        lastGameId: 'g1',
      },
    ]);
  });

  describe('transpositions', () => {
    it('counts games that reach the same gap by different move orders as one gap', () => {
      // Black's 2... e6 and 2... Nf6 lead to the same position.
      const gaps = gameGaps(INDIAN, [
        game('g1', ['c4', 'e6', 'd4', 'Nf6', 'a3'], 'black', { day: 1 }),
        game('g2', ['d4', 'Nf6', 'c4', 'e6', 'a3'], 'black', { day: 2 }),
      ]);
      expect(gaps).toEqual([
        {
          fromKey: after('d4', 'Nf6', 'c4', 'e6'),
          san: 'a3',
          games: 2,
          lastPlayedAt: daysAfter(2),
          lastGameId: 'g2',
        },
      ]);
    });
  });

  describe('one gap per game, none after the Player mistake', () => {
    // White: 1. Nf3 Nf6 2. d4 d5 3. c4 e6.
    const RETI = graph('1. Nf3 Nf6 2. d4 d5 3. c4 e6 *', 'white');

    it('counts only the first gap of a game', () => {
      // 1... d5 is a gap; 2. d4 Nf6 transposes back, and 3... c6 would be another.
      const first = game('g1', ['Nf3', 'd5', 'd4', 'Nf6', 'c4', 'c6'], 'white');
      expect(gameGaps(RETI, [first]).map((g) => [g.fromKey, g.san])).toEqual([
        [after('Nf3'), 'd5'],
      ]);
    });

    it('finds a gap after the game transposes into the repertoire', () => {
      const moves = ['d4', 'Nf6', 'Nf3', 'd5', 'c4', 'c6'];
      expect(
        gameGaps(RETI, [game('g1', moves, 'white')]).map((g) => g.san),
      ).toEqual(['c6']);
    });

    it('finds nothing from the Player mistake on', () => {
      // The same game, where 1. d4 was the Player's mistake (R-318).
      const moves = ['d4', 'Nf6', 'Nf3', 'd5', 'c4', 'c6'];
      const mistake = { fromKey: START_KEY, played: 'd4' };
      expect(gameGaps(RETI, [game('g1', moves, 'white', { mistake })])).toEqual(
        [],
      );
    });

    it('keeps a gap found before the Player mistake', () => {
      const moves = ['Nf3', 'd5', 'g3', 'Nf6'];
      const mistake = { fromKey: after('Nf3', 'd5'), played: 'g3' };
      expect(
        gameGaps(RETI, [game('g1', moves, 'white', { mistake })]).map(
          (g) => g.san,
        ),
      ).toEqual(['d5']);
    });
  });

  describe('ranking', () => {
    it('puts the gap of the most games first, then the most recent', () => {
      const gaps = gameGaps(OPEN, [
        game('old-d5', ['e4', 'd5'], 'white', { day: 1 }),
        game('new-d5', ['e4', 'd5'], 'white', { day: 3 }),
        game('e6', ['e4', 'e6'], 'white', { day: 9 }),
        game('c6', ['e4', 'c6'], 'white', { day: 5 }),
        game('mid-d5', ['e4', 'd5'], 'white', { day: 2 }),
      ]);
      expect(
        gaps.map((g) => [g.san, g.games, g.lastGameId, g.lastPlayedAt]),
      ).toEqual([
        ['d5', 3, 'new-d5', daysAfter(3)],
        ['e6', 1, 'e6', daysAfter(9)],
        ['c6', 1, 'c6', daysAfter(5)],
      ]);
    });

    it('orders gaps of the same games and time by position and move', () => {
      const gaps = gameGaps(OPEN, [
        game('a', ['e4', 'e6'], 'white'),
        game('b', ['e4', 'c6'], 'white'),
      ]);
      expect(gaps.map((g) => g.san)).toEqual(['c6', 'e6']);
    });

    it('names the later game by id when two were played at the same time', () => {
      const gaps = gameGaps(OPEN, [
        game('b', ['e4', 'd5'], 'white'),
        game('a', ['e4', 'd5'], 'white'),
      ]);
      expect(gaps.map((g) => g.lastGameId)).toEqual(['b']);
    });
  });

  it('is empty without games', () => {
    expect(gameGaps(OPEN, [])).toEqual([]);
  });
});

describe('gapLines', () => {
  it('gives the line to a gap position, from its variation root', () => {
    const line = gapLines(OPEN)(after('e4', 'e5', 'Nf3'));
    expect(line?.variationId).toBe(OPEN.variations[0]?.id);
    expect(line?.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('gives a line of the repertoire where several own moves lead to the position', () => {
    const at = after('d4', 'Nf6', 'c4', 'e6');
    const line = gapLines(INDIAN)(at);
    expect(line?.variationId).toBe(INDIAN.variations[0]?.id);
    expect(line?.moves).toHaveLength(4);
    expect(line?.moves.at(-1)?.to).toBe(at);
    expect(line?.moves[0]?.from).toBe(START_KEY);
  });

  it('gives the line of the first variation that reaches the position', () => {
    const at = after('d4', 'Nf6', 'c4', 'e6');
    for (const pgn of [
      '1. d4 Nf6 2. c4 e6 3. Nf3 *\n\n1. c4 e6 2. d4 Nf6 3. g3 *',
      '1. c4 e6 2. d4 Nf6 3. g3 *\n\n1. d4 Nf6 2. c4 e6 3. Nf3 *',
    ]) {
      const two = graph(pgn, 'black');
      const line = gapLines(two)(at);
      expect(two.variations).toHaveLength(2);
      expect(line?.variationId).toBe(two.variations[0]?.id);
      expect(line?.moves[0]?.san).toBe(pgn.slice(3, 5));
    }
  });

  it('is null for a position no own move leads to', () => {
    expect(gapLines(OPEN)(after('e4', 'e5'))).toBeNull();
    expect(gapLines(OPEN)(after('d4'))).toBeNull();
  });
});

describe('gameGaps property', () => {
  const REPERTOIRES: readonly RepertoireGraph[] = [
    OPEN,
    graph('1. e4 c5 2. Nf3 d6 (2... Nc6 3. d4) 3. d4 cxd4 *', 'black'),
    INDIAN,
  ];

  /** A game that mostly follows the repertoire, from `picks`. */
  function playedGame(rep: RepertoireGraph, picks: readonly number[]) {
    const moves: string[] = [];
    let key = START_KEY;
    for (const pick of picks) {
      const book = rep.moves.filter((m) => m.from === key);
      const legal = legalMoves(key);
      const inBook = pick % 4 !== 0 && book.length > 0;
      const san = inBook
        ? book[pick % book.length]?.san
        : legal[pick % Math.max(1, legal.length)]?.san;
      const move = legal.find((m) => m.san === san);
      if (move === undefined) break;
      moves.push(move.san);
      key = positionAfterMove(key, move);
    }
    return moves;
  }

  it('gives only positions with prepared replies, reached by an own move, and moves the repertoire lacks there', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: REPERTOIRES.length - 1 }),
        fc.array(fc.array(fc.nat(60), { maxLength: 8 }), { maxLength: 4 }),
        (which, picks) => {
          const rep = REPERTOIRES[which] ?? OPEN;
          const games = picks.map((p, i) =>
            game(`g${String(i)}`, playedGame(rep, p), rep.side, { day: i }),
          );
          const gaps = gameGaps(rep, games);
          for (const gap of gaps) {
            const replies = rep.moves.filter((m) => m.from === gap.fromKey);
            expect(replies.length).toBeGreaterThan(0);
            expect(replies.every((m) => !isPlayerMove(rep, m))).toBe(true);
            expect(replies.map((m) => m.san)).not.toContain(gap.san);
            expect(
              rep.moves.some(
                (m) => m.to === gap.fromKey && isPlayerMove(rep, m),
              ),
            ).toBe(true);
          }
          expect(gaps.reduce((n, g) => n + g.games, 0)).toBeLessThanOrEqual(
            games.length,
          );
        },
      ),
      { numRuns: 30 },
    );
  });
});
