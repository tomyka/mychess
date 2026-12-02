import { describe, expect, it } from 'vitest';
import { numberedLine } from './numbered-line';

describe('numberedLine (R-268)', () => {
  it('numbers a line that starts with Black', () => {
    expect(numberedLine(6, ['g6', 'Qf3', 'Nf6'], 6)).toBe('3... g6 4. Qf3 Nf6');
  });
  it('numbers a line that starts with White', () => {
    expect(numberedLine(1, ['e4', 'e5', 'Nf3'], 6)).toBe('1. e4 e5 2. Nf3');
  });
  it('keeps the first moves of a longer line, with no ellipsis', () => {
    expect(
      numberedLine(6, ['g6', 'Qf3', 'Nf6', 'Ne2', 'd6', 'Nbc3', 'Bg7'], 6),
    ).toBe('3... g6 4. Qf3 Nf6 5. Ne2 d6 6. Nbc3');
  });
  it('keeps a line of exactly the limit whole', () => {
    expect(numberedLine(1, ['e4', 'e5'], 2)).toBe('1. e4 e5');
  });
  it('writes one move alone', () => {
    expect(numberedLine(6, ['Nf6'], 1)).toBe('3... Nf6');
    expect(numberedLine(5, ['Nf3'], 1)).toBe('3. Nf3');
  });
});
