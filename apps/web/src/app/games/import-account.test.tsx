import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type { LichessImportOutcome } from '../../server/lichess-games';
import { ImportAccount, type AccountSource } from './import-account';

const mocks = vi.hoisted(() => ({
  run: vi.fn<() => Promise<unknown>>(),
  chesscom: vi.fn<() => Promise<unknown>>(),
  refresh: vi.fn<() => void>(),
}));

vi.mock('./import-lichess-actions', () => ({
  importFromLichessAction: mocks.run,
}));
vi.mock('./import-chesscom-actions', () => ({
  importFromChesscomAction: mocks.chesscom,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

const g = MESSAGES.games;

const SUMMARY = {
  added: 4,
  duplicates: 2,
  notStored: [],
  slotsLeft: 90,
  fetched: 6,
  ignored: 0,
  atLimit: false,
  skippedMonths: 0,
};

const succeed = (over: Partial<typeof SUMMARY> = {}): LichessImportOutcome => ({
  ok: true,
  summary: { ...SUMMARY, ...over },
});

beforeEach(() => {
  mocks.run.mockReset().mockResolvedValue(succeed());
  mocks.chesscom.mockReset().mockResolvedValue(succeed());
  mocks.refresh.mockReset();
});

const NOW = '2026-12-10T12:00:00.000Z';

function show(
  linked: boolean,
  syncedAt: string | null = '2026-12-10T10:00:00.000Z',
  source: AccountSource = 'lichess',
): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES} timeZone="UTC">
      <ImportAccount
        source={source}
        linked={linked}
        synced={{ syncedAt, now: NOW }}
      />
    </NextIntlClientProvider>,
  );
}

const press = (): void => {
  fireEvent.click(screen.getByRole('button', { name: g.importLichess.button }));
};

/**
 * A press after an earlier one: the button shows its pending label and is
 * disabled until the first transition settles, which a loaded machine can
 * take longer than the summary appearing, so wait for it to be idle.
 */
async function pressAgain(): Promise<void> {
  const button = await screen.findByRole('button', {
    name: g.importLichess.button,
  });
  await waitFor(() => {
    expect(button.hasAttribute('disabled')).toBe(false);
  });
  fireEvent.click(button);
}

describe('ImportAccount from Lichess (#435)', () => {
  it('offers the import when Lichess is linked, and no link to Settings', () => {
    show(true);
    expect(
      screen.getByRole('button', { name: g.importLichess.button }),
    ).toBeDefined();
    expect(
      screen.queryByRole('link', { name: g.importLichess.connect }),
    ).toBeNull();
  });

  it('says when it last synced, as the time since (#484)', () => {
    show(true);
    expect(
      screen.getByText(
        g.importLichess.lastSynced.replace('{time}', '2 hours ago'),
      ),
    ).toBeDefined();
  });

  it('says it never synced before the first sync (#484)', () => {
    show(true, null);
    expect(screen.getByText(g.importLichess.neverSynced)).toBeDefined();
  });

  it('says the import covers the last 12 months (R-296)', () => {
    show(true);
    expect(screen.getByText(g.importLichess.hint)).toBeDefined();
    expect(g.importLichess.hint).toContain('12 months');
  });

  it('links to Settings instead when Lichess is not linked', () => {
    show(false);
    expect(screen.queryByRole('button')).toBeNull();
    expect(
      screen
        .getByRole('link', { name: g.importLichess.connect })
        .getAttribute('href'),
    ).toBe('/settings/sign-in');
  });

  it('is disabled and says it is importing while the action runs', async () => {
    let finish: (outcome: LichessImportOutcome) => void = () => undefined;
    mocks.run.mockReturnValue(
      new Promise<LichessImportOutcome>((resolve) => {
        finish = resolve;
      }),
    );
    show(true);
    press();
    const busy = await screen.findByRole('button', {
      name: g.importLichess.pending,
    });
    expect(busy.hasAttribute('disabled')).toBe(true);
    finish(succeed());
    await screen.findByRole('button', { name: g.importLichess.button });
  });

  it('shows what the import came to and refreshes the list', async () => {
    show(true);
    press();
    expect(await screen.findByText('4 games added')).toBeDefined();
    expect(screen.getByText('2 games were already stored')).toBeDefined();
    expect(screen.getByText('You can store 90 more games.')).toBeDefined();
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect(mocks.run).toHaveBeenCalledOnce();
  });

  it('says so when the press added nothing', async () => {
    mocks.run.mockResolvedValue(succeed({ added: 0, duplicates: 6 }));
    show(true);
    press();
    expect(await screen.findByText('0 games added')).toBeDefined();
    expect(screen.getByText('6 games were already stored')).toBeDefined();
    expect(screen.queryByText(/were left out/)).toBeNull();
    expect(screen.queryByText(/Older ones were not fetched/)).toBeNull();
  });

  it('notes the games it fetched when the limit was hit', async () => {
    mocks.run.mockResolvedValue(succeed({ atLimit: true, fetched: 500 }));
    show(true);
    press();
    expect(
      await screen.findByText(
        'Imported the newest 500 games. Older ones were not fetched.',
      ),
    ).toBeDefined();
  });

  it('notes the one game it left out', async () => {
    mocks.run.mockResolvedValue(succeed({ ignored: 1 }));
    show(true);
    press();
    expect(
      await screen.findByText(
        '1 game of another kind (bullet, correspondence, casual or variant) was left out.',
      ),
    ).toBeDefined();
  });

  it('notes the plural of games left out', async () => {
    mocks.run.mockResolvedValue(succeed({ ignored: 7 }));
    show(true);
    press();
    expect(
      await screen.findByText(
        '7 games of another kind (bullet, correspondence, casual or variant) were left out.',
      ),
    ).toBeDefined();
  });

  it.each([
    ['games.tooManyImports', g.tooManyImports],
    ['lichess.notLinked', MESSAGES.lichess.notLinked],
    ['lichess.unavailable', MESSAGES.lichess.unavailable],
    ['lichess.userNotFound', MESSAGES.lichess.userNotFound],
  ] as const)('shows the message of the refusal %s', async (reason, text) => {
    mocks.run.mockResolvedValue({ ok: false, refusal: { reason } });
    show(true);
    press();
    await waitFor(() => {
      expect(screen.getByText(text)).toBeDefined();
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(screen.queryByText('4 games added')).toBeNull();
  });

  it('drops an earlier summary when the next press is refused', async () => {
    show(true);
    press();
    await screen.findByText('4 games added');
    mocks.run.mockResolvedValue({
      ok: false,
      refusal: { reason: 'games.tooManyImports' },
    });
    await pressAgain();
    await screen.findByText(g.tooManyImports);
    expect(screen.queryByText('4 games added')).toBeNull();
  });
});

describe('ImportAccount from Chess.com (#436)', () => {
  const c = g.importChesscom;
  const pressChesscom = (): void => {
    fireEvent.click(screen.getByRole('button', { name: c.button }));
  };

  it('links to the Chess.com screen in Settings when not linked', () => {
    show(false, null, 'chesscom');
    expect(screen.queryByRole('button')).toBeNull();
    expect(
      screen.getByRole('link', { name: c.connect }).getAttribute('href'),
    ).toBe('/settings/chesscom');
  });

  it('offers its own sync with its last sync time', () => {
    show(true, '2026-12-10T10:00:00.000Z', 'chesscom');
    expect(screen.getByRole('button', { name: c.button })).toBeDefined();
    expect(
      screen.getByText(c.lastSynced.replace('{time}', '2 hours ago')),
    ).toBeDefined();
    expect(screen.getByText(c.hint)).toBeDefined();
  });

  it('runs the Chess.com import, not the Lichess one, and notes its own kinds', async () => {
    mocks.chesscom.mockResolvedValue(succeed({ ignored: 3 }));
    show(true, null, 'chesscom');
    pressChesscom();
    expect(
      await screen.findByText(
        '3 games of another kind (bullet, Daily, unrated or variant) were left out.',
      ),
    ).toBeDefined();
    expect(mocks.chesscom).toHaveBeenCalledOnce();
    expect(mocks.run).not.toHaveBeenCalled();
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it.each([
    [
      1,
      '1 month held too many games to read from Chess.com, so its games were not imported.',
    ],
    [
      2,
      '2 months held too many games to read from Chess.com, so their games were not imported.',
    ],
  ])('notes %i month passed over as too large (#502)', async (count, text) => {
    mocks.chesscom.mockResolvedValue(succeed({ skippedMonths: count }));
    show(true, null, 'chesscom');
    pressChesscom();
    expect(await screen.findByText(text)).toBeDefined();
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it.each([
    ['chesscom.notLinked', MESSAGES.chesscom.notLinked],
    ['chesscom.unavailable', MESSAGES.chesscom.unavailable],
    ['chesscom.userNotFound', MESSAGES.chesscom.userNotFound],
  ] as const)('shows the message of the refusal %s', async (reason, text) => {
    mocks.chesscom.mockResolvedValue({ ok: false, refusal: { reason } });
    show(true, null, 'chesscom');
    pressChesscom();
    expect(await screen.findByText(text)).toBeDefined();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
