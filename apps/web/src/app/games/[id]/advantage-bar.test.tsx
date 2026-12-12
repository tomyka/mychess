import type { Score } from '@mychess/chess';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import messages from '../../../i18n/messages/en.json';
import { AdvantageBar } from './advantage-bar';

function bar(
  score: Score | undefined,
  orientation: 'white' | 'black' = 'white',
): HTMLElement {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <AdvantageBar score={score} orientation={orientation} />
    </NextIntlClientProvider>,
  );
  return screen.getByTestId('advantage-bar');
}

const fillOf = (): HTMLElement => screen.getByTestId('advantage-fill');

describe('AdvantageBar', () => {
  it('is half filled, busy and has no number until the position is evaluated', () => {
    const el = bar(undefined);
    expect(el.getAttribute('aria-busy')).toBe('true');
    expect(el.getAttribute('aria-label')).toBe(messages.games.game.bar.waiting);
    expect(fillOf().style.height).toBe('50%');
    expect(el.textContent).toBe('');
  });

  it("fills White's share from the bottom and writes the number at White's end when White is ahead (R-298)", () => {
    const el = bar({ kind: 'cp', cp: 140 });
    expect(Number.parseFloat(fillOf().style.height)).toBeGreaterThan(55);
    expect(fillOf().className).toContain('bottom-0');
    expect(el.textContent).toBe('+1.4');
    expect(el.querySelector('span')?.className).toContain('bottom-0');
    expect(el.getAttribute('aria-label')).toBe('Evaluation +1.4');
    expect(el.getAttribute('aria-busy')).toBe('false');
  });

  it("writes the number at Black's end (the top) when Black is ahead (R-298)", () => {
    const el = bar({ kind: 'cp', cp: -300 });
    expect(Number.parseFloat(fillOf().style.height)).toBeLessThan(40);
    expect(el.querySelector('span')?.className).toContain('top-0');
  });

  it('turns over with the board: White fills from the top, the number follows (R-298)', () => {
    const el = bar({ kind: 'cp', cp: 140 }, 'black');
    expect(fillOf().className).toContain('top-0');
    expect(el.querySelector('span')?.className).toContain('top-0');
  });

  it('shows a mate and a decided game', () => {
    expect(bar({ kind: 'mate', moves: -2 }).textContent).toBe('#-2');
  });

  it('keeps a sliver for the side that is lost', () => {
    bar({ kind: 'won', winner: 'white' });
    expect(Number.parseFloat(fillOf().style.height)).toBeLessThanOrEqual(98);
  });
});
