import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gameFamily } from '@mychess/chess';
import { broadcastMonthSchema, fideIdSchema } from '@mychess/domain';
import type { FidePlayer } from '@mychess/integrations';
import { MESSAGES } from '../../i18n/catalogue';
import type {
  FidePollState,
  FideSearchState,
  SearchSnapshot,
  StartedSearch,
} from '../../server/fide-search';
import type { PrepRowsState } from '../../server/prep';
import { outOfOrder } from '../../../test/dom-order';
import { FideSearch } from './fide-search';
import { POLL_MS } from './use-search-progress';

const en = MESSAGES.fide;

const server = vi.hoisted(() => ({
  start:
    vi.fn<(previous: unknown, form: FormData) => Promise<FideSearchState>>(),
  poll: vi.fn<(token: unknown) => Promise<FidePollState>>(),
  prep: vi.fn<(input: unknown) => Promise<PrepRowsState>>(),
}));

vi.mock('./actions', () => ({
  startFideSearchAction: server.start,
  pollFideSearchAction: server.poll,
  prepRowsAction: server.prep,
}));

type Game = SearchSnapshot['games'][number];

const GAME: Game = {
  url: 'https://lichess.org/broadcast/synthetic/round-1/abc/game1',
  source: { kind: 'month', month: broadcastMonthSchema.parse('2026-10') },
  official: true,
  date: '2026-10-14',
  event: 'Synthetic Open 2026',
  eco: 'B12',
  opening: 'Caro-Kann Defense: Advance Variation',
  family: 'Caro-Kann Defense',
  speed: 'rapid',
  colour: 'white',
  opponent: { name: 'Testas, Jonas', fideId: fideIdSchema.parse(90_000_002) },
  outcome: 'win',
};

/** `GAME` with `over`, its family decided from its ECO code and name as the server does. */
const withGame = (over: Partial<Game>): Game => {
  const game = { ...GAME, ...over };
  return { ...game, family: gameFamily(game.eco, game.opening) };
};

const progress = (ready: number, waiting = 0, unavailable = 0) => ({
  total: 12,
  ready,
  waiting,
  unavailable,
});

const snapshot = (over: Partial<SearchSnapshot> = {}): SearchSnapshot => ({
  progress: progress(12),
  games: [GAME],
  truncated: false,
  ...over,
});

const PLAYER: FidePlayer = {
  name: 'Jonaitis, Rokas',
  federation: 'LTU',
  title: null,
  standardRating: 2312,
};

const SEARCH: StartedSearch = {
  token: 'token-1',
  fideId: fideIdSchema.parse(13_400_002),
  player: PLAYER,
  snapshot: snapshot(),
};

const started = (search: Partial<StartedSearch> = {}): FideSearchState => ({
  kind: 'started',
  search: { ...SEARCH, ...search },
});

function renderPage(restore = false): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <FideSearch truncatedLimit={1000} restore={restore} />
    </NextIntlClientProvider>,
  );
}

const field = () => screen.getByLabelText<HTMLInputElement>(en.idLabel);

/** The games of the chosen variation (R-328, level 4). */
const gameItems = () =>
  within(screen.getByRole('region', { name: /^Games:/ })).getAllByRole(
    'listitem',
  );

/** The one game of the chosen variation. */
function gameItem(): HTMLElement {
  const [item, ...more] = gameItems();
  if (item === undefined || more.length > 0)
    throw new Error('not exactly one game');
  return item;
}

async function search(raw: string): Promise<void> {
  fireEvent.change(field(), { target: { value: raw } });
  fireEvent.click(screen.getByRole('button', { name: en.submit }));
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  // The drill-down keeps its level in the address (R-328).
  window.history.replaceState(null, '', '/players');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  server.start.mockReset().mockResolvedValue(started());
  server.poll.mockReset();
  // The Prepare panel's rows have their own tests (prepare-panel.test.tsx).
  server.prep.mockReset().mockResolvedValue({
    kind: 'rows',
    side: 'white',
    source: 'games',
    rows: [],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the FIDE ID search form', () => {
  it('asks for a FIDE ID or a name, on a text keyboard, and sends it', async () => {
    renderPage();
    // Posted even before hydration: a native GET would put the ID in the URL.
    expect(field().form?.method).toBe('post');
    // Not numeric: a name is typed here too (R-305).
    expect(field().inputMode).toBe('search');
    expect(field().name).toBe('fideId');
    expect(screen.getByText(en.idHint)).toBeDefined();
    await search('13400002');
    expect(server.start.mock.lastCall?.[1].get('fideId')).toBe('13400002');
  });

  it('puts the hint between the field and the button, for a phone', () => {
    renderPage();
    const hint = screen.getByText(en.idHint);
    const button = screen.getByRole('button', { name: en.submit });
    expect(
      field().compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      hint.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('shows a refusal right under the field, before the hint, and describes the field with it (#381)', async () => {
    server.start.mockResolvedValue({
      kind: 'refused',
      refusal: 'fide.idInvalid',
    });
    renderPage();
    await search('12a');
    const error = screen.getByRole('status');
    const hint = screen.getByText(en.idHint);
    const button = screen.getByRole('button', { name: en.submit });
    expect(outOfOrder([field(), error, hint, button])).toEqual([]);
    const described = (field().getAttribute('aria-describedby') ?? '').split(
      ' ',
    );
    expect(described[0]).toBe(error.id);
    expect(described).toContain(hint.id);
  });

  it('says it is searching, and is busy, while the search runs', async () => {
    let answer: (state: FideSearchState) => void = () => undefined;
    server.start.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderPage();
    await search('13400002');
    const button = screen.getByRole<HTMLButtonElement>('button', {
      name: en.searching,
    });
    expect(button.disabled).toBe(true);
    expect(field().form?.getAttribute('aria-busy')).toBe('true');
    await act(async () => {
      answer(started());
      await Promise.resolve();
    });
    expect(field().form?.getAttribute('aria-busy')).toBe('false');
  });

  it('hides the last refusal while the next search runs (UX)', async () => {
    server.start.mockResolvedValueOnce({
      kind: 'refused',
      refusal: 'fide.idInvalid',
    });
    renderPage();
    await search('12a');
    expect(screen.getByRole('status').textContent).toBe(en.idInvalid);
    let answer: (state: FideSearchState) => void = () => undefined;
    server.start.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await search('13400002');
    expect(screen.getByRole('status').textContent).toBe('');
    expect(field().getAttribute('aria-invalid')).toBeNull();
    await act(async () => {
      answer({ kind: 'refused', refusal: 'fide.idInvalid' });
      await Promise.resolve();
    });
    expect(screen.getByRole('status').textContent).toBe(en.idInvalid);
    expect(field().getAttribute('aria-invalid')).toBe('true');
  });

  it('is not busy when idle', () => {
    renderPage();
    expect(field().form?.getAttribute('aria-busy')).toBe('false');
  });

  it.each([
    ['fide.idBlank', en.idBlank],
    ['fide.idInvalid', en.idInvalid],
    ['fide.idTooLong', en.idTooLong],
    ['fide.searchUnavailable', en.searchUnavailable],
  ] as const)(
    'shows the refusal %s and keeps what was typed',
    async (refusal, text) => {
      server.start.mockResolvedValue({ kind: 'refused', refusal });
      renderPage();
      await search('12a');
      expect(screen.getByRole('status').textContent).toBe(text);
      expect(field().value).toBe('12a');
      expect(field().getAttribute('aria-invalid')).toBe('true');
    },
  );

  it('names the limit when there were too many searches', async () => {
    server.start.mockResolvedValue({
      kind: 'refused',
      refusal: 'fide.tooManySearches',
      limit: 10,
    });
    renderPage();
    await search('13400002');
    expect(screen.getByRole('status').textContent).toBe(
      'Too many searches: at most 10 a minute. Wait a minute and try again.',
    );
  });
});

describe('before a search (#381)', () => {
  it('explains, under the form, what a search shows', () => {
    renderPage();
    const explained = screen.getByText(en.emptyState);
    expect(outOfOrder([field(), explained])).toEqual([]);
  });

  it('still explains it after a refusal, as nothing was found yet', async () => {
    server.start.mockResolvedValue({
      kind: 'refused',
      refusal: 'fide.idInvalid',
    });
    renderPage();
    await search('12a');
    expect(screen.getByText(en.emptyState)).toBeDefined();
  });

  it('gives way to the result once a search starts', async () => {
    renderPage();
    await search('13400002');
    expect(screen.queryByText(en.emptyState)).toBeNull();
  });
});

describe('a search result', () => {
  it('heads the result with the player’s name, federation and standard rating', async () => {
    renderPage();
    await search('13400002');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Jonaitis, Rokas' }),
    ).toBeDefined();
    expect(
      screen.getByText('FIDE ID 13400002 · LTU · standard rating 2312'),
    ).toBeDefined();
    expect(screen.getByText('All 12 months ready')).toBeDefined();
  });

  it('says unrated for a player with no standard rating', async () => {
    server.start.mockResolvedValue(
      started({ player: { ...PLAYER, standardRating: null } }),
    );
    renderPage();
    await search('13400002');
    expect(screen.getByText('FIDE ID 13400002 · LTU · unrated')).toBeDefined();
  });

  it('heads the result with the ID alone when Lichess gave no player', async () => {
    server.start.mockResolvedValue(started({ player: null }));
    renderPage();
    await search('13400002');
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Games of FIDE ID 13400002',
      }),
    ).toBeDefined();
    expect(screen.queryByText(/standard rating/)).toBeNull();
  });

  it('lists a game: date, event, opponent, result, opening and its Lichess link', async () => {
    renderPage();
    await search('13400002');
    const item = within(gameItem());
    // Formatted for the page's language (R-180: English).
    expect(item.getByText('Oct 14, 2026 · Synthetic Open 2026')).toBeDefined();
    // The result beside the opponent, read by a screen reader too; the
    // colour is the section's, not repeated on the game (#347 F1).
    const opponent = item.getByText('vs Testas, Jonas (FIDE 90000002)');
    const result = item.getByText(en.win);
    expect(result.parentElement).toBe(opponent.parentElement);
    // Its speed as R-312's icon, before the opponent (R-313).
    const speed = item.getByRole('img', { name: MESSAGES.games.speed.rapid });
    expect(speed.parentElement).toBe(opponent.parentElement);
    expect(outOfOrder([speed, opponent])).toEqual([]);
    expect(result.closest('[aria-hidden]')).toBeNull();
    expect(item.queryByText(/^(White|Black)$/)).toBeNull();
    // Inside the family's group, the variation alone (#347 F2).
    expect(item.getByText('B12 Advance Variation')).toBeDefined();
    const link = screen.getByRole('link', {
      name: `${en.openOnLichess} ${en.newTab}`,
    });
    expect(link.getAttribute('href')).toBe(GAME.url);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('shows each result from the player’s side, an opponent without an ID, and an unknown date', async () => {
    const games: Game[] = [
      { ...GAME, url: `${GAME.url}1`, colour: 'black', outcome: 'loss' },
      { ...GAME, url: `${GAME.url}2`, outcome: 'draw', date: null },
      {
        ...GAME,
        url: `${GAME.url}3`,
        outcome: 'unknown',
        opponent: { name: 'Kitas, Petras', fideId: null },
        eco: null,
        opening: null,
        family: null,
      },
    ];
    server.start.mockResolvedValue(started({ snapshot: snapshot({ games }) }));
    renderPage();
    await search('13400002');
    // As White (their most) the Caro-Kann first, then Other; then as Black.
    const drawn = within(gameItem());
    // A draw is the draw pill (#381).
    expect(drawn.getByText(en.draw).dataset['outcome']).toBe('draw');
    expect(
      drawn.getByText(`${en.dateUnknown} · Synthetic Open 2026`),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /^Other/ }));
    const unfinished = within(gameItem());
    expect(unfinished.getByText(en.unknown)).toBeDefined();
    expect(unfinished.getByText('vs Kitas, Petras')).toBeDefined();
    expect(unfinished.queryByText(/FIDE|B12/)).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(en.colour.black) }),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(within(gameItem()).getByText(en.loss)).toBeDefined();
  });

  it('shows the whole opening name when it has no variation', async () => {
    const games: Game[] = [withGame({ eco: 'C42', opening: 'Russian Game' })];
    server.start.mockResolvedValue(started({ snapshot: snapshot({ games }) }));
    renderPage();
    await search('13400002');
    const item = within(gameItem());
    expect(item.getByText('C42 Russian Game')).toBeDefined();
  });

  it('links no game whose address is not a Lichess game address', async () => {
    const games: Game[] = [
      { ...GAME, url: 'https://evil.example/lichess.org/x' },
      // On lichess.org, but outside the domain's game URL pattern.
      { ...GAME, url: 'https://lichess.org/x?next=https://evil.example' },
    ];
    server.start.mockResolvedValue(started({ snapshot: snapshot({ games }) }));
    renderPage();
    await search('13400002');
    expect(gameItems()).toHaveLength(2);
    expect(
      screen.queryByRole('link', { name: new RegExp(en.openOnLichess) }),
    ).toBeNull();
  });

  it('says when no game was found and nothing is left to wait for', async () => {
    server.start.mockResolvedValue(
      started({
        snapshot: snapshot({ games: [], progress: progress(1, 0, 11) }),
      }),
    );
    renderPage();
    await search('13400002');
    expect(screen.getByText(en.noGames)).toBeDefined();
    expect(screen.queryByText(en.noMonths)).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByText(/CC BY-SA/)).toBeNull();
  });

  it('says no game was found in the ready months so far while others are prepared', async () => {
    server.start.mockResolvedValue(
      started({
        snapshot: snapshot({ games: [], progress: progress(3, 9) }),
      }),
    );
    renderPage();
    await search('13400002');
    expect(
      screen.getByText('No games of this player in the 3 ready months so far.'),
    ).toBeDefined();
    expect(screen.getByText(en.monthsWaiting)).toBeDefined();
    expect(screen.queryByText(en.noGames)).toBeNull();
  });

  it('says it of one ready month in the singular', async () => {
    server.start.mockResolvedValue(
      started({
        snapshot: snapshot({ games: [], progress: progress(1, 11) }),
      }),
    );
    renderPage();
    await search('13400002');
    expect(
      screen.getByText('No games of this player in the 1 ready month so far.'),
    ).toBeDefined();
  });

  it('says nothing of games while no month is ready yet', async () => {
    server.start.mockResolvedValue(
      started({
        snapshot: snapshot({ games: [], progress: progress(0, 12) }),
      }),
    );
    renderPage();
    await search('13400002');
    expect(screen.queryByText(/so far/)).toBeNull();
    expect(screen.queryByText(en.noGames)).toBeNull();
    expect(screen.queryByText(en.noMonths)).toBeNull();
    expect(screen.getByText(en.monthsWaiting)).toBeDefined();
  });

  it('says no month could be searched when none is ready or waiting', async () => {
    server.start.mockResolvedValue(
      started({
        snapshot: snapshot({ games: [], progress: progress(0, 0, 12) }),
      }),
    );
    renderPage();
    await search('13400002');
    expect(screen.getByText(en.noMonths)).toBeDefined();
    expect(screen.queryByText(en.noGames)).toBeNull();
  });

  it('says only the newest games are shown when the list was cut', async () => {
    server.start.mockResolvedValue(
      started({ snapshot: snapshot({ truncated: true }) }),
    );
    renderPage();
    await search('13400002');
    expect(
      screen.getByText('Only the newest 1,000 games are shown.'),
    ).toBeDefined();
  });

  it('counts unavailable months apart, and does not poll for them', async () => {
    server.start.mockResolvedValue(
      started({ snapshot: snapshot({ progress: progress(10, 0, 2) }) }),
    );
    renderPage();
    await search('13400002');
    expect(screen.getByText('10 of 12 months ready')).toBeDefined();
    expect(
      screen.getByText('2 months unavailable, retried tomorrow.'),
    ).toBeDefined();
    expect(screen.queryByText(en.monthsWaiting)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(3 * POLL_MS));
    expect(server.poll).not.toHaveBeenCalled();
  });
});

describe('the games as a drill-down (R-328)', () => {
  let n = 0;
  const found = (over: Partial<Game>): Game => {
    n += 1;
    return withGame({ url: `${GAME.url}-${String(n)}`, ...over });
  };

  async function showGames(games: Game[]): Promise<void> {
    server.start.mockResolvedValue(started({ snapshot: snapshot({ games }) }));
    renderPage();
    await search('13400002');
  }

  const region = (name: string) => screen.getByRole('region', { name });
  const items = (name: string) => within(region(name)).getAllByRole('listitem');

  it('shows the colour they had most, its openings, the top one’s variations and games', async () => {
    await showGames([
      found({ colour: 'black', outcome: 'loss' }),
      found({}),
      found({ opening: 'Caro-Kann Defense: Panov Attack', eco: 'B14' }),
      found({ opening: 'Russian Game', eco: 'C42', outcome: 'draw' }),
    ]);
    expect(
      screen
        .getByRole('button', { name: new RegExp(en.colour.white) })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(items(en.openings.white).map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Caro-Kann Defense/),
      expect.stringMatching(/^Russian Game/),
    ]);
    expect(
      items('Variations of Caro-Kann Defense').map((li) => li.textContent),
    ).toEqual([
      expect.stringMatching(/^Advance Variation/),
      expect.stringMatching(/^Panov Attack/),
    ]);
    const games = region('Games: Caro-Kann Defense, Advance Variation');
    // Each game names its variation; the levels name the family (#347 F2).
    expect(within(games).getByText('B12 Advance Variation')).toBeDefined();
    expect(within(games).getByText(en.win)).toBeDefined();
  });

  it('opens a new search on its own default colour, at the top, whatever a former one left in the address', async () => {
    window.history.replaceState(
      { drillDepth: 2 },
      '',
      '/players?colour=black&opening=Caro-Kann+Defense&variation=',
    );
    await showGames([found({}), found({})]);
    expect(window.location.search).toBe('');
    expect(
      screen
        .getByRole('button', { name: new RegExp(en.colour.white) })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('colours the score’s numbers as the results are coloured (#347 F5)', async () => {
    await showGames([
      found({}),
      found({ outcome: 'draw' }),
      found({ outcome: 'loss' }),
    ]);
    const [row] = items(en.openings.white);
    const glance = within(
      row?.querySelector('[aria-hidden] [data-outcome]')?.parentElement ??
        document.body,
    );
    expect(glance.getByText('+1').dataset['outcome']).toBe('win');
    expect(glance.getByText('=1').dataset['outcome']).toBe('draw');
    expect(glance.getByText('−1').dataset['outcome']).toBe('loss');
  });

  it('lists a variation’s games newest first', async () => {
    await showGames([
      found({ date: '2026-03-01', event: 'March Open' }),
      found({ date: null, event: 'Undated Cup' }),
      found({ date: '2026-09-01', event: 'September Open' }),
    ]);
    const texts = items('Games: Caro-Kann Defense, Advance Variation').map(
      (li) => li.textContent,
    );
    expect(texts[0]).toContain('September Open');
    expect(texts[1]).toContain('March Open');
    expect(texts[2]).toContain('Undated Cup');
  });

  it('puts the games with no opening under Other, last', async () => {
    await showGames([
      found({ opening: null, eco: null }),
      found({ opening: null, eco: null }),
      found({ opening: 'Russian Game' }),
    ]);
    expect(items(en.openings.white).map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Russian Game/),
      expect.stringMatching(new RegExp(`^${en.prep.other}`)),
    ]);
  });

  it('keeps the chosen opening while new games come in', async () => {
    const first = [
      found({ opening: 'Alekhine Defense' }),
      found({ opening: 'Alekhine Defense' }),
      found({ opening: 'Benoni Defense' }),
    ];
    server.start.mockResolvedValue(
      started({
        snapshot: snapshot({ progress: progress(2, 10), games: first }),
      }),
    );
    server.poll.mockResolvedValueOnce({
      kind: 'progress',
      snapshot: snapshot({
        games: [
          ...first,
          found({ opening: 'Dutch Defense' }),
          found({ opening: 'Dutch Defense' }),
          found({ opening: 'Dutch Defense' }),
        ],
      }),
    });
    renderPage();
    await search('13400002');
    fireEvent.click(
      within(region(en.openings.white)).getByRole('button', {
        name: /^Benoni Defense/,
      }),
    );
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(items(en.openings.white)[0]?.textContent).toMatch(/^Dutch Defense/);
    expect(region('Variations of Benoni Defense')).toBeDefined();
  });

  it('credits the Lichess broadcasts and their CC BY-SA 4.0 licence under the games', async () => {
    await showGames([found({})]);
    const broadcasts = screen.getByRole('link', {
      name: `Lichess broadcasts ${en.newTab}`,
    });
    const licence = screen.getByRole('link', {
      name: `CC BY-SA 4.0 ${en.newTab}`,
    });
    expect(broadcasts.getAttribute('href')).toBe(
      'https://lichess.org/broadcast',
    );
    expect(licence.getAttribute('href')).toBe(
      'https://creativecommons.org/licenses/by-sa/4.0/',
    );
    for (const link of [broadcasts, licence]) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
    expect(broadcasts.parentElement?.textContent).toBe(
      `Games from Lichess broadcasts ${en.newTab} · CC BY-SA 4.0 ${en.newTab}`,
    );
    const [game] = screen.getAllByRole('listitem');
    expect(
      Number(game?.compareDocumentPosition(broadcasts)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe('while months are being prepared', () => {
  it('polls with the search token until no month is waiting', async () => {
    server.start.mockResolvedValue(
      started({ snapshot: snapshot({ progress: progress(2, 10), games: [] }) }),
    );
    server.poll
      .mockResolvedValueOnce({
        kind: 'progress',
        snapshot: snapshot({ progress: progress(7, 4, 1), games: [] }),
      })
      .mockResolvedValueOnce({
        kind: 'progress',
        snapshot: snapshot({ progress: progress(11, 0, 1) }),
      });
    renderPage();
    await search('13400002');
    expect(screen.getByText('2 of 12 months ready')).toBeDefined();
    expect(screen.getByText(en.monthsWaiting)).toBeDefined();
    expect(screen.queryByText(en.noGames)).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(POLL_MS - 1));
    expect(server.poll).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(server.poll).toHaveBeenLastCalledWith('token-1');
    expect(screen.getByText('7 of 12 months ready')).toBeDefined();
    expect(
      screen.getByText('1 month unavailable, retried tomorrow.'),
    ).toBeDefined();

    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(screen.getByText('11 of 12 months ready')).toBeDefined();
    expect(screen.queryByText(en.monthsWaiting)).toBeNull();
    expect(gameItems()).toHaveLength(1);

    await act(() => vi.advanceTimersByTimeAsync(3 * POLL_MS));
    expect(server.poll).toHaveBeenCalledTimes(2);
  });

  it('tries again at the next interval after a poll fails', async () => {
    server.start.mockResolvedValue(
      started({ snapshot: snapshot({ progress: progress(2, 10) }) }),
    );
    server.poll
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ kind: 'progress', snapshot: snapshot() });
    renderPage();
    await search('13400002');
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(server.poll).toHaveBeenCalledTimes(2);
    expect(screen.getByText('All 12 months ready')).toBeDefined();
  });

  it('tries again at the next interval after the server says a poll failed', async () => {
    server.start.mockResolvedValue(
      started({ snapshot: snapshot({ progress: progress(2, 10) }) }),
    );
    server.poll
      .mockResolvedValueOnce({ kind: 'failed' })
      .mockResolvedValueOnce({ kind: 'progress', snapshot: snapshot() });
    renderPage();
    await search('13400002');
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(screen.getByText('2 of 12 months ready')).toBeDefined();
    expect(screen.getByText(en.monthsWaiting)).toBeDefined();
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(server.poll).toHaveBeenCalledTimes(2);
    expect(screen.getByText('All 12 months ready')).toBeDefined();
  });

  it('announces only the months-ready line, and the expiry when it comes (#347)', async () => {
    server.start.mockResolvedValue(
      started({ snapshot: snapshot({ progress: progress(2, 10, 1) }) }),
    );
    server.poll.mockResolvedValue({ kind: 'expired' });
    renderPage();
    await search('13400002');
    const result = within(screen.getByRole('region', { name: PLAYER.name }));
    const announced = () =>
      result.getAllByRole('status').map((status) => status.textContent);
    expect(announced()).toEqual(['2 of 12 months ready', '']);
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(announced()).toEqual(['2 of 12 months ready', en.searchExpired]);
  });

  it('stops and says so when the search has expired', async () => {
    server.start.mockResolvedValue(
      started({ snapshot: snapshot({ progress: progress(2, 10) }) }),
    );
    server.poll.mockResolvedValue({ kind: 'expired' });
    renderPage();
    await search('13400002');
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(screen.getByText(en.searchExpired)).toBeDefined();
    expect(screen.queryByText(en.monthsWaiting)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(3 * POLL_MS));
    expect(server.poll).toHaveBeenCalledOnce();
  });

  it('follows only the newest search', async () => {
    server.start
      .mockResolvedValueOnce(
        started({
          token: 'old',
          snapshot: snapshot({ progress: progress(2, 10) }),
        }),
      )
      .mockResolvedValueOnce(
        started({
          token: 'new',
          snapshot: snapshot({ progress: progress(3, 9) }),
        }),
      );
    server.poll.mockImplementation(() =>
      Promise.resolve({
        kind: 'progress',
        snapshot: snapshot({ progress: progress(3, 9) }),
      }),
    );
    renderPage();
    await search('13400002');
    await search('13400003');
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(server.poll.mock.calls).toEqual([['new']]);
  });
});

describe('the FIDE search by name (R-305)', () => {
  const PLAYERS = [
    {
      id: 12801801,
      name: 'Jankauskas, Gracijus',
      federation: 'LTU',
      title: 'FM',
      standardRating: 2100,
    },
    {
      id: 12812315,
      name: 'Jankauskas, Andrius',
      federation: 'LTU',
      title: null,
      standardRating: null,
    },
  ];
  const candidates = (players: typeof PLAYERS = PLAYERS): FideSearchState => ({
    kind: 'candidates',
    name: 'Jankauskas',
    players,
  });

  it('lists the players the name matches, with what tells them apart', async () => {
    server.start.mockResolvedValue(candidates());
    renderPage();
    await search('Jankauskas');
    expect(server.start.mock.lastCall?.[1].get('fideId')).toBe('Jankauskas');
    expect(
      screen.getByRole('heading', { name: 'FIDE players matching Jankauskas' }),
    ).toBeDefined();
    expect(screen.getByText('FM Jankauskas, Gracijus')).toBeDefined();
    expect(
      screen.getByText('FIDE ID 12801801 · LTU · standard rating 2100'),
    ).toBeDefined();
    expect(screen.getByText('FIDE ID 12812315 · LTU · unrated')).toBeDefined();
  });

  it('searches the FIDE ID of the player picked', async () => {
    server.start
      .mockResolvedValueOnce(candidates())
      .mockResolvedValueOnce(started());
    renderPage();
    await search('Jankauskas');
    const [first] = screen.getAllByRole('button', { name: en.pick });
    if (first === undefined) throw new Error('no candidate');
    fireEvent.click(first);
    await act(async () => {
      await Promise.resolve();
    });
    expect(server.start.mock.lastCall?.[1].get('fideId')).toBe('12801801');
    expect(
      screen.queryByRole('heading', { name: /FIDE players matching/ }),
    ).toBeNull();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Jonaitis, Rokas' }),
    ).toBeDefined();
  });

  it('says what to do when no player matches', async () => {
    server.start.mockResolvedValue(candidates([]));
    renderPage();
    await search('Jankauskas');
    expect(
      screen.getByText(
        'No FIDE player matches Jankauskas. Check the spelling, or use the FIDE ID.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: en.pick })).toBeNull();
  });
});

describe('back from a prep check (R-326)', () => {
  const KEY = 'mychess.players.prep';
  const ROW = {
    family: 'Caro-Kann Defense',
    share: 1,
    entries: [7],
    lines: ['Advance'],
    flag: null,
    notMet: false,
    unmatched: false,
    checkable: true,
    ticked: true,
  };

  /** What the tab keeps: `search`, and the panel on Black with the Caro-Kann unticked. */
  const keep = (search: StartedSearch): void => {
    window.sessionStorage.setItem(
      KEY,
      JSON.stringify({
        search,
        prep: { side: 'black', ticks: { 'black Caro-Kann Defense': false } },
      }),
    );
  };

  afterEach(() => {
    window.sessionStorage.clear();
  });

  it('shows the search the tab kept, its panel as it was left', async () => {
    keep(SEARCH);
    server.prep.mockResolvedValue({
      kind: 'rows',
      side: 'black',
      source: 'games',
      rows: [ROW],
    });
    renderPage(true);
    await act(async () => {
      await Promise.resolve();
    });
    expect(
      screen.getByRole('heading', { level: 2, name: 'Jonaitis, Rokas' }),
    ).toBeDefined();
    // The Player of Black faces the opponent's White.
    expect(
      screen
        .getByRole('button', { name: new RegExp(en.colour.white) })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', { name: /Caro-Kann/ })
        .checked,
    ).toBe(false);
    expect(server.start).not.toHaveBeenCalled();
  });

  it('polls on with its token if a month was still waiting', async () => {
    keep({ ...SEARCH, snapshot: snapshot({ progress: progress(10, 2) }) });
    server.poll.mockResolvedValue({ kind: 'progress', snapshot: snapshot() });
    renderPage(true);
    expect(screen.getByText('10 of 12 months ready')).toBeDefined();
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(server.poll).toHaveBeenCalledExactlyOnceWith('token-1');
    expect(screen.getByText('All 12 months ready')).toBeDefined();
  });

  it('shows nothing kept unless opened from a check', () => {
    keep(SEARCH);
    renderPage();
    expect(screen.getByText(en.emptyState)).toBeDefined();
  });

  it('gives way to a new search', async () => {
    keep(SEARCH);
    server.start.mockResolvedValue(started({ token: 'token-2', player: null }));
    renderPage(true);
    await search('13400003');
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Games of FIDE ID 13400002',
      }),
    ).toBeDefined();
  });

  it('keeps the search as it stands, and the panel, when the check starts', async () => {
    server.start.mockResolvedValue(
      started({ snapshot: snapshot({ progress: progress(10, 2) }) }),
    );
    server.poll.mockResolvedValue({ kind: 'progress', snapshot: snapshot() });
    server.prep.mockResolvedValue({
      kind: 'rows',
      side: 'white',
      source: 'games',
      rows: [ROW],
    });
    renderPage();
    await search('13400002');
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    fireEvent.click(screen.getByRole('link', { name: 'Check 1 opening' }));
    expect(JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null')).toEqual(
      JSON.parse(
        JSON.stringify({
          search: { ...SEARCH, snapshot: snapshot() },
          // The one game found has the opponent as White: the Player is Black.
          prep: { side: 'black', ticks: {} },
        }),
      ),
    );
  });
});
