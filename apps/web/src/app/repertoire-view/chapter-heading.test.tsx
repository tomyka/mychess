import { START_KEY, type Chapter, type Standing } from '@mychess/chess';
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { BACK_ICON } from '../line-icon';
import { ChapterHeading } from './chapter-heading';

const at = (id: string, nameSource: Chapter['nameSource']): Chapter => ({
  id,
  rootKey: START_KEY,
  intro: null,
  nameSource,
});

const SECOND = at('c2', { kind: 'custom', name: 'Prieš karaliaus indą' });

const CHAPTERS: readonly Chapter[] = [
  at('c1', { kind: 'eco', eco: 'D02' }),
  SECOND,
];

const NAMES = {
  taxonomyNames: { c1: 'London System' },
  distinctions: {},
  openings: {},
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
      <ChapterHeading
        chapters={CHAPTERS}
        chapter={SECOND}
        names={NAMES}
        standing={standing}
        onAll={onAll}
        headingRef={ref}
      />
    </NextIntlClientProvider>,
  );
  return { onAll, ref };
}

describe('ChapterHeading (R-275)', () => {
  it('shows All chapters, then the chapter as "Ch 2/2 · <title>"', () => {
    renderHeading();
    const all = screen.getByRole('button', {
      name: MESSAGES.repertoires.chapters.all,
    });
    const heading = screen.getByRole('heading', { level: 2 });
    expect(all.textContent).toBe('All chapters');
    expect(heading.textContent).toBe('Ch 2/2 · Prieš karaliaus indą');
    expect(
      all.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });

  it('leads All chapters with the header’s back chevron, out of its name', () => {
    renderHeading();
    const all = screen.getByRole('button', { name: 'All chapters' });
    const chevron = all.firstElementChild;
    expect(chevron?.tagName.toLowerCase()).toBe('svg');
    expect(chevron?.getAttribute('aria-hidden')).toBe('true');
    expect(chevron?.querySelector('path')?.getAttribute('d')).toBe(BACK_ICON);
    expect(all.className.split(/\s+/u)).toContain('gap-1');
  });

  it('returns to the list on All chapters', () => {
    const { onAll } = renderHeading();
    fireEvent.click(screen.getByRole('button', { name: 'All chapters' }));
    expect(onAll).toHaveBeenCalledTimes(1);
  });

  it('shows the chapter’s standing for a player who trains it', () => {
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
