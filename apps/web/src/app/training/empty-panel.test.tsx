import { CHAPTER_REFUSALS } from '@mychess/chess';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { EmptyPanel, type ScopedRepertoire } from './empty-panel';

const T = MESSAGES.training;
const LINKS = { back: '/', learn: '/l', review: '/r' };
const WAITS = {
  kind: 'chapterInProgress',
  refusal: { reason: CHAPTER_REFUSALS.inProgress, chapterId: 'c1' },
} as const;

function renderPanel(scoped: ScopedRepertoire | null): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <EmptyPanel state={WAITS} nextDue={null} links={LINKS} scoped={scoped} />
    </NextIntlClientProvider>,
  );
}

const heading = (): string | null =>
  screen.getByRole('heading', { level: 2 }).textContent;

describe('EmptyPanel, a chapter in progress (R-270)', () => {
  it('names the chapter and opens it on the repertoire page', () => {
    renderPanel({ id: 'r1', kind: 'own', chapterTitles: { c1: 'Najdorf' } });
    expect(heading()).toBe('Finish Najdorf first');
    expect(
      screen
        .getByRole('link', { name: T.empty.chapterInProgress.open })
        .getAttribute('href'),
    ).toBe('/repertoires/r1?chapter=c1');
  });

  it('says a chapter is in progress when it has no title for it, still with the way to it', () => {
    renderPanel({ id: 'r1', kind: 'assigned', chapterTitles: {} });
    expect(heading()).toBe(T.chapter.inProgress);
    expect(
      screen
        .getByRole('link', { name: T.empty.chapterInProgress.open })
        .getAttribute('href'),
    ).toBe('/repertoires/assigned/r1?chapter=c1');
  });

  it('offers no way to the chapter without a scoped repertoire', () => {
    renderPanel(null);
    expect(heading()).toBe(T.chapter.inProgress);
    expect(screen.getByText(T.empty.chapterInProgress.body)).toBeDefined();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
