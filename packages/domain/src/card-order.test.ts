import type { Standing, TodayRow } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { repertoireCardOrder, trainsToday } from './card-order';

const STANDING: Standing = {
  counts: { learned: 0, due: 0, skipped: 0, notStarted: 3 },
  mastered: false,
};

const row = (repertoireId: string, due = 0): TodayRow => ({
  repertoireId,
  due,
  action: due > 0 ? { kind: 'review', count: due } : null,
  standing: STANDING,
  masteredShare: null,
});

const named = (id: string, name: string) => ({ id, name, extra: id });

describe('repertoireCardOrder (R-242, R-247)', () => {
  it('keeps the order of Today’s rows, each repertoire with its row', () => {
    const b = row('b', 2);
    const a = row('a');
    expect(
      repertoireCardOrder([named('a', 'Alpha'), named('b', 'Beta')], [b, a]),
    ).toEqual([
      { repertoire: named('b', 'Beta'), training: b },
      { repertoire: named('a', 'Alpha'), training: a },
    ]);
  });

  it('puts the repertoires Today does not list, teaching material (R-230), last by name, without training', () => {
    const order = repertoireCardOrder(
      [
        named('t2', 'Zeta'),
        named('a', 'Alpha'),
        named('t1', 'Eta'),
        named('t0', 'Eta'),
      ],
      [row('a')],
    );
    expect(
      order.map((o) => [o.repertoire.id, o.training?.repertoireId]),
    ).toEqual([
      ['a', 'a'],
      ['t0', undefined],
      ['t1', undefined],
      ['t2', undefined],
    ]);
    expect(order.slice(1).every((o) => o.training === null)).toBe(true);
  });

  it('orders nothing for no repertoires', () => {
    expect(repertoireCardOrder([], [])).toEqual([]);
  });

  it('throws on a row naming no repertoire: the rows come from the same read', () => {
    expect(() =>
      repertoireCardOrder([named('a', 'Alpha')], [row('gone')]),
    ).toThrow('repertoireCardOrder');
  });
});

describe('trainsToday (R-221, R-230)', () => {
  it('lists a card with a Today row: the account trains it', () => {
    expect(trainsToday({ training: row('a') })).toBe(true);
  });

  it('leaves out teaching material, which has none', () => {
    expect(trainsToday({ training: null })).toBe(false);
  });
});
