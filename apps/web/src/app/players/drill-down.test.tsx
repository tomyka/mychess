// The Players drill-down (R-328): the colour the opponent had and its
// default, their openings with the prep rows' boxes, badges and the check
// (R-326, R-327), an opening's variations and a variation's games, the
// speed filter over every level, and the address that a phone's Back
// follows.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { gameFamily } from '@mychess/chess';
import { broadcastMonthSchema, fideIdSchema } from '@mychess/domain';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type { SearchSnapshot, StartedSearch } from '../../server/fide-search';
import type { PrepRow, PrepRowsState } from '../../server/prep';
import { Drilldown } from './drill-down';
import { parseSavedSearch, type PrepChoice } from './saved-search';

const fide = MESSAGES.fide;
const en = fide.prep;

const server = vi.hoisted(() => ({
  rows: vi.fn<(input: unknown) => Promise<PrepRowsState>>(),
}));

vi.mock('./actions', () => ({ prepRowsAction: server.rows }));

type Game = SearchSnapshot['games'][number];

let made = 0;

/** A found game where the searched player, the opponent, had `colour`. */
const game = (
  colour: Game['colour'],
  opening: string | null,
  over: Partial<Game> = {},
): Game => {
  made += 1;
  const found = {
    url: `https://lichess.org/broadcast/synthetic/round-1/abc/game${String(made)}`,
    source: { kind: 'month', month: broadcastMonthSchema.parse('2026-10') },
    official: true,
    date: '2026-10-14',
    event: 'Synthetic Open 2026',
    eco: null,
    opening,
    speed: 'classical',
    colour,
    opponent: { name: 'Testas, Jonas', fideId: fideIdSchema.parse(90_000_002) },
    outcome: 'win',
    ...over,
  } as const;
  // As the server decides it (fide-search.ts).
  return { ...found, family: gameFamily(found.eco, found.opening) };
};

const NAJDORF = 'Sicilian Defense: Najdorf Variation';

/** Nine games as Black (against the Player of White), one as White. */
const GAMES: readonly Game[] = [
  game('black', NAJDORF, { date: '2026-03-01', event: 'Old Open' }),
  game('black', `${NAJDORF}, English Attack`, { date: '2026-09-01' }),
  game('black', NAJDORF, { date: '2026-11-20', event: 'New Open' }),
  game('black', 'Sicilian Defense: Alapin Variation', { outcome: 'loss' }),
  game('black', 'French Defense: Advance Variation', { speed: 'blitz' }),
  game('black', 'French Defense: Advance Variation', { outcome: 'draw' }),
  game('black', 'Caro-Kann Defense'),
  game('black', "Queen's Gambit Declined"),
  game('black', null),
  game('white', 'Russian Game'),
];

const row = (over: Partial<PrepRow>): PrepRow => ({
  family: 'Sicilian Defense',
  share: 0.5,
  entries: [10],
  flag: null,
  notMet: false,
  unmatched: false,
  checkable: true,
  ticked: true,
  ...over,
});

const SICILIAN = row({ entries: [10, 11] });
const FRENCH = row({ family: 'French Defense', entries: [20] });
const CARO = row({
  family: 'Caro-Kann Defense',
  entries: [],
  flag: { kind: 'after', line: '1. e4 c6' },
  checkable: false,
  ticked: false,
});
const QUEENS = row({
  family: "Queen's Gambit Declined",
  entries: [],
  notMet: true,
  checkable: false,
  ticked: false,
});
const OTHER = row({
  family: null,
  entries: [],
  checkable: false,
  ticked: false,
});

const answer = (
  rows: readonly PrepRow[],
  source: 'games' | 'covered' = 'games',
  side: 'white' | 'black' = 'white',
): PrepRowsState => ({ kind: 'rows', side, source, rows });

const SEARCH: StartedSearch = {
  token: 'token-1',
  fideId: fideIdSchema.parse(13_400_002),
  player: null,
  snapshot: {
    progress: { total: 12, ready: 12, waiting: 0, unavailable: 0 },
    games: GAMES,
    truncated: false,
  },
};

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

async function renderDrill(
  games: readonly Game[] = GAMES,
  initial: PrepChoice | null = null,
): Promise<void> {
  const snapshot = { ...SEARCH.snapshot, games };
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <Drilldown
        search={{ ...SEARCH, snapshot }}
        snapshot={snapshot}
        header={<h2>Header</h2>}
        initial={initial}
      />
    </NextIntlClientProvider>,
  );
  await settle();
}

const toggle = (name: string) =>
  screen.getByRole('button', { name: new RegExp(name) });
const region = (name: string) => screen.getByRole('region', { name });
const box = (name: string) =>
  screen.getByRole<HTMLInputElement>('checkbox', {
    name: `Include ${name} in the check`,
  });
const checkLink = (count: number) =>
  screen.getByRole('link', {
    name: `Check ${String(count)} ${count === 1 ? 'opening' : 'openings'}`,
  });
const openingItems = () =>
  within(region(fide.openings.black)).getAllByRole('listitem');
const query = () => new URLSearchParams(window.location.search);

/** The opening row at `index`, to query within. */
function opening(index: number) {
  const item = openingItems()[index];
  if (item === undefined) throw new Error(`no opening row ${String(index)}`);
  return within(item);
}

beforeEach(() => {
  window.history.replaceState(null, '', '/players');
  window.sessionStorage.clear();
  server.rows
    .mockReset()
    .mockResolvedValue(answer([SICILIAN, FRENCH, CARO, QUEENS, OTHER]));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the colour the opponent had (level 1)', () => {
  it('starts on the colour they had most, and asks prep for the Player of the other side', async () => {
    await renderDrill();
    expect(toggle(fide.colour.black).getAttribute('aria-pressed')).toBe('true');
    expect(toggle(fide.colour.white).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(toggle(fide.colour.black).textContent).toContain('9 games');
    expect(toggle(fide.colour.white).textContent).toContain('1 game');
    expect(toggle(fide.colour.black).textContent).toContain(
      fide.colourFor.black,
    );
    expect(server.rows).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ side: 'white' }),
    );
  });

  it('starts on White when they had more games as White, and on Black on a tie', async () => {
    await renderDrill([game('white', 'Russian Game'), game('white', null)]);
    expect(toggle(fide.colour.white).getAttribute('aria-pressed')).toBe('true');
  });

  it('starts on Black on a tie', async () => {
    await renderDrill([game('white', null), game('black', null)]);
    expect(toggle(fide.colour.black).getAttribute('aria-pressed')).toBe('true');
  });

  it('switches colour, asking prep for the other side and naming the colour in the address', async () => {
    await renderDrill();
    fireEvent.click(toggle(fide.colour.white));
    await settle();
    expect(toggle(fide.colour.white).getAttribute('aria-pressed')).toBe('true');
    expect(server.rows).toHaveBeenLastCalledWith({
      side: 'black',
      games: [{ eco: null, opening: 'Russian Game', count: 1 }],
    });
    expect(query().get('colour')).toBe('white');
    expect(region(fide.openings.white)).toBeDefined();
  });
});

describe('their openings (level 2)', () => {
  it('lists them most first with share, score and badge, Other last, prepared ones ticked', async () => {
    await renderDrill();
    const items = openingItems();
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Sicilian Defense/),
      expect.stringMatching(/^French Defense/),
      expect.stringMatching(/^Caro-Kann Defense/),
      expect.stringMatching(/^Queen's Gambit Declined/),
      expect.stringMatching(new RegExp(`^${en.other}`)),
    ]);
    const [sicilian, french, caro, queens, other] = items.map((li) =>
      within(li),
    );
    expect(sicilian?.getByText(fide.mostLikely)).toBeDefined();
    expect(french?.queryByText(fide.mostLikely)).toBeNull();
    expect(sicilian?.getByText('44% of their games as Black')).toBeDefined();
    expect(
      sicilian?.getByText('4 games · 3 won, 0 drawn, 1 lost'),
    ).toBeDefined();
    expect(sicilian?.getByText(en.badge.covered)).toBeDefined();
    expect(caro?.getByText(en.badge.gap)).toBeDefined();
    expect(queens?.getByText(en.badge.notMet)).toBeDefined();
    expect(other?.queryByText(en.badge.covered)).toBeNull();
    expect(box('Sicilian Defense').checked).toBe(true);
    expect(box('French Defense').checked).toBe(true);
    expect(box('Caro-Kann Defense').disabled).toBe(true);
    expect(box("Queen's Gambit Declined").disabled).toBe(true);
    expect(other?.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText(en.oneOff)).toBeDefined();
  });

  it('badges a family none of whose games is in the opening table (#529)', async () => {
    server.rows.mockResolvedValue(
      answer([
        row({
          family: 'French Defense',
          entries: [],
          unmatched: true,
          checkable: false,
          ticked: false,
        }),
      ]),
    );
    await renderDrill();
    expect(opening(1).getByText(en.badge.unmatched)).toBeDefined();
  });

  it('links to the check over the ticked openings, keeping the search and the choice first', async () => {
    await renderDrill();
    expect(checkLink(2).getAttribute('href')).toBe(
      '/training?mode=prep&side=white&o=10,11,20',
    );
    fireEvent.click(box('French Defense'));
    expect(checkLink(1).getAttribute('href')).toBe(
      '/training?mode=prep&side=white&o=10,11',
    );
    fireEvent.click(checkLink(1));
    const saved = parseSavedSearch(
      window.sessionStorage.getItem('mychess.players.prep'),
    );
    expect(saved?.prep).toEqual({
      side: 'white',
      ticks: { 'white French Defense': false },
    });
    expect(saved?.search.snapshot.games).toHaveLength(GAMES.length);
  });

  it('offers no check with nothing ticked', async () => {
    await renderDrill();
    fireEvent.click(box('Sicilian Defense'));
    fireEvent.click(box('French Defense'));
    const button = screen.getByRole('button', { name: 'Check 0 openings' });
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(screen.queryByRole('link', { name: /Check/ })).toBeNull();
  });

  it('offers no check over more entries than one address carries', async () => {
    const many = Array.from({ length: 51 }, (_, i) => i);
    server.rows.mockResolvedValue(answer([row({ entries: many })]));
    await renderDrill();
    expect(
      screen
        .getByRole('button', { name: 'Check 1 opening' })
        .hasAttribute('disabled'),
    ).toBe(true);
    expect(screen.getByText(en.tooMany)).toBeDefined();
  });

  it('brings back the side and the ticks a restored search had', async () => {
    server.rows.mockResolvedValue(answer([SICILIAN, FRENCH]));
    await renderDrill(GAMES, {
      side: 'white',
      ticks: { 'white Sicilian Defense': false },
    });
    expect(toggle(fide.colour.black).getAttribute('aria-pressed')).toBe('true');
    expect(box('Sicilian Defense').checked).toBe(false);
    expect(box('French Defense').checked).toBe(true);
  });

  it('starts on the colour a restored side faces, whatever the games say', async () => {
    server.rows.mockResolvedValue(answer([], 'games', 'black'));
    await renderDrill(GAMES, { side: 'black', ticks: {} });
    expect(toggle(fide.colour.white).getAttribute('aria-pressed')).toBe('true');
  });

  it('says while the rows are asked for, and offers to ask again when that fails', async () => {
    server.rows.mockRejectedValueOnce(new Error('offline'));
    await renderDrill();
    expect(screen.getByText(en.failed)).toBeDefined();
    expect(opening(0).queryByRole('checkbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: en.retry }));
    expect(screen.getByText(en.loading)).toBeDefined();
    await settle();
    expect(server.rows).toHaveBeenCalledTimes(2);
    expect(box('Sicilian Defense').checked).toBe(true);
  });

  it('says a refused request in words', async () => {
    server.rows.mockResolvedValue({
      kind: 'refused',
      refusal: 'fide.prep.invalid',
    });
    await renderDrill();
    expect(screen.getByText(en.invalid)).toBeDefined();
  });

  describe('for a colour with no games (R-327)', () => {
    const covered = [
      row({ family: 'Sicilian Defense', share: null, ticked: false }),
      row({
        family: 'French Defense',
        share: null,
        entries: [30],
        ticked: false,
      }),
    ];

    it("lists the Player's families unticked, with no variations or games", async () => {
      server.rows.mockResolvedValue(answer(covered, 'covered'));
      await renderDrill([]);
      expect(server.rows).toHaveBeenCalledWith({ side: 'white', games: [] });
      expect(screen.getByText(en.noGames)).toBeDefined();
      expect(box('Sicilian Defense').checked).toBe(false);
      expect(screen.queryByText(/of their games/)).toBeNull();
      expect(screen.queryByRole('region', { name: /Variations/ })).toBeNull();
      fireEvent.click(box('French Defense'));
      expect(checkLink(1).getAttribute('href')).toBe(
        '/training?mode=prep&side=white&o=30',
      );
    });

    it('says when none of the games found are of that colour', async () => {
      server.rows.mockResolvedValue(answer(covered, 'covered', 'black'));
      await renderDrill([game('black', 'Caro-Kann Defense')], {
        side: 'black',
        ticks: {},
      });
      expect(toggle(fide.colour.white).textContent).toContain('0 games');
      expect(screen.getByText(en.noGamesAgainst.black)).toBeDefined();
      expect(screen.queryByText(en.noGames)).toBeNull();
      expect(box('Sicilian Defense').checked).toBe(false);
    });

    it('says when the repertoires of the side name nothing to check', async () => {
      server.rows.mockResolvedValue(answer([], 'covered'));
      await renderDrill([]);
      expect(screen.getByText(en.noCovered.white)).toBeDefined();
      expect(screen.queryByRole('list')).toBeNull();
    });
  });
});

describe('an opening’s variations (level 3) and a variation’s games (level 4)', () => {
  it('shows the most likely opening’s variations and games by default', async () => {
    await renderDrill();
    const variations = region('Variations of Sicilian Defense');
    const items = within(variations).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Najdorf VariationMost likely/),
      expect.stringMatching(/^Alapin Variation/),
    ]);
    expect(
      within(variations).getByText('75% of their Sicilian Defense games'),
    ).toBeDefined();
    // Covered, with nothing to flag: no heading and no list of the Player's
    // lines (#537); only the phone's tick is left.
    expect(within(variations).queryByText(en.repertoireHere)).toBeNull();
    expect(
      within(variations).getByRole('checkbox', { name: en.includeHere }),
    ).toBeDefined();
    const games = region('Games: Sicilian Defense, Najdorf Variation');
    expect(
      within(games)
        .getAllByText(/Open$/)
        .map((p) => p.textContent),
    ).toEqual([
      expect.stringContaining('New Open'),
      expect.stringContaining('Old Open'),
    ]);
  });

  it('follows the opening and the variation chosen, naming them in the address', async () => {
    await renderDrill();
    fireEvent.click(opening(1).getByRole('button'));
    expect(query().get('opening')).toBe('French Defense');
    const french = region('Variations of French Defense');
    expect(
      within(french).getByRole('button', { name: /Advance Variation/ }),
    ).toBeDefined();
    expect(
      within(french).getByRole('checkbox', { name: en.includeHere }),
    ).toHaveProperty('checked', true);
    expect(within(french).queryByText(fide.mostLikely)).toBeNull();
    fireEvent.click(within(french).getByRole('button', { name: /Advance/ }));
    expect(query().get('variation')).toBe('Advance Variation');
    expect(region('Games: French Defense, Advance Variation')).toBeDefined();
  });

  it('names the unnamed variation and the flag of a family with no line', async () => {
    await renderDrill();
    fireEvent.click(opening(2).getByRole('button'));
    const caro = region('Variations of Caro-Kann Defense');
    expect(within(caro).getByText(fide.noVariation)).toBeDefined();
    expect(within(caro).getByText(en.repertoireHere)).toBeDefined();
    expect(within(caro).getByText('no line after 1. e4 c6')).toBeDefined();
    expect(
      region(`Games: Caro-Kann Defense, ${fide.noVariation}`),
    ).toBeDefined();
  });

  it('ticks the opening from its own level too', async () => {
    await renderDrill();
    const here = within(region('Variations of Sicilian Defense')).getByRole(
      'checkbox',
      { name: en.includeHere },
    );
    fireEvent.click(here);
    expect(box('Sicilian Defense').checked).toBe(false);
  });

  it('falls back to the first rows for names the games no longer have', async () => {
    window.history.replaceState(
      null,
      '',
      '/players?from=prep&colour=black&opening=Nowhere&variation=None',
    );
    await renderDrill();
    expect(region('Variations of Sicilian Defense')).toBeDefined();
    expect(region('Games: Sicilian Defense, Najdorf Variation')).toBeDefined();
  });

  it('goes up a level with the back link: Back when it pushed the step, else in place', async () => {
    const back = vi
      .spyOn(window.history, 'back')
      .mockImplementation(() => undefined);
    await renderDrill();
    fireEvent.click(opening(1).getByRole('button'));
    fireEvent.click(
      within(region('Variations of French Defense')).getByRole('button', {
        name: fide.openings.black,
      }),
    );
    expect(back).toHaveBeenCalledOnce();
    window.history.replaceState(
      null,
      '',
      '/players?from=prep&colour=black&opening=French+Defense&variation=Advance+Variation',
    );
    window.dispatchEvent(new PopStateEvent('popstate'));
    await settle();
    fireEvent.click(
      within(region('Games: French Defense, Advance Variation')).getByRole(
        'button',
        { name: 'French Defense' },
      ),
    );
    expect(back).toHaveBeenCalledOnce();
    expect(window.location.search).toBe(
      '?from=prep&colour=black&opening=French+Defense',
    );
    fireEvent.click(
      within(region('Variations of French Defense')).getByRole('button', {
        name: fide.openings.black,
      }),
    );
    expect(window.location.search).toBe('?from=prep&colour=black');
  });

  it('moves the focus to the level a phone moves to', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    await renderDrill();
    fireEvent.click(opening(1).getByRole('button'));
    expect(document.activeElement?.textContent).toBe(
      'Variations of French Defense',
    );
  });

  it('names the colour and speed shown on the levels below the openings', async () => {
    await renderDrill();
    const shownFor = (speed: string) =>
      screen.queryByText(`${fide.colour.black} · ${speed}`);
    expect(shownFor(fide.speedAll)).toBeNull();
    fireEvent.click(opening(1).getByRole('button'));
    expect(shownFor(fide.speedAll)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Blitz' }));
    expect(shownFor('Blitz')).toBeNull();
    fireEvent.click(opening(0).getByRole('button'));
    expect(shownFor('Blitz')).not.toBeNull();
  });

  it('keeps the focus where it is on a wide screen', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    await renderDrill();
    const button = opening(1).getByRole('button');
    button.focus();
    fireEvent.click(button);
    expect(document.activeElement).toBe(button);
  });
});

describe('the speed filter (R-313, R-328)', () => {
  it('narrows every level and the prep request, back to the top rows', async () => {
    await renderDrill();
    fireEvent.click(opening(1).getByRole('button'));
    fireEvent.click(screen.getByRole('button', { name: 'Blitz' }));
    await settle();
    expect(
      screen
        .getByRole('button', { name: 'Blitz' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(query().get('opening')).toBeNull();
    expect(openingItems()).toHaveLength(1);
    expect(toggle(fide.colour.black).textContent).toContain('1 game');
    expect(server.rows).toHaveBeenLastCalledWith({
      side: 'white',
      games: [
        { eco: null, opening: 'French Defense: Advance Variation', count: 1 },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: fide.speedAll }));
    expect(openingItems()).toHaveLength(5);
  });

  it('offers only the speeds found, and no filter with no games', async () => {
    await renderDrill();
    const speeds = screen.getByRole('group', { name: 'Speed' });
    expect(
      within(speeds)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([fide.speedAll, 'Blitz', 'Classical']);
  });
});
