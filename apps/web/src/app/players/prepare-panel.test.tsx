// The Prepare panel (R-326, R-327): the side chips and their default, the
// rows the server sends with their boxes, flags and shares, and the check's
// link with what it keeps before leaving.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { broadcastMonthSchema, fideIdSchema } from '@mychess/domain';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type { SearchSnapshot } from '../../server/fide-search';
import type { PrepRow, PrepRowsState } from '../../server/prep';
import { PreparePanel, type PreparePanelProps } from './prepare-panel';
import type { PrepChoice } from './saved-search';

const en = MESSAGES.fide.prep;

const server = vi.hoisted(() => ({
  rows: vi.fn<(input: unknown) => Promise<PrepRowsState>>(),
}));

vi.mock('./actions', () => ({ prepRowsAction: server.rows }));

type Game = SearchSnapshot['games'][number];

/** A found game where the searched player, the opponent, had `colour`. */
const game = (
  colour: Game['colour'],
  eco: string | null,
  opening: string | null,
): Game => ({
  url: 'https://lichess.org/broadcast/synthetic/round-1/abc/game1',
  source: { kind: 'month', month: broadcastMonthSchema.parse('2026-10') },
  official: true,
  date: '2026-10-14',
  event: 'Synthetic Open 2026',
  eco,
  opening,
  speed: 'rapid',
  colour,
  opponent: { name: 'Testas, Jonas', fideId: fideIdSchema.parse(90_000_002) },
  outcome: 'win',
});

const row = (over: Partial<PrepRow>): PrepRow => ({
  family: 'Sicilian Defense',
  share: 0.5,
  entries: [10],
  lines: [],
  flag: null,
  notMet: false,
  unmatched: false,
  checkable: true,
  ticked: true,
  ...over,
});

const SICILIAN = row({
  family: 'Sicilian Defense',
  share: 0.46,
  entries: [10, 11],
  lines: ['Alapin 2. c3', 'Open Sicilian'],
});
const FRENCH = row({
  family: 'French Defense',
  share: 0.28,
  entries: [20],
  lines: ['Advance 3. e5'],
});
const CARO = row({
  family: 'Caro-Kann Defense',
  share: 0.18,
  entries: [],
  flag: { kind: 'after', line: '1. e4 c6' },
  checkable: false,
  ticked: false,
});
const QUEENS = row({
  family: "Queen's Gambit Declined",
  share: 0.04,
  entries: [],
  notMet: true,
  checkable: false,
  ticked: false,
});
const OTHER = row({
  family: null,
  share: 0.04,
  entries: [],
  checkable: false,
  ticked: false,
});

const answer = (
  rows: readonly PrepRow[],
  source: 'games' | 'covered' = 'games',
  side: 'white' | 'black' = 'white',
): PrepRowsState => ({ kind: 'rows', side, source, rows });

/** Two of the opponent's games as Black (against White), one as White. */
const GAMES = [
  game('black', 'B20', 'Sicilian Defense'),
  game('black', 'B20', 'Sicilian Defense'),
  game('white', 'C42', 'Russian Game'),
];

const onCheck = vi.fn<(choice: PrepChoice) => void>();

async function renderPanel(
  props: Partial<PreparePanelProps> = {},
): Promise<void> {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <PreparePanel games={GAMES} initial={null} onCheck={onCheck} {...props} />
    </NextIntlClientProvider>,
  );
  await act(async () => {
    await Promise.resolve();
  });
}

const chip = (name: string) => screen.getByRole('button', { name });
const box = (name: string) =>
  screen.getByRole<HTMLInputElement>('checkbox', { name: new RegExp(name) });
const checkLink = (count: number) =>
  screen.getByRole('link', {
    name: `Check ${String(count)} ${count === 1 ? 'opening' : 'openings'}`,
  });

beforeEach(() => {
  onCheck.mockReset();
  server.rows
    .mockReset()
    .mockResolvedValue(answer([SICILIAN, FRENCH, CARO, QUEENS, OTHER]));
});

describe('the Prepare panel', () => {
  it('starts on the side the opponent has more games against, and asks for those games only', async () => {
    await renderPanel();
    expect(chip(en.side.white).getAttribute('aria-pressed')).toBe('true');
    expect(chip(en.side.black).getAttribute('aria-pressed')).toBe('false');
    expect(server.rows).toHaveBeenCalledExactlyOnceWith({
      side: 'white',
      games: [{ eco: 'B20', opening: 'Sicilian Defense', count: 2 }],
    });
    expect(screen.getByText(en.against.white)).toBeDefined();
  });

  it('starts on Black when the opponent has more games as White', async () => {
    await renderPanel({
      games: [
        game('white', 'C42', 'Russian Game'),
        game('white', 'C42', 'Russian Game'),
        game('black', 'B20', 'Sicilian Defense'),
      ],
    });
    expect(chip(en.side.black).getAttribute('aria-pressed')).toBe('true');
  });

  it('starts on White on a tie, and with no games', async () => {
    await renderPanel({
      games: [game('white', null, null), game('black', null, null)],
    });
    expect(chip(en.side.white).getAttribute('aria-pressed')).toBe('true');
  });

  it('asks again for the other side when the Player picks it', async () => {
    await renderPanel();
    fireEvent.click(chip(en.side.black));
    await act(async () => {
      await Promise.resolve();
    });
    expect(chip(en.side.black).getAttribute('aria-pressed')).toBe('true');
    expect(server.rows).toHaveBeenLastCalledWith({
      side: 'black',
      games: [{ eco: 'C42', opening: 'Russian Game', count: 1 }],
    });
  });

  it("shows each family's share, the Player's lines, a flag and Other last, prepared ones ticked", async () => {
    await renderPanel();
    const items = screen.getAllByRole('listitem');
    expect(
      items.map((li) => li.querySelector('.font-medium')?.textContent),
    ).toEqual([
      'Sicilian Defense',
      'French Defense',
      'Caro-Kann Defense',
      "Queen's Gambit Declined",
      en.other,
    ]);
    const [sicilian, french, caro, queens, other] = items.map((li) =>
      within(li),
    );
    expect(sicilian?.getByText('46% of their games as Black')).toBeDefined();
    expect(
      sicilian?.getByText('your lines: Alapin 2. c3, Open Sicilian'),
    ).toBeDefined();
    expect(french?.getByText('your line: Advance 3. e5')).toBeDefined();
    expect(caro?.getByText('no line after 1. e4 c6')).toBeDefined();
    expect(queens?.getByText(en.notMet)).toBeDefined();
    expect(box('Sicilian').checked).toBe(true);
    expect(box('French').checked).toBe(true);
    expect(box('Caro-Kann').checked).toBe(false);
    expect(box('Caro-Kann').disabled).toBe(true);
    expect(box("Queen's Gambit").disabled).toBe(true);
    expect(other?.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText(en.oneOff)).toBeDefined();
  });

  it('names a missing repertoire of the side', async () => {
    server.rows.mockResolvedValue(
      answer([
        row({
          flag: { kind: 'noRepertoire' },
          checkable: false,
          ticked: false,
        }),
      ]),
    );
    await renderPanel();
    expect(screen.getByText(en.noRepertoire.white)).toBeDefined();
    expect(screen.queryByText(en.notMet)).toBeNull();
  });

  it("names White's own first move, not a missing repertoire, for lines rooted elsewhere (#527)", async () => {
    server.rows.mockResolvedValue(
      answer([
        row({
          flag: { kind: 'after', line: '1. e4' },
          entries: [],
          checkable: false,
          ticked: false,
        }),
      ]),
    );
    await renderPanel();
    expect(screen.getByText('no line after 1. e4')).toBeDefined();
    expect(screen.queryByText(en.noRepertoire.white)).toBeNull();
    expect(box('Sicilian').disabled).toBe(true);
  });

  it('notes a family none of whose games is in the opening table, with a disabled box (#529)', async () => {
    server.rows.mockResolvedValue(
      answer([
        row({
          family: 'Nowhere Opening',
          entries: [],
          unmatched: true,
          checkable: false,
          ticked: false,
        }),
      ]),
    );
    await renderPanel();
    expect(screen.getByText(en.notInTable)).toBeDefined();
    expect(box('Nowhere').disabled).toBe(true);
    expect(box('Nowhere').checked).toBe(false);
    expect(screen.queryByText(en.notMet)).toBeNull();
  });

  it('links to the check over the ticked families, keeping the choice first', async () => {
    await renderPanel();
    expect(checkLink(2).getAttribute('href')).toBe(
      '/training?mode=prep&side=white&o=10,11,20',
    );
    fireEvent.click(box('French'));
    expect(checkLink(1).getAttribute('href')).toBe(
      '/training?mode=prep&side=white&o=10,11',
    );
    fireEvent.click(checkLink(1));
    expect(onCheck).toHaveBeenCalledExactlyOnceWith({
      side: 'white',
      ticks: { 'white French Defense': false },
    });
  });

  it('offers no check with nothing ticked', async () => {
    await renderPanel();
    fireEvent.click(box('Sicilian'));
    fireEvent.click(box('French'));
    const button = screen.getByRole('button', { name: 'Check 0 openings' });
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(screen.queryByRole('link', { name: /Check/ })).toBeNull();
  });

  it('offers no check over more entries than one address carries', async () => {
    const many = Array.from({ length: 51 }, (_, i) => i);
    server.rows.mockResolvedValue(answer([row({ entries: many })]));
    await renderPanel();
    expect(
      screen
        .getByRole('button', { name: 'Check 1 opening' })
        .hasAttribute('disabled'),
    ).toBe(true);
    expect(screen.getByText(en.tooMany)).toBeDefined();
  });

  it('brings back the side and the ticks it had (restored)', async () => {
    server.rows.mockResolvedValue(answer([SICILIAN, FRENCH], 'games', 'black'));
    await renderPanel({
      initial: { side: 'black', ticks: { 'black Sicilian Defense': false } },
    });
    expect(chip(en.side.black).getAttribute('aria-pressed')).toBe('true');
    expect(box('Sicilian').checked).toBe(false);
    expect(box('French').checked).toBe(true);
  });

  describe('with no games found (R-327)', () => {
    const covered = [
      row({
        family: 'Sicilian Defense',
        share: null,
        lines: ['Najdorf', 'Taimanov'],
        ticked: false,
      }),
      row({
        family: 'French Defense',
        share: null,
        entries: [30],
        lines: ['Winawer'],
        ticked: false,
      }),
    ];

    it("lists the Player's families unticked, asking with no games", async () => {
      server.rows.mockResolvedValue(answer(covered, 'covered'));
      await renderPanel({ games: [] });
      expect(server.rows).toHaveBeenCalledWith({ side: 'white', games: [] });
      expect(screen.getByText(en.noGames)).toBeDefined();
      expect(box('Sicilian').checked).toBe(false);
      expect(screen.getByText('your lines: Najdorf, Taimanov')).toBeDefined();
      expect(screen.queryByText(/of their games/)).toBeNull();
      fireEvent.click(box('French'));
      expect(checkLink(1).getAttribute('href')).toBe(
        '/training?mode=prep&side=white&o=30',
      );
    });

    it('says when none of the games found are against the side', async () => {
      server.rows.mockResolvedValue(answer(covered, 'covered'));
      await renderPanel({
        games: [game('white', 'C42', 'Russian Game')],
        initial: { side: 'white', ticks: {} },
      });
      expect(screen.getByText(en.noGamesAgainst.white)).toBeDefined();
    });

    it('says when the repertoires of the side name nothing to check', async () => {
      server.rows.mockResolvedValue(answer([], 'covered'));
      await renderPanel({ games: [] });
      expect(screen.getByText(en.noCovered.white)).toBeDefined();
      expect(screen.queryByRole('list')).toBeNull();
    });
  });

  it('says while the rows are asked for, and offers to ask again when that fails', async () => {
    server.rows.mockRejectedValueOnce(new Error('offline'));
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <PreparePanel games={GAMES} initial={null} onCheck={onCheck} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(en.loading)).toBeDefined();
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText(en.failed)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: en.retry }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(server.rows).toHaveBeenCalledTimes(2);
    expect(box('Sicilian').checked).toBe(true);
  });

  it('says a refused request in words', async () => {
    server.rows.mockResolvedValue({
      kind: 'refused',
      refusal: 'fide.prep.invalid',
    });
    await renderPanel();
    expect(screen.getByText(en.invalid)).toBeDefined();
  });
});
