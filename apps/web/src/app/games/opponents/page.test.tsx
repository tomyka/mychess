import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import FidePage from './page';

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
}));

// requireOnboarded never returns for a signed-out or new account; the
// feature suite covers that for the actions.
vi.mock('../../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('@mychess/db', () => ({ FOUND_GAMES_LIMIT: 1000 }));
vi.mock('./actions', () => ({
  startFideSearchAction: vi.fn(),
  pollFideSearchAction: vi.fn(),
}));

const en = MESSAGES.fide;

beforeEach(() => {
  server.account.mockReset().mockResolvedValue({ id: 'rokas' });
});

describe('the FIDE ID search page', () => {
  it('signs in first, then shows the title, what it does, and the field, and no broadcast link form (R-201)', async () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        {await FidePage()}
      </NextIntlClientProvider>,
    );
    expect(server.account).toHaveBeenCalledOnce();
    // The Games title, with Opponents as the current tab (#434, #484).
    expect(
      screen.getByRole('heading', { level: 1, name: MESSAGES.games.title }),
    ).toBeDefined();
    expect(
      screen
        .getByRole('link', { name: MESSAGES.games.opponents.title })
        .getAttribute('aria-current'),
    ).toBe('true');
    expect(
      screen
        .getByRole('link', { name: MESSAGES.games.opponents.title })
        .getAttribute('aria-current'),
    ).toBe('true');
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
    await expect(FidePage()).rejects.toThrow('redirect');
  });
});
