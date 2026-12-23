import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import PlayersPage from './page';

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
}));

// requireOnboarded never returns for a signed-out or new account; the
// feature suite covers that for the actions.
vi.mock('../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('./actions', () => ({
  startFideSearchAction: vi.fn(),
  pollFideSearchAction: vi.fn(),
  // The panel's rows never come here: its own tests have them.
  prepRowsAction: vi.fn(() => new Promise(() => undefined)),
}));

/** `message` with its `{name}` placeholders filled. */
const format = (message: string, values: Record<string, string>): string =>
  message.replaceAll(/\{(\w+)\}/g, (_, name: string) => values[name] ?? '');

/** The page as Next renders it for `query`. */
const page = (query: Record<string, string> = {}) =>
  PlayersPage({ searchParams: Promise.resolve(query) });

const en = MESSAGES.fide;

beforeEach(() => {
  server.account.mockReset().mockResolvedValue({ id: 'rokas' });
});

describe('the Players page, the FIDE ID search', () => {
  it('signs in first, then shows the title, what it does, and the field, and no broadcast link form (R-201)', async () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        {await page()}
      </NextIntlClientProvider>,
    );
    expect(server.account).toHaveBeenCalledOnce();
    // Its own title, Players, now that it is a tab of its own (R-309);
    // no Games switch any more.
    expect(
      screen.getByRole('heading', { level: 1, name: en.title }),
    ).toBeDefined();
    expect(en.title).toBe('Players');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByText(en.intro)).toBeDefined();
    expect(screen.getByLabelText(en.idLabel)).toBeDefined();
    // Pasting a Lichess broadcast link was removed (R-201, #360).
    expect(
      screen.queryByRole('heading', { name: 'Add a Lichess broadcast' }),
    ).toBeNull();
    expect(
      screen.queryByRole('textbox', { name: /broadcast link/i }),
    ).toBeNull();
    expect(
      screen.getAllByRole('status').map((status) => status.textContent),
    ).toEqual(['']);
  });

  it('does not render for an account the session refuses', async () => {
    server.account.mockRejectedValue(new Error('redirect to sign-in'));
    await expect(page()).rejects.toThrow('redirect');
  });

  it('restores the search kept in the tab only when opened from a prep check (R-326)', async () => {
    window.sessionStorage.setItem(
      'mychess.players.prep',
      JSON.stringify({
        search: {
          token: 't',
          fideId: 13_400_002,
          player: null,
          snapshot: {
            progress: { total: 12, ready: 12, waiting: 0, unavailable: 0 },
            games: [],
            truncated: false,
          },
        },
        prep: { side: 'black', ticks: {} },
      }),
    );
    const restored = format(en.resultsTitle, { id: '13400002' });
    for (const [query, shown] of [
      [{ from: 'prep' }, true],
      [{}, false],
      [{ from: 'today' }, false],
    ] as const) {
      const { unmount } = render(
        <NextIntlClientProvider locale="en" messages={MESSAGES}>
          {await page(query)}
        </NextIntlClientProvider>,
      );
      expect(
        screen.queryByRole('heading', { level: 2, name: restored }) !== null,
      ).toBe(shown);
      unmount();
    }
    window.sessionStorage.clear();
  });
});
