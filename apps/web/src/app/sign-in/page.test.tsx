import type { InviteTeaser } from '@mychess/db';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import SignInPage from './page';

/** The error the mocked `redirect` throws, naming where it sends. */
class Redirected extends Error {
  readonly to: string;

  constructor(to: string) {
    super(`redirect to ${to}`);
    this.to = to;
  }
}

// What the mocked server knows: the signed-in account and the Google pair.
const server = vi.hoisted(() => {
  const state: {
    account: { id: string } | null;
    google: { GOOGLE_CLIENT_ID: string; GOOGLE_CLIENT_SECRET: string };
  } = {
    account: null,
    google: { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' },
  };
  return state;
});

vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));

vi.mock('../../server/session', () => ({
  getAccount: () => Promise.resolve(server.account),
}));

vi.mock('../../server/env', async (original) => ({
  ...(await original<typeof import('../../server/env')>()),
  readWebEnv: () => server.google,
}));

// What the invite in the return path may say (R-235).
const teaser = vi.hoisted(() => ({
  of: vi.fn<(next: string | null) => Promise<InviteTeaser | null>>(),
}));
vi.mock('../../server/invite-teaser', () => ({ teaserOf: teaser.of }));

vi.mock('../../lib/auth-client', () => ({
  authClient: { signIn: { magicLink: vi.fn(), social: vi.fn() } },
}));

type Search = Record<string, string | string[] | undefined>;

const page = (search: Search = {}): Promise<JSX.Element> =>
  SignInPage({ searchParams: Promise.resolve(search) });

async function renderPage(search: Search = {}): Promise<void> {
  const element = await page(search);
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      {element}
    </NextIntlClientProvider>,
  );
}

const lt = MESSAGES;

beforeEach(() => {
  teaser.of.mockReset().mockResolvedValue(null);
  server.account = null;
  server.google = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' };
});

describe('the sign-in page', () => {
  it('sends a signed-in account home', async () => {
    server.account = { id: 'a1' };
    await expect(page()).rejects.toMatchObject({ to: '/' });
  });

  it('sends a signed-in account to the invite it was on its way to (R-81)', async () => {
    server.account = { id: 'a1' };
    const next = `/invite/${'A'.repeat(42)}_`;
    await expect(page({ next })).rejects.toMatchObject({ to: next });
  });

  it.each([
    ['an absolute URL', 'https://evil.example/'],
    ['a protocol-relative URL', '//evil.example'],
    ['another page', '/settings'],
  ])('sends a signed-in account home for %s', async (_, next) => {
    server.account = { id: 'a1' };
    await expect(page({ next })).rejects.toMatchObject({ to: '/' });
  });

  it('shows the error code it was sent back with', async () => {
    await renderPage({ error: 'lichess_email_in_use' });
    expect(screen.getByRole('status').textContent).toBe(
      lt.signIn.error.lichessEmailInUse,
    );
  });

  it('reads the first error code when there are several', async () => {
    await renderPage({ error: ['account.emailInvalid', 'x'] });
    expect(screen.getByRole('status').textContent).toBe(
      lt.account.emailInvalid,
    );
  });

  it('says the account was deleted after a deletion', async () => {
    await renderPage({ deleted: '1' });
    expect(screen.getByRole('status').textContent).toBe(lt.signIn.deleted);
  });

  it('offers Google when it is set up', async () => {
    await renderPage();
    expect(
      screen.getByRole('button', { name: lt.signIn.google }),
    ).toBeDefined();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('shows the form in the entry frame, under the wordmark (#381 part 6)', async () => {
    await renderPage();
    expect(
      screen.getByRole('link', { name: 'MyChess' }).getAttribute('href'),
    ).toBe('/');
    expect(
      within(screen.getByRole('main')).getByRole('heading', {
        level: 1,
        name: lt.signIn.title,
      }),
    ).toBeDefined();
    // One wordmark: the form no longer has its own.
    expect(screen.getAllByRole('link', { name: 'MyChess' })).toHaveLength(1);
  });

  // Which tokens are looked up is teaserOf's (invite-teaser.test.ts).
  describe('from an invite link (R-235)', () => {
    const NEXT = `/invite/${'A'.repeat(42)}_`;

    it('asks for the teaser of its return path and names the coach and group', async () => {
      teaser.of.mockResolvedValue({
        coachDisplayName: 'Rimantas V.',
        groupName: 'Juniors 2026',
      });
      await renderPage({ next: NEXT });
      expect(
        screen.getByText(
          'Rimantas V. invited you to Juniors 2026. Sign in to accept.',
        ),
      ).toBeDefined();
      expect(teaser.of).toHaveBeenCalledExactlyOnceWith(NEXT);
    });

    it('names no one without a teaser, and asks with no return path', async () => {
      await renderPage({ next: NEXT });
      expect(screen.getByText(lt.signIn.forInvite)).toBeDefined();
      expect(screen.queryByText(/invited you/u)).toBeNull();
      teaser.of.mockClear();
      await renderPage();
      expect(teaser.of).toHaveBeenCalledExactlyOnceWith(null);
    });
  });

  it('offers no Google when its secret is missing', async () => {
    server.google = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: '' };
    await renderPage();
    expect(screen.queryByRole('button', { name: lt.signIn.google })).toBeNull();
  });
});
