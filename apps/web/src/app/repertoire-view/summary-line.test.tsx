import type { RepertoireGraph } from '@mychess/chess';
import { cleanup, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { graphOf, LONDON } from '../../../test/fixtures/repertoires';
import { MESSAGES } from '../../i18n/catalogue';
import type { RepertoireTraining } from '../../server/training';
import { SummaryLine, type SummaryAssignment } from './summary-line';
import { learning, pageTraining, standingsOnly } from './test-training';

const ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
const a = MESSAGES.assignment;
const GRAPH = graphOf(LONDON);
const EMPTY: RepertoireGraph = { side: 'white', chapters: [], moves: [] };

/** 64% learned: 16 of 25 own moves. */
const STANDING = {
  counts: { notStarted: 5, skipped: 0, due: 4, learned: 16 },
  mastered: false,
};

function trained(
  due: number,
  toLearn: number,
  limitReached = false,
): RepertoireTraining {
  return pageTraining(
    { repertoireId: ID, counts: { due, toLearn }, limitReached },
    STANDING,
  );
}

function renderLine(
  props: {
    readonly training?: RepertoireTraining;
    readonly assignment?: SummaryAssignment;
    readonly mode?: 'browse' | 'build';
    readonly graph?: RepertoireGraph;
  } = {},
): void {
  render(
    <NextIntlClientProvider
      locale="en"
      messages={MESSAGES}
      timeZone="Europe/Vilnius"
    >
      <SummaryLine
        training={props.training}
        assignment={props.assignment}
        state={{ mode: props.mode ?? 'browse', graph: props.graph ?? GRAPH }}
      />
    </NextIntlClientProvider>,
  );
}

const href = (name: string) =>
  screen.getByRole('link', { name }).getAttribute('href');

const assignment = (
  over: Partial<SummaryAssignment> = {},
): SummaryAssignment => ({
  coachName: 'Rimantas V.',
  deadline: '2026-11-30',
  today: '2026-11-26',
  overdue: false,
  paused: false,
  ...over,
});

describe('SummaryLine (spec, Summary row)', () => {
  it('says the share learned, then Review and Learn today, on one wrapping row', () => {
    renderLine({ training: trained(4, 9) });
    const learned = screen.getByText('64% learned');
    expect(href('Review 4')).toBe(`/training?mode=review&r=${ID}`);
    expect(href('Learn 9 today')).toBe(`/training?mode=learn&r=${ID}`);
    // One row on a phone: the words and both buttons share it (the
    // buttons' box is `contents` there, R-266).
    const row = learned.parentElement?.parentElement;
    expect(row?.className).toContain('flex-wrap');
    const review = screen.getByRole('link', { name: 'Review 4' });
    expect(review.parentElement?.parentElement).toBe(row);
    // The share learned draws its bar on a desktop only (R-256).
    const bar = learned.parentElement?.querySelector('.bg-learned');
    expect(bar?.closest('.lg\\:block')?.className).toContain('hidden');
    // Side and chapters are not repeated (the board and "Ch 1/6" say them).
    expect(screen.queryByText(/chapter|White|Black/u)).toBeNull();
  });

  it('draws the first train link filled, the page’s one primary button, and the other tonal, both compact and 44px high (R-264)', () => {
    const looks = (): readonly (readonly string[])[] =>
      ['Review 4', 'Learn 9 today'].map((name) =>
        screen.getByRole('link', { name }).className.split(/\s+/u),
      );
    renderLine({ training: trained(4, 9) });
    const [review, learn] = looks();
    expect(review).toEqual(
      expect.arrayContaining(['bg-accent', 'text-accent-fg', 'px-3']),
    );
    expect(review).not.toContain('bg-accent-subtle');
    expect(learn).toEqual(
      expect.arrayContaining(['bg-accent-subtle', 'text-accent', 'px-3']),
    );
    for (const look of [review, learn])
      expect(look).toEqual(expect.arrayContaining(['text-sm', 'min-h-touch']));
  });

  it('fills Learn today when nothing is due (R-264)', () => {
    renderLine({ training: trained(0, 9) });
    const learn = screen
      .getByRole('link', { name: 'Learn 9 today' })
      .className.split(/\s+/u);
    expect(learn).toContain('bg-accent');
    expect(learn).not.toContain('bg-accent-subtle');
  });

  it('runs the learned bar across the panel on a desktop with the words on its row, the train links on the row under it; one wrapping row on a phone (R-266)', () => {
    renderLine({ training: trained(4, 9) });
    const standing = screen.getByText('64% learned').parentElement;
    const row = standing?.parentElement;
    expect(row?.className.split(/\s+/u)).toEqual(
      expect.arrayContaining(['flex-wrap', 'lg:flex-col', 'lg:items-stretch']),
    );
    const links = screen.getByRole('link', { name: 'Review 4' }).parentElement;
    expect(links?.parentElement).toBe(row);
    expect(links?.previousElementSibling).toBe(standing);
    // Its own row on a desktop; on a phone the links stay items of the row.
    expect(links?.className.split(/\s+/u)).toEqual(
      expect.arrayContaining(['contents', 'lg:flex', 'lg:flex-wrap']),
    );
  });

  it('says New with the size while nothing is started', () => {
    renderLine({
      training: standingsOnly({
        counts: { notStarted: 15, skipped: 0, due: 0, learned: 0 },
        mastered: false,
      }),
    });
    expect(screen.getByText('New · 15 moves')).toBeDefined();
  });

  it('shows Mastered as the pill', () => {
    renderLine({
      training: standingsOnly({
        counts: { notStarted: 0, skipped: 0, due: 0, learned: 25 },
        mastered: true,
      }),
    });
    expect(screen.getByText(MESSAGES.coach.progress.mastered)).toBeDefined();
    expect(screen.queryByText(/learned/u)).toBeNull();
  });

  it('never says the due count beside the share learned: Review says it', () => {
    renderLine({ training: trained(4, 0) });
    expect(screen.queryByText(/due/u)).toBeNull();
  });

  it('leaves out a button whose count is zero', () => {
    renderLine({ training: trained(0, 9) });
    expect(screen.queryByRole('link', { name: /Review/u })).toBeNull();
    expect(href('Learn 9 today')).toBe(`/training?mode=learn&r=${ID}`);
  });

  it('has no buttons with nothing due and nothing to learn', () => {
    renderLine({ training: trained(0, 0) });
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('says the daily limit is reached in place of Learn (decision 11)', () => {
    renderLine({ training: trained(2, 0, true) });
    expect(screen.queryByRole('link', { name: /Learn/u })).toBeNull();
    expect(
      // The day's one chapter; its words are Task 8's (R-269).
      screen.getByText(/Daily limit reached: 1 new move a day\./u),
    ).toBeDefined();
    expect(href(MESSAGES.training.repertoire.limitSettings)).toBe(
      '/settings#training',
    );
    expect(href('Review 2')).toBe(`/training?mode=review&r=${ID}`);
  });

  it('says the daily limit in one short line with a Change link on a desktop, the full sentence on a phone (R-256)', () => {
    renderLine({ training: trained(2, 0, true) });
    const short = screen.getByText(/^Today's 1 new move is done\./u);
    expect(short.className.split(/\s+/u)).toEqual(
      expect.arrayContaining(['hidden', 'lg:block']),
    );
    expect(
      within(short)
        .getByRole('link', { name: MESSAGES.repertoires.summary.limitChange })
        .getAttribute('href'),
    ).toBe('/settings#training');
    const full = screen.getByText(/Daily limit reached/u);
    expect(full.className.split(/\s+/u)).toContain('lg:hidden');
  });

  it('says the short line in the singular and for review only', () => {
    renderLine({
      training: pageTraining(
        {
          repertoireId: ID,
          counts: { due: 0, toLearn: 0 },
          learn: learning(ID, { chaptersPerDay: 1, own: 1, started: 1 }),
          limitReached: true,
        },
        STANDING,
      ),
    });
    expect(screen.getByText(/^Today's 1 new move is done\./u)).toBeDefined();
    cleanup();
    renderLine({
      training: pageTraining(
        {
          repertoireId: ID,
          counts: { due: 0, toLearn: 0 },
          learn: learning(ID, { chaptersPerDay: 1, own: 0 }),
          limitReached: true,
        },
        STANDING,
      ),
    });
    expect(screen.getByText(/^Review only: no new moves\./u)).toBeDefined();
  });

  it('names the repertoire’s own new moves a day as the limit (R-238)', () => {
    renderLine({
      training: pageTraining(
        {
          repertoireId: ID,
          counts: { due: 0, toLearn: 0 },
          // Its own number, not the default (R-238).
          learn: learning(ID, { chaptersPerDay: 1, own: 3, started: 3 }),
          limitReached: true,
        },
        STANDING,
      ),
    });
    expect(
      screen.getByText(/Daily limit reached: 3 new moves a day\./u),
    ).toBeDefined();
  });

  it('says review only when the repertoire’s own number is 0 (R-238)', () => {
    renderLine({
      training: pageTraining(
        {
          repertoireId: ID,
          counts: { due: 0, toLearn: 0 },
          learn: learning(ID, { chaptersPerDay: 1, own: 0 }),
          limitReached: true,
        },
        STANDING,
      ),
    });
    expect(
      screen.getByText(
        /Review only: no new moves a day for this repertoire\./u,
      ),
    ).toBeDefined();
    expect(href(MESSAGES.training.repertoire.limitSettings)).toBe(
      '/settings#training',
    );
  });

  it('is nothing without training or an assignment, so it leaves no gap', () => {
    renderLine();
    expect(document.body.textContent).toBe('');
  });

  it('is nothing in the builder (spec, Summary row)', () => {
    renderLine({ training: trained(4, 9), mode: 'build' });
    expect(document.body.textContent).toBe('');
  });

  it('is nothing in an empty repertoire (spec, Empty repertoire)', () => {
    renderLine({ training: trained(4, 9), graph: EMPTY });
    expect(document.body.textContent).toBe('');
  });
});

describe('SummaryLine: the assigned status strip', () => {
  it('names the coach, a separator, then the deadline with the days left, on the second line', () => {
    renderLine({ training: trained(4, 9), assignment: assignment() });
    // One inline run: no flex gap widens the first separator (sign-off).
    const run = screen.getByText('Rimantas V.').parentElement;
    expect(run?.textContent).toBe('Rimantas V. · due Nov 30 · in 4 days');
    expect(run?.className ?? '').not.toMatch(/flex|gap/u);
    expect(screen.getByText('due Nov 30 · in 4 days')).toBeDefined();
    expect(screen.queryByText(a.badge.overdue)).toBeNull();
    const strip = run?.parentElement;
    // The second line: after the row with the share learned.
    expect(strip?.previousElementSibling).toBe(
      screen.getByText('64% learned').parentElement?.parentElement,
    );
  });

  it('says one day in the singular', () => {
    renderLine({ assignment: assignment({ today: '2026-11-29' }) });
    expect(screen.getByText('due Nov 30 · in 1 day')).toBeDefined();
  });

  it('says due today on the day', () => {
    renderLine({ assignment: assignment({ today: '2026-11-30' }) });
    expect(screen.getByText('due today')).toBeDefined();
  });

  it('shows the Overdue pill in place of the deadline once it passed', () => {
    renderLine({
      assignment: assignment({ today: '2026-12-02', overdue: true }),
    });
    expect(screen.getByText(a.badge.overdue)).toBeDefined();
    expect(screen.queryByText(/^due/u)).toBeNull();
    const run = screen.getByText('Rimantas V.').parentElement;
    expect(run?.textContent).toBe('Rimantas V.');
    // The pills follow the run, after the flex gap.
    expect(run?.parentElement?.textContent).toBe(
      `Rimantas V.${a.badge.overdue}`,
    );
  });

  it('shows no deadline, and no separator, when there is none', () => {
    renderLine({ assignment: assignment({ deadline: null }) });
    expect(screen.getByText('Rimantas V.').parentElement?.textContent).toBe(
      'Rimantas V.',
    );
    expect(screen.queryByText(/due/u)).toBeNull();
  });

  it('keeps the share learned while paused, with the Paused pill and no buttons (R-222, R-46)', () => {
    // While paused the loader gives the standing and nothing to train.
    renderLine({
      training: standingsOnly(STANDING),
      assignment: assignment({ paused: true }),
    });
    expect(screen.getByText('64% learned')).toBeDefined();
    expect(screen.getByText(a.badge.paused)).toBeDefined();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('keeps the status strip in a repertoire without chapters, with no row', () => {
    renderLine({
      training: trained(4, 9),
      assignment: assignment(),
      graph: EMPTY,
    });
    expect(screen.getByText('Rimantas V.')).toBeDefined();
    expect(screen.queryByText('64% learned')).toBeNull();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
});
