import type { ProgressCounts } from '@mychess/chess';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { StateBar } from './state-bar';

const p = MESSAGES.coach.progress;

function renderBar(counts: ProgressCounts): HTMLElement {
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <StateBar counts={counts} size="row" />
    </NextIntlClientProvider>,
  );
  return container;
}

const widthOf = (container: HTMLElement, selector: string): string =>
  container.querySelector<HTMLElement>(selector)?.style.width ?? 'missing';

const SOME = { notStarted: 1, skipped: 0, due: 0, learned: 1 };

describe('StateBar (R-151, R-231)', () => {
  it('gives each state a segment in proportion', () => {
    const container = renderBar({
      notStarted: 2,
      skipped: 1,
      due: 1,
      learned: 4,
    });
    expect(widthOf(container, '[data-state="learned"]')).toBe('50%');
    expect(widthOf(container, '[data-state="skipped"]')).toBe('12.5%');
    expect(widthOf(container, '[data-state="due"]')).toBe('12.5%');
  });

  it('draws only the bar: the counts in words are ProgressCounts', () => {
    const container = renderBar({
      notStarted: 2,
      skipped: 3,
      due: 1,
      learned: 4,
    });
    expect(container.textContent).toBe('');
  });

  it('hides the bar from screen readers, which read the words', () => {
    const container = renderBar(SOME);
    expect(
      container
        .querySelector('[data-state="learned"]')
        ?.parentElement?.getAttribute('aria-hidden'),
    ).toBe('true');
  });

  it('says there is nothing to learn when there are no own moves', () => {
    const container = renderBar({
      notStarted: 0,
      skipped: 0,
      due: 0,
      learned: 0,
    });
    expect(screen.getByText(p.nothing)).toBeTruthy();
    expect(container.querySelector('[data-state]')).toBeNull();
  });
});
