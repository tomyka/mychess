import { describe, expect, it } from 'vitest';
import { pgnGameTime } from './game-time';

describe('pgnGameTime', () => {
  it('reads the end Chess.com writes first', () => {
    expect(
      pgnGameTime({
        UTCDate: '2026.11.02',
        UTCTime: '10:00:00',
        EndDate: '2026.11.02',
        EndTime: '10:14:05',
      }),
    ).toEqual(new Date('2026-11-02T10:14:05Z'));
  });

  it('reads the start Lichess writes without an end', () => {
    expect(pgnGameTime({ UTCDate: '2026.11.02', UTCTime: '09:03:01' })).toEqual(
      new Date('2026-11-02T09:03:01Z'),
    );
  });

  it('is null without a whole, valid pair', () => {
    expect(pgnGameTime({})).toBeNull();
    expect(pgnGameTime({ UTCDate: '2026.11.02' })).toBeNull();
    expect(
      pgnGameTime({ UTCDate: '2026.??.??', UTCTime: '09:03:01' }),
    ).toBeNull();
    expect(
      pgnGameTime({ UTCDate: '2026.02.30', UTCTime: '09:03:01' }),
    ).toBeNull();
    expect(
      pgnGameTime({
        EndDate: '2026.11.02',
        EndTime: 'late',
        UTCDate: '2026.11.01',
        UTCTime: '23:00:00',
      }),
    ).toEqual(new Date('2026-11-01T23:00:00Z'));
  });
});
