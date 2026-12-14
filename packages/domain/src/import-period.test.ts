import { describe, expect, it } from 'vitest';
import {
  accountImportWindow,
  IMPORT_PERIOD_MONTHS,
  importSince,
} from './import-period';

describe('accountImportWindow (R-284, R-296, R-314)', () => {
  const NOW = new Date('2026-12-03T09:00:00Z');
  const FLOOR = Date.parse('2025-12-03T09:00:00Z');

  it('takes the last two hundred games of the last twelve months the first time (R-284, R-296)', () => {
    expect(accountImportWindow(null, NOW)).toEqual({ since: FLOOR, max: 200 });
  });

  it('takes up to a thousand games after a recent cursor later (R-284)', () => {
    const cursor = Date.parse('2026-11-20T10:00:00Z');
    expect(accountImportWindow(new Date(cursor), NOW)).toEqual({
      since: cursor + 1,
      max: 1000,
    });
  });

  it('passes over a cursor older than twelve months', () => {
    expect(accountImportWindow(new Date(0), NOW)).toEqual({
      since: FLOOR,
      max: 1000,
    });
    expect(accountImportWindow(new Date(FLOOR - 1), NOW).since).toBe(FLOOR);
  });

  it('keeps a cursor exactly at the floor, one millisecond on', () => {
    expect(accountImportWindow(new Date(FLOOR), NOW).since).toBe(FLOOR + 1);
  });
});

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
