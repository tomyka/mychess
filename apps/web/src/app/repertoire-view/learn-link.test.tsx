import { untrackedIn } from '@mychess/chess';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { graphOf, LONDON } from '../../../test/fixtures/repertoires';
import { MESSAGES } from '../../i18n/catalogue';
import { TEXT_LINK } from '../settings/styles';
import { LearnLink } from './learn-link';
import type { TrainNow } from '../../server/training';
import { learning, trainNow } from './test-training';

const london = graphOf(LONDON);
const [chapterId = '', otherChapter = ''] = london.chapters.map((c) => c.id);
/** The first chapter's own moves: what learning it teaches, whole (R-269). */
const COUNT = untrackedIn(london, chapterId, new Set()).length;

const training = (over: { started?: number; open?: string } = {}): TrainNow =>
  trainNow({
    repertoireId: 'r1',
    counts: { due: 0, toLearn: COUNT },
    learn: learning('r1', { chaptersPerDay: 1, ...over }),
  });

function renderLink(train: TrainNow, chapter = chapterId) {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <LearnLink
        training={train}
        graph={london}
        focus={{ chapterId: chapter }}
      />
    </NextIntlClientProvider>,
  );
}

describe('LearnLink (R-272)', () => {
  it('links to learning the chapter, with its count, as a text link under the move list, not a button (R-264)', () => {
    renderLink(training());
    const link = screen.getByRole('link', {
      name: `Learn this chapter (${String(COUNT)})`,
    });
    expect(link.getAttribute('href')).toBe(
      `/training?mode=learn&r=r1&chapter=${chapterId}`,
    );
    expect(link.className).toBe(TEXT_LINK);
  });

  it('continues the chapter in progress with today’s chapter used (R-270)', () => {
    renderLink(training({ started: 1, open: chapterId }));
    expect(
      screen.getByRole('link', {
        name: `Learn this chapter (${String(COUNT)})`,
      }),
    ).toBeDefined();
  });

  it('is hidden when no chapter may start today (R-269)', () => {
    renderLink(training({ started: 1 }));
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('is hidden for a chapter that waits on another in progress (R-270)', () => {
    renderLink(training({ open: chapterId }), otherChapter);
    expect(screen.queryByRole('link')).toBeNull();
  });
});
