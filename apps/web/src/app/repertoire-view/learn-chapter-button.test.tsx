import {
  CHAPTER_REFUSALS,
  ok,
  refuse,
  type ChapterLearnState,
} from '@mychess/chess';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { COMPACT_TONAL } from '../buttons';
import { LearnChapterButton } from './learn-chapter-button';

const R = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
const c = MESSAGES.training.chapter;

const titleOf = (chapterId: string): string =>
  chapterId === 'c1' ? 'Italian' : 'Other';

function renderButton(state: ChapterLearnState) {
  return render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <LearnChapterButton
        repertoireId={R}
        chapterId="c2"
        state={state}
        titleOf={titleOf}
      />
    </NextIntlClientProvider>,
  );
}

/** The one button and the words its aria-describedby points at. */
function lockedButton(): { button: HTMLElement; reason: string | null } {
  const button = screen.getByRole('button', { name: c.learnPlain });
  const id = button.getAttribute('aria-describedby') ?? '';
  return {
    button,
    reason: document.getElementById(id)?.textContent ?? null,
  };
}

describe('LearnChapterButton (R-272, R-275)', () => {
  it('starts the chapter: a link with its new moves to learning it, tonal, as Review is the page’s one filled button (R-264)', () => {
    renderButton(ok({ kind: 'start', count: 10 }));
    const link = screen.getByRole('link', { name: 'Learn chapter (10)' });
    expect(link.getAttribute('href')).toBe(
      `/training?mode=learn&r=${R}&chapter=c2`,
    );
    expect(link.className).toBe(COMPACT_TONAL);
  });

  it('continues the chapter in progress with its moves left (R-270)', () => {
    renderButton(ok({ kind: 'continue', count: 3 }));
    expect(
      screen.getByRole('link', { name: 'Learn chapter (3)' }),
    ).toBeDefined();
  });

  it('is unavailable while another chapter is in progress, described by the chapter to finish (R-270)', () => {
    renderButton(refuse(CHAPTER_REFUSALS.inProgress, { chapterId: 'c1' }));
    const { button, reason } = lockedButton();
    expect(reason).toBe('Finish Italian first');
    // Unavailable, not pending: it stays focusable, so its reason is reached.
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('is unavailable once the day’s chapters are used, and says so (R-269)', () => {
    renderButton(refuse(CHAPTER_REFUSALS.noneLeftToday));
    const { button, reason } = lockedButton();
    expect(reason).toBe('No chapters left today');
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });

  it('shows nothing for a chapter with nothing new', () => {
    const { container } = renderButton(refuse(CHAPTER_REFUSALS.nothingNew));
    expect(container.textContent).toBe('');
  });
});
