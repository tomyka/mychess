import { describe, expect, it } from 'vitest';
import {
  DEVIATION_REFUSALS,
  deviationChange,
  deviationLapse,
  gameReviewTime,
  gamesSince,
} from './game-deviation';

const NOW = new Date('2026-12-14T12:00:00Z');
const STORED = new Date('2026-12-14T11:00:00Z');

describe('gameReviewTime', () => {
  it('is the game end its tags give', () => {
    const end = new Date('2026-12-01T10:00:00Z');
    expect(
      gameReviewTime(
        { pgnTime: end, playedOn: '2026-11-30', storedAt: STORED },
        NOW,
      ),
    ).toEqual(end);
  });

  it('is the end of the played day without tags, else when it was stored', () => {
    expect(
      gameReviewTime(
        { pgnTime: null, playedOn: '2026-12-01', storedAt: STORED },
        NOW,
      ),
    ).toEqual(new Date('2026-12-01T23:59:59.999Z'));
    expect(
      gameReviewTime({ pgnTime: null, playedOn: null, storedAt: STORED }, NOW),
    ).toEqual(STORED);
  });

  it('is never in the future', () => {
    expect(
      gameReviewTime(
        { pgnTime: null, playedOn: '2026-12-14', storedAt: STORED },
        NOW,
      ),
    ).toEqual(NOW);
  });
});

describe('gamesSince', () => {
  it('is twelve months back', () => {
    expect(gamesSince(NOW)).toEqual(new Date('2025-12-14T12:00:00Z'));
  });
});

describe('deviationLapse (R-315)', () => {
  const at = new Date('2026-12-10T10:00:00Z');

  it('lapses a learned move at the game time', () => {
    expect(
      deviationLapse({ lastReview: new Date('2026-12-09T00:00:00Z') }, at, NOW),
    ).toEqual({ ok: true, value: { at } });
    expect(deviationLapse({ lastReview: null }, at, NOW)).toEqual({
      ok: true,
      value: { at },
    });
    expect(deviationLapse({ lastReview: at }, at, NOW).ok).toBe(true);
  });

  it('leaves a move not yet learned', () => {
    expect(deviationLapse(undefined, at, NOW)).toEqual({
      ok: false,
      refusal: { reason: DEVIATION_REFUSALS.notLearned },
    });
  });

  it('never moves a Review back: a later training answer stands', () => {
    expect(
      deviationLapse({ lastReview: new Date('2026-12-11T00:00:00Z') }, at, NOW),
    ).toEqual({
      ok: false,
      refusal: { reason: DEVIATION_REFUSALS.laterAnswer },
    });
  });

  it('counts only games of the last twelve months', () => {
    const old = new Date('2025-12-14T11:59:59Z');
    expect(deviationLapse({ lastReview: null }, old, NOW)).toEqual({
      ok: false,
      refusal: { reason: DEVIATION_REFUSALS.outOfPeriod },
    });
    expect(
      deviationLapse(
        { lastReview: null },
        new Date('2025-12-14T12:00:00Z'),
        NOW,
      ).ok,
    ).toBe(true);
  });
});

describe('deviationChange (R-318)', () => {
  it('records a first mistake as it is', () => {
    expect(deviationChange(new Map(), ['a', 'b'])).toEqual({
      fresh: ['a', 'b'],
      reflag: false,
    });
  });

  it('records nothing again for the mistake recorded now', () => {
    expect(deviationChange(new Map([['a', true]]), ['a'])).toEqual({
      fresh: [],
      reflag: false,
    });
  });

  it('makes an earlier mistake the game one, the later stopping', () => {
    expect(deviationChange(new Map([['late', true]]), ['early'])).toEqual({
      fresh: ['early'],
      reflag: true,
    });
  });

  it('counts a kept row again when its mistake is the game one again', () => {
    const recorded = new Map([
      ['late', false],
      ['early', true],
    ]);
    expect(deviationChange(recorded, ['late'])).toEqual({
      fresh: [],
      reflag: true,
    });
  });

  it('stops every row when the game has no mistake now', () => {
    expect(deviationChange(new Map([['a', true]]), [])).toEqual({
      fresh: [],
      reflag: true,
    });
    expect(deviationChange(new Map([['a', false]]), [])).toEqual({
      fresh: [],
      reflag: false,
    });
  });
});
