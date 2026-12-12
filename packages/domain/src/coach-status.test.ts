import type { ProgressCounts } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import {
  STATUS_FLAGS,
  coachStatusWord,
  deadlineStatus,
  liveStatus,
  statusFlagsOn,
} from './coach-status';

const LIVE = { overdue: false, paused: false, done: false };
const EMPTY: ProgressCounts = { learned: 0, due: 0, skipped: 0, notStarted: 0 };
const UNSTARTED: ProgressCounts = {
  learned: 0,
  due: 0,
  skipped: 0,
  notStarted: 12,
};
const UNDER_WAY: ProgressCounts = {
  learned: 4,
  due: 3,
  skipped: 1,
  notStarted: 2,
};

describe('STATUS_FLAGS and statusFlagsOn (R-231)', () => {
  it('orders the status flags Overdue, Paused, Done', () => {
    expect(STATUS_FLAGS).toEqual(['overdue', 'paused', 'done']);
  });

  it('gives the flags on, in that order', () => {
    expect(statusFlagsOn({ done: true, paused: true, overdue: true })).toEqual([
      'overdue',
      'paused',
      'done',
    ]);
    expect(statusFlagsOn({ ...LIVE, done: true })).toEqual(['done']);
    expect(statusFlagsOn({ ...LIVE, paused: true })).toEqual(['paused']);
    expect(statusFlagsOn(LIVE)).toEqual([]);
  });
});

describe('coachStatusWord: which word a coach row leads with (R-231, #381 sign-off)', () => {
  it('leads with the first status flag on, over everything else', () => {
    expect(
      coachStatusWord(EMPTY, { overdue: true, paused: true, done: true }),
    ).toEqual({ kind: 'status', flag: 'overdue' });
    expect(
      coachStatusWord(UNSTARTED, { ...LIVE, paused: true, done: true }),
    ).toEqual({ kind: 'status', flag: 'paused' });
    expect(coachStatusWord(UNDER_WAY, { ...LIVE, done: true })).toEqual({
      kind: 'status',
      flag: 'done',
    });
  });

  it('says nothing to learn for an empty repertoire with no flag on', () => {
    expect(coachStatusWord(EMPTY, LIVE)).toEqual({ kind: 'nothing' });
  });

  it('says not started, with the moves, when nothing is started', () => {
    expect(coachStatusWord(UNSTARTED, LIVE)).toEqual({
      kind: 'notStarted',
      moves: 12,
    });
  });

  it('says the share learned with the counts once something is started', () => {
    expect(coachStatusWord(UNDER_WAY, LIVE)).toEqual({
      kind: 'counts',
      percent: 40,
      counts: UNDER_WAY,
    });
  });

  it('rounds the share learned', () => {
    const counts = { learned: 1, due: 2, skipped: 0, notStarted: 0 };
    expect(coachStatusWord(counts, LIVE)).toEqual({
      kind: 'counts',
      percent: 33,
      counts,
    });
  });

  it('reads the counts alone where the row says no status', () => {
    expect(coachStatusWord(EMPTY, null)).toEqual({ kind: 'nothing' });
    expect(coachStatusWord(UNSTARTED, null)).toEqual({
      kind: 'notStarted',
      moves: 12,
    });
    expect(coachStatusWord(UNDER_WAY, null)).toEqual({
      kind: 'counts',
      percent: 40,
      counts: UNDER_WAY,
    });
  });
});

describe('liveStatus: what of a row the status line shows (#401)', () => {
  const ROW = { ...LIVE, deadline: '2026-11-30', paused: true };

  it("gives a live assignment's facts", () => {
    expect(liveStatus({ ...ROW, forked: false })).toStrictEqual(ROW);
  });

  it('gives none for a fork, which has no deadline or done of its own (R-155)', () => {
    expect(liveStatus({ ...ROW, forked: true })).toBeNull();
  });

  it('gives none for a row with no status, as a shared repertoire', () => {
    expect(liveStatus(null)).toBeNull();
  });
});

describe('deadlineStatus: what a status line says of the deadline (R-229, R-231)', () => {
  const TODAY = '2026-11-27';
  const OPEN = { deadline: null, overdue: false, done: false };

  it('says there is none for an open assignment without one', () => {
    expect(deadlineStatus(OPEN, TODAY)).toEqual({ kind: 'noDeadline' });
  });

  it('says nothing of a missing deadline once done or overdue', () => {
    expect(deadlineStatus({ ...OPEN, done: true }, TODAY)).toEqual({
      kind: 'unshown',
    });
    expect(deadlineStatus({ ...OPEN, overdue: true }, TODAY)).toEqual({
      kind: 'unshown',
    });
  });

  it('gives the days to a near deadline, in the due tone', () => {
    expect(deadlineStatus({ ...OPEN, deadline: '2026-11-30' }, TODAY)).toEqual({
      kind: 'dated',
      deadline: '2026-11-30',
      days: 3,
      near: true,
      settled: false,
    });
    expect(deadlineStatus({ ...OPEN, deadline: TODAY }, TODAY)).toEqual({
      kind: 'dated',
      deadline: TODAY,
      days: 0,
      near: true,
      settled: false,
    });
  });

  it('is not in the due tone when far or passed', () => {
    expect(
      deadlineStatus({ ...OPEN, deadline: '2026-12-01' }, TODAY),
    ).toMatchObject({ days: 4, near: false, settled: false });
    expect(
      deadlineStatus({ ...OPEN, deadline: '2026-11-26' }, TODAY),
    ).toMatchObject({ days: -1, near: false, settled: false });
  });

  it('is settled, never in the due tone, once done or overdue', () => {
    expect(
      deadlineStatus({ deadline: TODAY, overdue: false, done: true }, TODAY),
    ).toEqual({
      kind: 'dated',
      deadline: TODAY,
      days: 0,
      near: false,
      settled: true,
    });
    expect(
      deadlineStatus({ deadline: TODAY, overdue: true, done: false }, TODAY),
    ).toMatchObject({ near: false, settled: true });
  });
});
