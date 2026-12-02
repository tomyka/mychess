import { describe, expect, it } from 'vitest';
import { evalText } from './eval-text';

describe('evalText', () => {
  it.each([
    [{ kind: 'cp', cp: 80 }, '+0.8'],
    [{ kind: 'cp', cp: -125 }, '-1.3'],
    [{ kind: 'cp', cp: 0 }, '0.0'],
    [{ kind: 'cp', cp: -4 }, '0.0'],
    [{ kind: 'mate', moves: 3 }, '#3'],
    [{ kind: 'mate', moves: -2 }, '#-2'],
    [{ kind: 'won', winner: 'white' }, '1-0'],
    [{ kind: 'won', winner: 'black' }, '0-1'],
  ] as const)('writes %j as %s', (score, text) => {
    expect(evalText(score)).toBe(text);
  });
});
