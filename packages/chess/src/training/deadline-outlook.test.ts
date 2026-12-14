import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import { playerKeys, type RepertoireGraph } from '../repertoire/graph';
import { allowanceOf } from './allowance';
import {
  deadlineOutlook,
  repertoireDeadline,
  type DeadlineFacts,
} from './deadline-outlook';
import type { LearnDay } from './learn-outlook';
import { variationOwnKeys } from './variation-learning';

/** Ten variations not yet started, one a day, nothing today, deadline in 9 days. */
const FACTS: DeadlineFacts = {
  toStart: 10,
  startedToday: false,
  perDay: 1,
  deadline: '2026-12-23',
  today: '2026-12-14',
};

const at = (changes: Partial<DeadlineFacts>): DeadlineFacts => ({
  ...FACTS,
  ...changes,
});

describe('deadlineOutlook (R-317)', () => {
  it('is on time when the last learning day is the deadline day', () => {
    expect(deadlineOutlook(FACTS)).toEqual({ kind: 'onTime' });
  });

  it('starts tomorrow when a variation was started today', () => {
    expect(deadlineOutlook(at({ startedToday: true }))).toEqual({
      kind: 'late',
      daysLate: 1,
      raise: { perDay: 2, daysLate: 0 },
    });
  });

  it('counts the days after the deadline and rounds a part day up', () => {
    expect(deadlineOutlook(at({ toStart: 25, perDay: 2 }))).toEqual({
      kind: 'late',
      daysLate: 3,
      raise: { perDay: 3, daysLate: 0 },
    });
  });

  it('raises by the smallest number that finishes in time', () => {
    expect(
      deadlineOutlook(at({ toStart: 40, deadline: '2026-12-23' })),
    ).toEqual({
      kind: 'late',
      daysLate: 30,
      raise: { perDay: 4, daysLate: 0 },
    });
  });

  it('raises to 5 with the new estimate when no number finishes in time', () => {
    expect(deadlineOutlook(at({ toStart: 60 }))).toEqual({
      kind: 'late',
      daysLate: 50,
      raise: { perDay: 5, daysLate: 2 },
    });
  });

  it('offers no raise at 5 a day', () => {
    expect(deadlineOutlook(at({ toStart: 60, perDay: 5 }))).toEqual({
      kind: 'late',
      daysLate: 2,
      raise: null,
    });
  });

  it('never finishes at 0 a day with variations left', () => {
    expect(deadlineOutlook(at({ perDay: 0 }))).toEqual({
      kind: 'never',
      raise: { perDay: 1, daysLate: 0 },
    });
  });

  it('is on time with nothing left to start, even at 0 a day', () => {
    expect(deadlineOutlook(at({ toStart: 0, perDay: 0 }))).toEqual({
      kind: 'onTime',
    });
    expect(deadlineOutlook(at({ toStart: 0, deadline: '2026-12-01' }))).toEqual(
      { kind: 'onTime' },
    );
  });

  it('is late on a passed deadline, and no raise makes it in time', () => {
    expect(deadlineOutlook(at({ toStart: 1, deadline: '2026-12-13' }))).toEqual(
      {
        kind: 'late',
        daysLate: 1,
        raise: { perDay: 5, daysLate: 1 },
      },
    );
  });

  it('counts calendar days across a month and a year end', () => {
    expect(
      deadlineOutlook(
        at({ toStart: 20, today: '2026-12-30', deadline: '2027-01-02' }),
      ),
    ).toEqual({
      kind: 'late',
      daysLate: 16,
      raise: { perDay: 5, daysLate: 0 },
    });
  });

  it('raises to more a day, at most 5, and never adds days late', () => {
    const facts = fc.record({
      toStart: fc.integer({ min: 0, max: 80 }),
      startedToday: fc.boolean(),
      perDay: fc.integer({ min: 0, max: 5 }),
      offset: fc.integer({ min: -3, max: 60 }),
    });
    expect(() => {
      fc.assert(
        fc.property(facts, ({ offset, ...rest }) => {
          const deadline = new Date(Date.UTC(2026, 11, 14 + offset))
            .toISOString()
            .slice(0, 10);
          const outlook = deadlineOutlook({
            ...rest,
            deadline,
            today: FACTS.today,
          });
          if (outlook.kind === 'onTime' || outlook.raise === null) return true;
          const { perDay, daysLate } = outlook.raise;
          const before = outlook.kind === 'never' ? Infinity : outlook.daysLate;
          return perDay > rest.perDay && perDay <= 5 && daysLate <= before;
        }),
      );
    }).not.toThrow();
  });
});

function graph(pgn: string): RepertoireGraph {
  const r = importPgn(pgn, 'white');
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

// Three variations: 1. e4 e5 2. Nf3, 1. e4 c5 2. Nf3, 1. e4 e6 2. d4.
const three = graph(
  '1. e4 e5 2. Nf3 *\n\n1. e4 c5 2. Nf3 *\n\n1. e4 e6 2. d4 *',
);
const [ONE = '', TWO = ''] = three.variations.map((v) => v.id);
if (three.variations.length !== 3) throw new Error('three variations');

const day = (parts: Partial<LearnDay> = {}): LearnDay => ({
  repertoires: [{ id: 'r', graph: three, paused: false }],
  tracked: new Set(),
  allowance: allowanceOf({ variationsPerDay: 1 }),
  openVariations: new Map(),
  ...parts,
});

describe('repertoireDeadline (R-317)', () => {
  it('estimates from the variations not started and the day allowance', () => {
    expect(repertoireDeadline(day(), 'r', '2026-12-15', FACTS.today)).toEqual({
      kind: 'late',
      daysLate: 1,
      raise: { perDay: 2, daysLate: 0 },
    });
  });

  it('counts the variation in progress as started', () => {
    const first = variationOwnKeys(three, ONE)[0] ?? '';
    const learning = day({
      tracked: new Set([first]),
      openVariations: new Map([['r', ONE]]),
    });
    expect(
      repertoireDeadline(learning, 'r', '2026-12-15', FACTS.today),
    ).toEqual({ kind: 'onTime' });
  });

  it('starts tomorrow when the repertoire started a variation today', () => {
    const started = day({
      allowance: allowanceOf({ variationsPerDay: 1, started: [['r', 1]] }),
    });
    expect(repertoireDeadline(started, 'r', '2026-12-16', FACTS.today)).toEqual(
      {
        kind: 'late',
        daysLate: 1,
        raise: { perDay: 2, daysLate: 0 },
      },
    );
  });

  it("uses the repertoire's own number over the default (R-269)", () => {
    const own = day({
      allowance: allowanceOf({ variationsPerDay: 1, own: [['r', 3]] }),
    });
    expect(repertoireDeadline(own, 'r', FACTS.today, FACTS.today)).toEqual({
      kind: 'onTime',
    });
  });

  it('never finishes at 0 a day', () => {
    const reviewOnly = day({ allowance: allowanceOf({ variationsPerDay: 0 }) });
    expect(
      repertoireDeadline(reviewOnly, 'r', '2026-12-20', FACTS.today).kind,
    ).toBe('never');
  });

  it('is on time when every move is learned', () => {
    const learned = day({ tracked: new Set(playerKeys(three)) });
    expect(repertoireDeadline(learned, 'r', '2026-12-01', FACTS.today)).toEqual(
      {
        kind: 'onTime',
      },
    );
  });

  it('skips a variation whose moves are all tracked through another', () => {
    const second = variationOwnKeys(three, TWO);
    const known = day({ tracked: new Set(second) });
    expect(repertoireDeadline(known, 'r', '2026-12-15', FACTS.today)).toEqual({
      kind: 'onTime',
    });
  });
});
