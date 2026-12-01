import { START_KEY, type Variation, type Standing } from '@mychess/chess';
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { BACK_ICON } from '../line-icon';
import { VariationHeading } from './variation-heading';

const at = (id: string, nameSource: Variation['nameSource']): Variation => ({
  id,
  rootKey: START_KEY,
  intro: null,
  nameSource,
});

const SECOND = at('c2', { kind: 'custom', name: 'Prieš karaliaus indą' });

const VARIATIONS: readonly Variation[] = [
  at('c1', { kind: 'eco', eco: 'D02' }),
  SECOND,
];

const NAMES = {
  taxonomyNames: { c1: 'London System' },
  distinctions: {},
};

const STANDING: Standing = {
  counts: { notStarted: 2, skipped: 0, due: 4, learned: 4 },
  mastered: false,
};

function renderHeading(standing?: Standing) {
  const onAll = vi.fn<() => void>();
  const ref = createRef<HTMLHeadingElement>();
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <VariationHeading
        variations={VARIATIONS}
        variation={SECOND}
        names={NAMES}
        standing={standing}
        onAll={onAll}
        headingRef={ref}
      />
    </NextIntlClientProvider>,
  );
  return { onAll, ref };
}

describe('VariationHeading (R-275)', () => {
  it('shows All variations, then the variation as "Ch 2/2 · <title>"', () => {
    renderHeading();
    const all = screen.getByRole('button', {
      name: MESSAGES.repertoires.variations.all,
    });
    const heading = screen.getByRole('heading', { level: 2 });
    expect(all.textContent).toBe('All variations');
    expect(heading.textContent).toBe('Ch 2/2 · Prieš karaliaus indą');
    expect(
      all.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });

  it('leads All variations with the header’s back chevron, out of its name', () => {
    renderHeading();
    const all = screen.getByRole('button', { name: 'All variations' });
    const chevron = all.firstElementChild;
    expect(chevron?.tagName.toLowerCase()).toBe('svg');
    expect(chevron?.getAttribute('aria-hidden')).toBe('true');
    expect(chevron?.querySelector('path')?.getAttribute('d')).toBe(BACK_ICON);
    expect(all.className.split(/\s+/u)).toContain('gap-1');
  });

  it('returns to the list on All variations', () => {
    const { onAll } = renderHeading();
    fireEvent.click(screen.getByRole('button', { name: 'All variations' }));
    expect(onAll).toHaveBeenCalledTimes(1);
  });

  it('shows the variation’s standing for a player who trains it', () => {
    renderHeading(STANDING);
    expect(screen.getByText('40% learned · 4 due')).toBeDefined();
  });

  it('shows no standing without one', () => {
    renderHeading();
    expect(screen.queryByText(/learned|Mastered|New ·/)).toBeNull();
  });

  it('hands out its heading, focusable by script, for focus to land on', () => {
    const { ref } = renderHeading();
    expect(ref.current).toBe(screen.getByRole('heading', { level: 2 }));
    expect(ref.current?.getAttribute('tabindex')).toBe('-1');
  });
});
