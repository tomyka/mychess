import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  calendarDate,
  GAME_RESULTS,
  isCalendarDay,
  outcomeFor,
  singleLineText,
} from './game-fields';

describe('outcomeFor', () => {
  it.each([
    ['1-0', 'white', 'win'],
    ['1-0', 'black', 'loss'],
    ['0-1', 'white', 'loss'],
    ['0-1', 'black', 'win'],
    ['1/2-1/2', 'white', 'draw'],
    ['*', 'black', 'unknown'],
  ] as const)('%s for %s is %s', (result, side, outcome) => {
    expect(outcomeFor(result, side)).toBe(outcome);
  });

  it('knows the four results', () => {
    expect(GAME_RESULTS).toEqual(['1-0', '0-1', '1/2-1/2', '*']);
  });
});

describe('singleLineText', () => {
  const text = singleLineText(5, 'bad');
  it('trims, and refuses blank, long, control and bidi text', () => {
    expect(text.parse('  Ana ')).toBe('Ana');
    const bads = ['', '   ', 'abcdef', 'a\nb', 'a‮b', 'a​b'];
    const messages = bads.map(
      (bad) => text.safeParse(bad).error?.issues[0]?.message,
    );
    expect(messages).toEqual(bads.map(() => 'bad'));
  });
});

describe('isCalendarDay', () => {
  it.each([
    ['2024-02-29', true],
    ['2023-02-29', false],
    ['2024-02-30', false],
    ['2024-00-00', false],
    ['2024-13-01', false],
    ['2024-12-31', true],
  ])('%s is %s', (text, expected) => {
    expect(isCalendarDay(text)).toBe(expected);
  });
});

describe('calendarDate', () => {
  const date = calendarDate('bad');
  it('accepts a real day only', () => {
    expect(date.parse('2024-02-29')).toBe('2024-02-29');
    expect(z.safeParse(date, '2023-02-29').success).toBe(false);
    expect(z.safeParse(date, '2024-2-9').success).toBe(false);
  });
});
