/**
 * R-315: the next variation offered to learn is the one whose positions
 * come up most in the player's games, across repertoires; the player can
 * still pick another (a focus), and without games the learn order stands.
 */
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import type { RepertoireGraph, Side } from '../repertoire/graph';
import { allowanceOf } from './allowance';
import type { ReviewPriority } from './game-priority';
import { nextLearn, repertoireLearning, type LearnDay } from './learn-outlook';
import { variationOwnKeys } from './variation-learning';

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

const italian = graph(
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
  'white',
);
const caroKann = graph('1. e4 c6 2. d4 d5 3. e5 Bf5 *', 'black');
const [ONE = '', TWO = ''] = italian.variations.map((c) => c.id);
const [CARO = ''] = caroKann.variations.map((c) => c.id);

const day = (priority?: ReviewPriority, over: Partial<LearnDay> = {}) => ({
  repertoires: [
    { id: 'a', graph: italian, paused: false },
    { id: 'b', graph: caroKann, paused: false },
  ],
  tracked: new Set<string>(),
  allowance: allowanceOf({ variationsPerDay: 1 }),
  openVariations: new Map<string, string>(),
  ...(priority === undefined ? {} : { priority }),
  ...over,
});

/** The position the last own move of a variation is played from. */
const lastPosition = (g: RepertoireGraph, variationId: string): string =>
  (variationOwnKeys(g, variationId).at(-1) ?? '').split('|')[0] ?? '';

const reached = (position: string, games = 1): ReviewPriority => ({
  mistakes: new Map(),
  frequency: new Map([[position, games]]),
});

describe('the next variation to learn (R-315)', () => {
  it('keeps the learn order without games', () => {
    expect(nextLearn(day())).toEqual({ repertoireId: 'a', variationId: ONE });
  });

  it('offers the variation of any repertoire that comes up most', () => {
    const games = reached(lastPosition(caroKann, CARO));
    expect(nextLearn(day(games))).toEqual({
      repertoireId: 'b',
      variationId: CARO,
    });
  });

  it('picks, within a repertoire, the variation that comes up most', () => {
    const games = reached(lastPosition(italian, TWO));
    expect(nextLearn(day(games))).toEqual({
      repertoireId: 'a',
      variationId: TWO,
    });
    expect(repertoireLearning(day(games), 'a').variationId).toBe(TWO);
  });

  it('leaves the choice to a focus (R-206, R-272)', () => {
    const games = reached(lastPosition(caroKann, CARO));
    const focused = day(games, {
      focus: { repertoireId: 'a', variationId: ONE },
    });
    expect(nextLearn(focused)).toEqual({ repertoireId: 'a', variationId: ONE });
  });
});
