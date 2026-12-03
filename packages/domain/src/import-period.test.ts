import { describe, expect, it } from 'vitest';
import { IMPORT_PERIOD_MONTHS, importSince } from './import-period';

const since = (iso: string): string => importSince(new Date(iso)).toISOString();

describe('importSince (R-296)', () => {
  it('is twelve months', () => {
    expect(IMPORT_PERIOD_MONTHS).toBe(12);
  });

  it('is the same day and time a year earlier', () => {
    expect(since('2026-12-03T09:15:30.250Z')).toBe('2025-12-03T09:15:30.250Z');
  });

  it('crosses a year boundary', () => {
    expect(since('2026-01-15T00:00:00.000Z')).toBe('2025-01-15T00:00:00.000Z');
  });

  it('holds 29 February to the last day of February a year earlier', () => {
    expect(since('2028-02-29T12:00:00.000Z')).toBe('2027-02-28T12:00:00.000Z');
  });

  it('keeps 28 February as it is', () => {
    expect(since('2027-02-28T12:00:00.000Z')).toBe('2026-02-28T12:00:00.000Z');
  });

  it('works in UTC, whatever the zone of the machine', () => {
    expect(since('2026-03-01T00:30:00.000Z')).toBe('2025-03-01T00:30:00.000Z');
  });
});
