import type { RepertoireGraph } from '@mychess/chess';
import { cleanup, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { graphOf, LONDON } from '../../../test/fixtures/repertoires';
import { MESSAGES } from '../../i18n/catalogue';
import type { RepertoireTraining } from '../../lib/repertoire-training';
import { SummaryLine, type SummaryAssignment } from './summary-line';
import { learningOn, pageTraining, standingsOnly } from './test-training';

const ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
const a = MESSAGES.assignment;
const GRAPH = graphOf(LONDON);
const EMPTY: RepertoireGraph = { side: 'white', variations: [], moves: [] };

/** 64% learned: 16 of 25 own moves. */
const STANDING = {
  counts: { notStarted: 5, skipped: 0, due: 4, learned: 16 },
  mastered: false,
};

/** `due` moves due, and today's variation used when `limitReached`. */
function trained(due: number, limitReached = false): RepertoireTraining {
  return pageTraining(
    {
      repertoireId: ID,
      counts: { due },
      learning: learningOn(GRAPH, { started: limitReached ? 1 : 0 }),
    },
    STANDING,
  );
}

/** Today's variations used, the repertoire's variations a day being `variationsPerDay`. */
const limited = (variationsPerDay: number): RepertoireTraining =>
  pageTraining(
    {
      repertoireId: ID,
      counts: { due: 0 },
      learning: learningOn(GRAPH, {
        variationsPerDay,
        started: variationsPerDay,
      }),
    },
    STANDING,
  );

function renderLine(
  props: {
    readonly training?: RepertoireTraining;
    readonly assignment?: SummaryAssignment;
    readonly mode?: 'browse' | 'build';
    readonly graph?: RepertoireGraph;
    readonly gaps?: number;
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
        {...(props.gaps === undefined ? {} : { gaps: props.gaps })}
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
  it('says the share learned, then Review, on one wrapping row; no Learn today (R-272)', () => {
    renderLine({ training: trained(4) });
    const learned = screen.getByText('64% learned');
    expect(href('Review 4')).toBe(`/training?mode=review&r=${ID}`);
    expect(screen.queryByRole('link', { name: /Learn/u })).toBeNull();
    // One row on a phone: the words and the button share it (the
    // buttons' box is `contents` there, R-266).
    const row = learned.parentElement?.parentElement;
    expect(row?.className).toContain('flex-wrap');
    const review = screen.getByRole('link', { name: 'Review 4' });
    expect(review.parentElement?.parentElement).toBe(row);
    // The share learned draws its bar on a desktop only (R-256).
    const bar = learned.parentElement?.querySelector('[data-state="learned"]');
    expect(bar?.closest('.lg\\:block')?.className).toContain('hidden');
    // Side and variations are not repeated (the board and "Ch 1/6" say them).
    expect(screen.queryByText(/variation|White|Black/u)).toBeNull();
  });

  it('draws Review filled, the page’s one primary button, compact and 44px high (R-264, R-275)', () => {
    renderLine({ training: trained(4) });
    const review = screen
      .getByRole('link', { name: 'Review 4' })
      .className.split(/\s+/u);
    expect(review).toEqual(
      expect.arrayContaining(['bg-accent', 'text-accent-fg', 'min-h-touch']),
    );
    expect(review).not.toContain('bg-accent-subtle');
  });

  it('runs the learned bar across the panel on a desktop with the words on its row, Review on the row under it; one wrapping row on a phone (R-266)', () => {
    renderLine({ training: trained(4) });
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

  it('ends the share learned with the mastered share, on the words’ row (R-322)', () => {
    renderLine({ training: { ...trained(4), masteredShare: 8 } });
    const words = screen.getByText('64% learned · 8% mastered');
    expect(words.className).toContain('text-fg-muted');
    expect(screen.getByRole('link', { name: 'Review 4' })).toBeDefined();
  });

  it('says no mastered share while none is learned (R-322)', () => {
    renderLine({ training: trained(4) });
    expect(screen.getByText('64% learned')).toBeDefined();
    expect(screen.queryByText(/mastered/u)).toBeNull();
  });

  it('keeps the mastered share while paused (R-222)', () => {
    renderLine({
      training: { ...standingsOnly(STANDING), masteredShare: 40 },
    });
    expect(screen.getByText('64% learned · 40% mastered')).toBeDefined();
  });

  it('never says the due count beside the share learned: Review says it', () => {
    renderLine({ training: trained(4) });
    expect(screen.queryByText(/due/u)).toBeNull();
  });

  it('has no Review with nothing due, only Practice and Test yourself over the whole repertoire: Learn variation is the variation’s (R-272, R-275, R-320, R-321)', () => {
    renderLine({ training: trained(0) });
    const links = screen.queryAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual([
      MESSAGES.repertoires.summary.practice,
      MESSAGES.repertoires.summary.selfTest,
    ]);
    expect(href(MESSAGES.repertoires.summary.practice)).toBe(
      `/training?mode=practice&r=${ID}`,
    );
    expect(href(MESSAGES.repertoires.summary.selfTest)).toBe(
      `/training?mode=test&r=${ID}`,
    );
  });

  it('offers Practice and Test yourself beside Review while moves are due (R-320, R-321)', () => {
    renderLine({ training: trained(4) });
    expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual([
      'Review 4',
      MESSAGES.repertoires.summary.practice,
      MESSAGES.repertoires.summary.selfTest,
    ]);
  });

  it('offers Test yourself but no Practice with no tracked move, neither to a viewer who may not train it now (R-320, R-321, R-46)', () => {
    const untracked = pageTraining(
      { repertoireId: ID, counts: { due: 0 }, learning: learningOn(GRAPH) },
      {
        counts: { notStarted: 25, skipped: 0, due: 0, learned: 0 },
        mastered: false,
      },
    );
    renderLine({ training: untracked });
    expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual([
      MESSAGES.repertoires.summary.selfTest,
    ]);
    expect(href(MESSAGES.repertoires.summary.selfTest)).toBe(
      `/training?mode=test&r=${ID}`,
    );
    cleanup();
    renderLine({ training: standingsOnly(STANDING) });
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('says the daily limit is reached, in variations, beside Review (decision 11, R-269)', () => {
    renderLine({ training: trained(2, true) });
    expect(
      screen.getByText(/Daily limit reached: 1 variation a day\./u),
    ).toBeDefined();
    expect(href(MESSAGES.training.repertoire.limitSettings)).toBe(
      '/settings/training',
    );
    expect(href('Review 2')).toBe(`/training?mode=review&r=${ID}`);
  });

  it('says the daily limit in one short line with a Change link on a desktop, in Learn variation’s words for a variation refused today, the full sentence on a phone (R-256)', () => {
    renderLine({ training: trained(2, true) });
    const short = screen.getByText(
      new RegExp(`^${MESSAGES.training.variation.noneLeftToday}\\.`, 'u'),
    );
    expect(short.className.split(/\s+/u)).toEqual(
      expect.arrayContaining(['hidden', 'lg:block']),
    );
    expect(
      within(short)
        .getByRole('link', { name: MESSAGES.repertoires.summary.limitChange })
        .getAttribute('href'),
    ).toBe('/settings/training');
    const full = screen.getByText(/Daily limit reached/u);
    expect(full.className.split(/\s+/u)).toContain('lg:hidden');
  });

  it('says the short line for review only', () => {
    renderLine({ training: limited(0) });
    expect(
      screen.getByText(/^Review only: no new variations\./u),
    ).toBeDefined();
  });

  it('names the repertoire’s own variations a day as the limit (R-238, R-269)', () => {
    renderLine({ training: limited(3) });
    expect(
      screen.getByText(/Daily limit reached: 3 variations a day\./u),
    ).toBeDefined();
    cleanup();
    renderLine({ training: limited(1) });
    expect(
      screen.getByText(/Daily limit reached: 1 variation a day\./u),
    ).toBeDefined();
  });

  it('says review only when the repertoire’s variations a day is 0 (R-269)', () => {
    renderLine({ training: limited(0) });
    expect(
      screen.getByText(
        /Review only: no variations a day for this repertoire\./u,
      ),
    ).toBeDefined();
    expect(href(MESSAGES.training.repertoire.limitSettings)).toBe(
      '/settings/training',
    );
  });

  it('is nothing without training or an assignment, so it leaves no gap', () => {
    renderLine();
    expect(document.body.textContent).toBe('');
  });

  it('is nothing in the builder (spec, Summary row)', () => {
    renderLine({ training: trained(4), mode: 'build' });
    expect(document.body.textContent).toBe('');
  });

  it('is nothing in an empty repertoire (spec, Empty repertoire)', () => {
    renderLine({ training: trained(4), graph: EMPTY });
    expect(document.body.textContent).toBe('');
  });
});

describe('SummaryLine: the assigned status strip', () => {
  it('names the coach, a separator, then the deadline with the days left, on the second line', () => {
    renderLine({ training: trained(4), assignment: assignment() });
    // One inline run.
    const run = screen.getByText('Rimantas V.').parentElement;
    expect(run?.textContent).toBe('Rimantas V. · deadline Nov 30 · in 4 days');
    expect(screen.getByText('deadline Nov 30 · in 4 days')).toBeDefined();
    expect(screen.queryByText(a.badge.overdue)).toBeNull();
    const strip = run?.parentElement;
    // The second line: after the row with the share learned.
    expect(strip?.previousElementSibling).toBe(
      screen.getByText('64% learned').parentElement?.parentElement,
    );
  });

  it('says one day in the singular', () => {
    renderLine({ assignment: assignment({ today: '2026-11-29' }) });
    expect(screen.getByText('deadline Nov 30 · in 1 day')).toBeDefined();
  });

  it('says deadline today on the day', () => {
    renderLine({ assignment: assignment({ today: '2026-11-30' }) });
    expect(screen.getByText('deadline today')).toBeDefined();
  });

  it('shows the Overdue pill in place of the deadline once it passed', () => {
    renderLine({
      assignment: assignment({ today: '2026-12-02', overdue: true }),
    });
    expect(screen.getByText(a.badge.overdue)).toBeDefined();
    expect(screen.queryByText(/^deadline/u)).toBeNull();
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
    expect(screen.queryByText(/deadline|due/u)).toBeNull();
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

  it('says how many gaps the player’s games show while browsing, even with nothing else to say (R-323)', () => {
    renderLine({ gaps: 3 });
    expect(screen.getByText('3 gaps from your games')).toBeDefined();
    cleanup();
    renderLine({ gaps: 1, training: trained(4) });
    expect(screen.getByText('1 gap from your games')).toBeDefined();
    expect(screen.getByText('64% learned')).toBeDefined();
  });

  it('says nothing of gaps without one, or in the builder', () => {
    renderLine({ gaps: 0 });
    expect(screen.queryByText(/from your games/u)).toBeNull();
    cleanup();
    renderLine({ gaps: 2, mode: 'build' });
    expect(screen.queryByText(/from your games/u)).toBeNull();
  });

  it('keeps the status strip in a repertoire without variations, with no row', () => {
    renderLine({
      training: trained(4),
      assignment: assignment(),
      graph: EMPTY,
    });
    expect(screen.getByText('Rimantas V.')).toBeDefined();
    expect(screen.queryByText('64% learned')).toBeNull();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
});
