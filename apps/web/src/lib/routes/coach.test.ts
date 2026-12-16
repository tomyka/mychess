import { describe, expect, it } from 'vitest';
import {
  coachGroupPath,
  coachPlayerPath,
  coachProgressPath,
  coachSharedRepertoirePath,
} from './coach';

describe('coachPlayerPath', () => {
  it('is the coach dashboard player page for the id, encoded', () => {
    expect(coachPlayerPath('p1')).toBe('/coach/students/p1');
    expect(coachPlayerPath('a/b')).toBe('/coach/students/a%2Fb');
  });
});

describe('coachSharedRepertoirePath', () => {
  it('is the player page’s repertoire page for the ids, encoded', () => {
    expect(coachSharedRepertoirePath('p1', 'r1')).toBe(
      '/coach/students/p1/repertoires/r1',
    );
    expect(coachSharedRepertoirePath('a/b', 'c d')).toBe(
      '/coach/students/a%2Fb/repertoires/c%20d',
    );
  });
});

describe('coachProgressPath', () => {
  it('is the player page’s progress page for the ids, encoded', () => {
    expect(coachProgressPath('p1', 'r1')).toBe(
      '/coach/students/p1/progress/r1',
    );
    expect(coachProgressPath('a/b', 'c d')).toBe(
      '/coach/students/a%2Fb/progress/c%20d',
    );
  });
});

describe('coachGroupPath', () => {
  it('is the coach dashboard group page for the id, encoded', () => {
    expect(coachGroupPath('g1')).toBe('/coach/groups/g1');
    expect(coachGroupPath('a b')).toBe('/coach/groups/a%20b');
  });
});
