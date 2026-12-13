import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { BACK_BUTTON } from '../buttons';
import { PageHeader } from './page-header';
import { ShellProvider } from './shell-context';

const nav = vi.hoisted(() => ({ path: '/repertoires/import' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => nav.path,
}));

beforeEach(() => {
  nav.path = '/repertoires/import';
});

describe('PageHeader', () => {
  it('links back to the named parent and titles the page', () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <PageHeader
          back={{ href: '/repertoires', parent: 'Repertoires' }}
          title="Import PGN"
        />
      </NextIntlClientProvider>,
    );
    const back = screen.getByRole('link', { name: 'Back to Repertoires' });
    expect(back.getAttribute('href')).toBe('/repertoires');
    // The same back button as the training screen's (#381).
    expect(back.className).toBe(BACK_BUTTON);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Import PGN',
    );
  });

  it('gives the title an id a button can be described by', () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <PageHeader title="Rokas" titleId="player-name" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('heading', { level: 1 }).id).toBe('player-name');
  });

  it('carries the page’s actions after the title, wrapping under it rather than squeezing it (R-311)', () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <PageHeader
          title="Coach"
          actions={<button type="button">Invite a player</button>}
        />
      </NextIntlClientProvider>,
    );
    const title = screen.getByRole('heading', { level: 1, name: 'Coach' });
    const action = screen.getByRole('button', { name: 'Invite a player' });
    expect(
      title.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The title and the actions are two items of one wrapping row: on a
    // phone where both do not fit, the actions take the next line and the
    // title keeps its own (finding 13).
    const titleGroup = title.parentElement;
    const actionGroup = action.parentElement;
    expect(titleGroup).not.toBe(actionGroup);
    expect(titleGroup?.contains(action)).toBe(false);
    const row = titleGroup?.parentElement;
    expect(actionGroup?.parentElement).toBe(row);
    expect(row?.className.split(' ')).toContain('flex-wrap');
    expect(titleGroup?.className.split(' ')).toContain('flex-auto');
  });

  it('has no action group without actions', () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <PageHeader title="Coach" />
      </NextIntlClientProvider>,
    );
    const title = screen.getByRole('heading', { level: 1, name: 'Coach' });
    expect(title.parentElement?.parentElement?.children).toHaveLength(1);
  });

  it('sets page titles in the display face (R-311)', () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <PageHeader title="Coach" />
      </NextIntlClientProvider>,
    );
    expect(
      screen.getByRole('heading', { level: 1 }).className.split(' '),
    ).toContain('font-display');
  });

  it('titles a tab page without a way back', () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <PageHeader title="Repertoires" />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole('link')).toBeNull();
  });

  describe('inside the shell', () => {
    const inShell = (back?: { href: string; parent: string }) =>
      render(
        <NextIntlClientProvider locale="en" messages={MESSAGES}>
          <ShellProvider
            value={{
              accountId: 'a1',
              displayName: 'Rokas',
              email: 'rokas@example.test',
              theme: 'system',
            }}
          >
            <PageHeader {...(back ? { back } : {})} title="Import PGN" />
          </ShellProvider>
        </NextIntlClientProvider>,
      );

    it('carries the account menu on an inner page', () => {
      inShell({ href: '/repertoires', parent: 'Repertoires' });
      expect(screen.getByRole('button', { name: 'Account menu' })).toBeTruthy();
    });

    it('carries the account menu on a page with no way back that is not a tab, as the 404 (#400)', () => {
      nav.path = '/no-such-page';
      inShell();
      expect(screen.getByRole('button', { name: 'Account menu' })).toBeTruthy();
    });

    it('has no account menu on a tab page: the top bar carries it', () => {
      nav.path = '/repertoires';
      inShell();
      expect(screen.queryByRole('button', { name: 'Account menu' })).toBeNull();
    });
  });
});
