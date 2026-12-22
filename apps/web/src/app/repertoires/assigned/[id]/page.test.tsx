import { positionKey } from '@mychess/chess';
import { act, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { graphOf, LONDON } from '../../../../../test/fixtures/repertoires';
import { MESSAGES } from '../../../../i18n/catalogue';
import type { AssignedRepertoirePage } from '../../../../server/assignment-pages';
import {
  pageTraining,
  standingsOnly,
} from '../../../repertoire-view/test-training';
import AssignedRepertoireNotFound from '../not-found';
import AssignedRepertoireLoading from './loading';
import AssignedRepertoirePageView from './page';

const ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';

/** Nothing started yet: "New · 10 moves". */
const NEW_STANDING = {
  counts: { notStarted: 10, skipped: 0, due: 0, learned: 0 },
  mastered: false,
};

const loader = vi.hoisted(() => ({
  data: vi.fn<(id: unknown) => Promise<AssignedRepertoirePage>>(),
  training: vi.fn<(account: unknown, id: string) => Promise<unknown>>(),
  gaps: vi.fn<
    (read: {
      accountId: string;
      repertoireId: string;
      version: number;
      graph: unknown;
    }) => Promise<unknown[]>
  >(),
}));

// Which games it reads is the db feature suite's.
vi.mock('../../../../server/game-gaps', () => ({
  repertoireGaps: loader.gaps,
}));

// The session account; requireOnboarded's redirects are session.ts's own.
vi.mock('../../../../server/session', () => ({
  requireOnboarded: () => Promise.resolve({ id: 'rokas' }),
}));

// Which counts it reads, and for whom, is the loader's own test.
vi.mock('../../../../server/training', () => ({
  repertoireTraining: loader.training,
}));

// The loader's access check (404 unless assigned to the session player
// now, live) is covered by its own test and the feature suite.
vi.mock('../../../../server/assignment-pages', () => ({
  assignedRepertoireData: loader.data,
}));

vi.mock('@lichess-org/chessground', () => ({
  Chessground: () => ({
    set: vi.fn(),
    setShapes: vi.fn(),
    selectSquare: vi.fn(),
    destroy: vi.fn(),
    state: { drawable: { current: undefined } },
  }),
}));

vi.mock('./actions', () => ({
  markSeenAction: vi.fn(() => Promise.resolve()),
  setPersonalNoteAction: vi.fn(),
}));

const NO_QUERY = Promise.resolve({});

const renderLt = (node: ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      {node}
    </NextIntlClientProvider>,
  );

/** Rokas's London from Jonas, as the loader gives it. */
function london(paused: boolean): AssignedRepertoirePage {
  return {
    repertoire: {
      id: ID,
      name: 'Londono sistema',
      side: 'white',
      version: 1,
    },
    coachName: 'Jonas',
    graph: graphOf(LONDON),
    notes: {},
    paused,
    deadline: null,
    overdue: false,
    names: { taxonomyNames: {}, distinctions: {} },
    changes: { added: [], removed: [], commentsChanged: 0 },
  };
}

describe('the assigned repertoire page', () => {
  beforeEach(() => {
    loader.training
      .mockReset()
      .mockResolvedValue(
        pageTraining({ repertoireId: ID, counts: { due: 3 } }, NEW_STANDING),
      );
    loader.gaps.mockReset().mockResolvedValue([]);
  });

  it('lists the gaps from the player’s own games read-only, with no Add a line (R-323, R-21)', async () => {
    const data = london(false);
    loader.data.mockResolvedValue(data);
    loader.gaps.mockResolvedValue([
      {
        fromKey: positionKey(
          'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1',
        ),
        san: 'f5',
        games: 1,
        lastGameId: 'g-1',
      },
    ]);
    renderLt(
      await AssignedRepertoirePageView({
        params: Promise.resolve({ id: ID }),
        searchParams: NO_QUERY,
      }),
    );
    expect(loader.gaps).toHaveBeenCalledExactlyOnceWith({
      accountId: 'rokas',
      repertoireId: data.repertoire.id,
      version: data.repertoire.version,
      graph: data.graph,
    });
    const section = screen.getByRole('region', {
      name: 'Gaps from your games',
    });
    expect(section.textContent).toContain('1. d4 1... f5');
    expect(within(section).getByText('1 game')).toBeDefined();
    expect(
      within(section).queryByRole('button', { name: 'Add a line' }),
    ).toBeNull();
    expect(screen.getByText('1 gap from your games')).toBeDefined();
  });

  it('opens on the variation the query names, else on the variation list (R-270, R-275)', async () => {
    loader.data.mockResolvedValue(london(false));
    /** The open variation's number, or `list` on the variation list. */
    const open = async (variation?: string | string[]) => {
      const { unmount } = renderLt(
        await AssignedRepertoirePageView({
          params: Promise.resolve({ id: ID }),
          searchParams: Promise.resolve({ variation }),
        }),
      );
      const heading = screen.queryByRole('heading', { level: 2 });
      const said =
        heading === null
          ? 'list'
          : /^Ch (\d+)\/2 · /u.exec(heading.textContent)?.[1];
      unmount();
      return said;
    };
    expect(await open('c2')).toBe('2');
    expect(await open('c9')).toBe('list');
    expect(await open()).toBe('list');
  });

  it('loads the repertoire the path names and shows it', async () => {
    loader.data.mockResolvedValue(london(false));
    renderLt(
      await AssignedRepertoirePageView({
        params: Promise.resolve({ id: ID }),
        searchParams: NO_QUERY,
      }),
    );
    expect(loader.data).toHaveBeenCalledWith(ID);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Londono sistema' }),
    ).toBeDefined();
    expect(screen.getByRole('application')).toBeDefined();
  });

  it('trains it from its page, with its counts (R-142)', async () => {
    loader.data.mockResolvedValue(london(false));
    renderLt(
      await AssignedRepertoirePageView({
        params: Promise.resolve({ id: ID }),
        searchParams: NO_QUERY,
      }),
    );
    expect(loader.training).toHaveBeenCalledWith({ id: 'rokas' }, ID, null);
    expect(
      screen.getByRole('link', { name: 'Review 3' }).getAttribute('href'),
    ).toBe(`/training?mode=review&r=${ID}`);
    // Learning starts from a variation (R-272).
    expect(screen.queryByRole('link', { name: /today/u })).toBeNull();
    // In time: no estimate (R-317).
    expect(screen.queryByText(/after the deadline/u)).toBeNull();
  });

  it('says when its deadline would be missed, with the raise, and its deadline loads it (R-317)', async () => {
    loader.data.mockResolvedValue({ ...london(false), deadline: '2026-12-20' });
    loader.training.mockResolvedValue({
      ...pageTraining({ repertoireId: ID }, NEW_STANDING),
      late: { kind: 'late', daysLate: 6, raise: { perDay: 3, daysLate: 0 } },
    });
    renderLt(
      await AssignedRepertoirePageView({
        params: Promise.resolve({ id: ID }),
        searchParams: NO_QUERY,
      }),
    );
    expect(loader.training).toHaveBeenCalledWith(
      { id: 'rokas' },
      ID,
      '2026-12-20',
    );
    expect(
      screen.getByText(
        'At this pace you finish about 6 days after the deadline.',
      ),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Raise to 3 variations a day' }),
    ).toBeDefined();
  });

  it('hides Review and Learn while paused, and says it is paused (R-46)', async () => {
    loader.data.mockResolvedValue(london(true));
    // The loader decides a paused assignment trains nothing (its own test).
    loader.training.mockResolvedValue(standingsOnly(NEW_STANDING));
    renderLt(
      await AssignedRepertoirePageView({
        params: Promise.resolve({ id: ID }),
        searchParams: NO_QUERY,
      }),
    );
    expect(screen.queryByRole('link', { name: /Review/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Learn/ })).toBeNull();
    expect(screen.getByText(MESSAGES.assignment.badge.paused)).toBeDefined();
  });
});

describe('the assigned repertoire page when it is not the player’s', () => {
  it('says so and leads back to Repertoires', () => {
    renderLt(<AssignedRepertoireNotFound />);
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: MESSAGES.assignment.page.notFound,
      }),
    ).toBeDefined();
    expect(
      screen
        .getByRole('link', { name: 'Back to Repertoires' })
        .getAttribute('href'),
    ).toBe('/repertoires');
  });
});

describe('the assigned repertoire page while it loads', () => {
  it('shows a busy board frame with no board', () => {
    renderLt(<AssignedRepertoireLoading />);
    expect(screen.getByRole('main').getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByRole('application')).toBeNull();
  });

  it('says it is loading only after about a second', () => {
    vi.useFakeTimers();
    try {
      renderLt(<AssignedRepertoireLoading />);
      const line = screen.getByRole('status');
      expect(line.textContent).toBe('');
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(line.textContent).toBe(MESSAGES.repertoires.loading);
    } finally {
      vi.useRealTimers();
    }
  });
});
