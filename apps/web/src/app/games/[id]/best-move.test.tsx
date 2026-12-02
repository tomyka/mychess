import {
  BEST_LINE_MAX,
  type BestMove,
  type MoveAnalysis,
} from '@mychess/chess';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import { BestMoveLine, bestArrow } from './best-move';

const BEST: BestMove = {
  san: ['g6', 'Qf3', 'Nf6', 'Ne2', 'd6', 'Nbc3', 'Bg7'],
  from: 'g7',
  to: 'g6',
  score: { kind: 'cp', cp: -40 },
};
const BLUNDER: MoveAnalysis = {
  score: { kind: 'cp', cp: 300 },
  label: 'blunder',
  best: BEST,
};
const PLAIN: MoveAnalysis = {
  score: { kind: 'cp', cp: 20 },
  label: null,
  best: null,
};

function line(next: MoveAnalysis | undefined, san: string | null): string {
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <BestMoveLine ply={5} san={san} next={next} />
    </NextIntlClientProvider>,
  );
  return container.textContent;
}

describe('bestArrow', () => {
  it('points the better move of a labelled move', () => {
    expect(bestArrow(BLUNDER)).toEqual([
      { orig: 'g7', dest: 'g6', brush: 'green' },
    ]);
  });
  it('draws nothing for an unlabelled or unanalysed move', () => {
    expect(bestArrow(PLAIN)).toEqual([]);
    expect(bestArrow(undefined)).toEqual([]);
  });
  it('draws nothing for squares the board does not know', () => {
    const odd: MoveAnalysis = { ...BLUNDER, best: { ...BEST, from: 'z9' } };
    expect(bestArrow(odd)).toEqual([]);
  });
});

describe('BestMoveLine', () => {
  it(`names the move, its label and the first ${String(BEST_LINE_MAX)} moves of the better line`, () => {
    expect(line(BLUNDER, 'Nf6')).toBe(
      '3... Nf6: Blunder. Best was 3... g6 (-0.4): 3... g6 4. Qf3 Nf6 5. Ne2 d6 6. Nbc3',
    );
    expect(screen.getByText(/Best was 3\.\.\. g6/)).toBeDefined();
  });
  it('says nothing for an unlabelled move, an unanalysed one or no move', () => {
    expect(line(PLAIN, 'Nf6')).toBe('');
    expect(line(undefined, 'Nf6')).toBe('');
    expect(line(BLUNDER, null)).toBe('');
  });
});
