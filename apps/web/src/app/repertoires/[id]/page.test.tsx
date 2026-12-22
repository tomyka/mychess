import { positionKey } from '@mychess/chess';
import { act, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { graphOf, LONDON } from '../../../../test/fixtures/repertoires';
import { MESSAGES } from '../../../i18n/catalogue';
import type { RepertoirePageData } from '../../../server/repertoires';
import { pageTraining } from '../../repertoire-view/test-training';
import RepertoireLoading from './loading';
import RepertoireNotFound from '../not-found';
import RepertoirePage from './page';

const ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';

const loader = vi.hoisted(() => ({
  data: vi.fn<(id: unknown) => Promise<RepertoirePageData>>(),
}));

// The loader's access check (404 for anything not the viewer's) and its
// sign-in redirect are covered by the feature suite; which training it
// reads, and for whom, by its own test.
vi.mock('../../../server/repertoires', () => ({
  repertoirePageData: loader.data,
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
  savePersonalNoteAction: vi.fn(),
  renameRepertoireAction: vi.fn(),
  deleteRepertoireAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/repertoires/r-1',
}));

/** Rokas's London (two variations) as the loader gives it. */
const LONDON_DATA: RepertoirePageData = {
  repertoire: { id: ID, side: 'white', name: 'Londono sistema', version: 2 },
  graph: graphOf(LONDON),
  notes: {},
  names: { taxonomyNames: {}, distinctions: {} },
  coachNotes: [],
  forkNotes: [],
  training: pageTraining(
    { repertoireId: ID, counts: { due: 4 } },
    {
      counts: { notStarted: 10, skipped: 0, due: 0, learned: 0 },
      mastered: false,
    },
  ),
  gaps: [],
};

/** A gap from Rokas's games: 1... f5, where the London answers d5 and Nf6. */
const GAP = {
  fromKey: positionKey(
    'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1',
  ),
  san: 'f5',
  games: 2,
  lastGameId: 'g-1',
};

const NO_QUERY = Promise.resolve({});

function renderIn(element: React.ReactNode): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      {element}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  loader.data.mockReset().mockResolvedValue(LONDON_DATA);
});

describe('the repertoire page', () => {
  it('opens on the variation the query names, else on the variation list (screen note, R-275)', async () => {
    /** The open variation's number, or `list` on the variation list. */
    const open = async (variation?: string | string[]) => {
      const { unmount } = render(
        <NextIntlClientProvider locale="en" messages={MESSAGES}>
          {await RepertoirePage({
            params: Promise.resolve({ id: ID }),
            searchParams: Promise.resolve({ variation }),
          })}
        </NextIntlClientProvider>,
      );
      const heading = screen.queryByRole('heading', { level: 2 });
      const list = screen.queryByRole('list', {
        name: MESSAGES.repertoires.variations.title,
      });
      const said =
        heading === null
          ? list === null
            ? 'neither'
            : 'list'
          : /^Ch (\d+)\/2 · /u.exec(heading.textContent)?.[1];
      unmount();
      return said;
    };
    expect(await open('c2')).toBe('2');
    expect(await open('c9')).toBe('list');
    expect(await open(['c2', 'c1'])).toBe('list');
    expect(await open()).toBe('list');
  });

  it('loads the repertoire of the id and shows it', async () => {
    renderIn(
      await RepertoirePage({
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

  it('trains the repertoire from its page, with its counts (R-142)', async () => {
    renderIn(
      await RepertoirePage({
        params: Promise.resolve({ id: ID }),
        searchParams: NO_QUERY,
      }),
    );
    expect(
      screen.getByRole('link', { name: 'Review 4' }).getAttribute('href'),
    ).toBe(`/training?mode=review&r=${ID}`);
    // Learning starts from a variation (R-272).
    expect(screen.queryByRole('link', { name: /today/u })).toBeNull();
  });

  it('lists the gaps from the owner’s games under the variations, each with Add a line (R-323)', async () => {
    loader.data.mockResolvedValue({ ...LONDON_DATA, gaps: [GAP] });
    renderIn(
      await RepertoirePage({
        params: Promise.resolve({ id: ID }),
        searchParams: NO_QUERY,
      }),
    );
    const section = screen.getByRole('region', {
      name: 'Gaps from your games',
    });
    expect(section.textContent).toContain('1. d4 1... f5');
    expect(within(section).getByText('2 games')).toBeDefined();
    expect(
      within(section)
        .getByRole('link', { name: 'Latest game' })
        .getAttribute('href'),
    ).toBe('/games/g-1');
    expect(
      within(section).getByRole('button', { name: 'Add a line' }),
    ).toBeDefined();
    expect(screen.getByText('1 gap from your games')).toBeDefined();
  });

  it('shows no gaps section without gaps', async () => {
    renderIn(
      await RepertoirePage({
        params: Promise.resolve({ id: ID }),
        searchParams: NO_QUERY,
      }),
    );
    expect(
      screen.queryByRole('region', { name: 'Gaps from your games' }),
    ).toBeNull();
    expect(screen.queryByText(/from your games/u)).toBeNull();
  });

  it('leaves assigning and sharing to its Repertoire screen (R-226)', async () => {
    renderIn(
      await RepertoirePage({
        params: Promise.resolve({ id: ID }),
        searchParams: NO_QUERY,
      }),
    );
    expect(
      screen.queryByRole('heading', { name: MESSAGES.assignment.panel.title }),
    ).toBeNull();
    expect(
      screen.queryByRole('heading', { name: MESSAGES.share.title }),
    ).toBeNull();
    expect(
      screen
        .getByRole('link', { name: MESSAGES.repertoires.more })
        .getAttribute('href'),
    ).toBe(`/repertoires/${ID}/manage`);
  });

  it('says the same thing for a missing and a foreign repertoire', () => {
    renderIn(<RepertoireNotFound />);
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: MESSAGES.repertoire.notFound,
      }),
    ).toBeDefined();
    expect(
      screen
        .getByRole('link', { name: 'Back to Repertoires' })
        .getAttribute('href'),
    ).toBe('/repertoires');
  });

  it('shows a busy board frame while it loads', () => {
    renderIn(<RepertoireLoading />);
    expect(screen.getByRole('main').getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByRole('application')).toBeNull();
  });

  it('says it is loading only after about a second', () => {
    vi.useFakeTimers();
    try {
      renderIn(<RepertoireLoading />);
      const line = screen.getByRole('status');
      expect(line.textContent).toBe('');
      act(() => {
        vi.advanceTimersByTime(999);
      });
      expect(line.textContent).toBe('');
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(line.textContent).toBe(MESSAGES.repertoires.loading);
    } finally {
      vi.useRealTimers();
    }
  });
});
