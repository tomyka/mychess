import { describe, expect, it } from 'vitest';
import { gameKind, selectedByDefault } from './game-kind';

const PLAYED = { White: 'Kasparov, G', Black: 'Karpov, A', Result: '1-0' };

describe('gameKind', () => {
  it.each(['Test 1', 'Final test', 'QUIZ', 'Exercise: the pin', 'Test-3'])(
    'reads %j as a test',
    (name) => {
      expect(gameKind({}, name)).toBe('test');
    },
  );

  it.each(['Testament', 'Tests', 'Quizzes', 'Exercises', 'Test1', 'Retest'])(
    'reads %j, without the whole word, as a line',
    (name) => {
      expect(gameKind({}, name)).toBe('line');
    },
  );

  it('reads a game without a name as a line', () => {
    expect(gameKind({ Event: 'Test 1' }, null)).toBe('line');
  });

  it.each(['1-0', '0-1', '1/2-1/2', ' 1-0 '])(
    'reads two named players and the result %j as a played game',
    (Result) => {
      expect(gameKind({ ...PLAYED, Result }, 'Linares')).toBe('played');
    },
  );

  it.each([
    ['an unfinished result', { ...PLAYED, Result: '*' }],
    ['no result', { White: 'Kasparov, G', Black: 'Karpov, A' }],
    ['White as "?"', { ...PLAYED, White: '?' }],
    ['a blank Black', { ...PLAYED, Black: ' ' }],
    ['no White', { Black: 'Karpov, A', Result: '0-1' }],
  ])('reads a game with %s as a line', (_, headers) => {
    expect(gameKind(headers, 'Linares')).toBe('line');
  });

  it('reads a played game named as a test as a test', () => {
    expect(gameKind(PLAYED, 'Quiz')).toBe('test');
  });
});

describe('selectedByDefault', () => {
  it('selects only lines', () => {
    expect(selectedByDefault('line')).toBe(true);
    expect(selectedByDefault('test')).toBe(false);
    expect(selectedByDefault('played')).toBe(false);
  });
});
