import { describe, expect, it } from 'vitest';
import { byDeadline, deadlinePassed } from './deadline';

describe('deadlinePassed (R-51)', () => {
  // 2026-11-30 22:30 UTC is already 1 December in Vilnius.
  const late = new Date('2026-11-30T22:30:00Z');

  it('passes from the Vilnius day after the deadline', () => {
    expect(deadlinePassed('2026-11-30', late)).toBe(true);
    expect(deadlinePassed('2026-12-01', late)).toBe(false);
    expect(deadlinePassed('2026-11-30', new Date('2026-11-30T21:59:00Z'))).toBe(
      false,
    );
  });

  it('never passes without a deadline', () => {
    expect(deadlinePassed(null, late)).toBe(false);
  });
});

describe('byDeadline', () => {
  it('orders the soonest first and none last', () => {
    expect(
      ['2026-12-03', null, '2026-11-30', null, '2026-12-01'].sort(byDeadline),
    ).toEqual(['2026-11-30', '2026-12-01', '2026-12-03', null, null]);
  });

  it('ties on equal deadlines and on none', () => {
    expect(byDeadline('2026-12-01', '2026-12-01')).toBe(0);
    expect(byDeadline(null, null)).toBe(0);
  });
});
