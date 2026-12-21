import { START_KEY } from '@mychess/chess';
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import type { RepertoireCardData } from '../../../server/repertoire-cards';
import RepertoiresLoading from './loading';
import RepertoiresPage from './page';

// requireOnboarded never returns for a signed-out or new account; the
// feature suite covers that.
const ROKAS = { id: 'rokas' };

const STANDING = {
  counts: { notStarted: 1, skipped: 0, due: 3, learned: 6 },
  mastered: false,
};

/** Rokas's own London, three moves due. */
const LONDON: RepertoireCardData = {
  id: 'r-1',
  side: 'white',
  name: 'Londono sistema',
  splitKey: START_KEY,
  opening: null,
  variations: 2,
  moves: 21,
  facts: {
    kind: 'own',
    updatedAt: new Date('2026-10-18T08:00:00Z'),
    forkCoachName: null,
    assignedTo: 0,
  },
  training: {
    standing: STANDING,
    masteredShare: null,
    due: 3,
    action: { kind: 'review', count: 3 },
  },
};

/** Jonas's Caro-Kann, assigned to Rokas, nothing to do today. */
const CARO: RepertoireCardData = {
  id: 'a-1',
  name: 'Karo-Kan gynyba',
  side: 'black',
  splitKey: START_KEY,
  opening: null,
  variations: 2,
  moves: 30,
  facts: {
    kind: 'assigned',
    coachName: 'Jonas',
    deadline: null,
    badges: { overdue: false, paused: false, updated: true },
    late: null,
  },
  training: { standing: STANDING, masteredShare: null, due: 0, action: null },
};

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
  cards: vi.fn<(account: unknown) => Promise<unknown[]>>(),
}));

vi.mock('../../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('../../../server/repertoire-cards', () => ({
  repertoireCards: server.cards,
}));

beforeEach(() => {
  server.account.mockReset().mockResolvedValue(ROKAS);
  server.cards.mockReset().mockResolvedValue([LONDON, CARO]);
});

vi.mock('../actions', () => ({ createRepertoireAction: vi.fn() }));

const l = MESSAGES.repertoires.list;

async function renderPage(params: Record<string, string> = {}): Promise<void> {
  render(
    <NextIntlClientProvider
      locale="en"
      messages={MESSAGES}
      timeZone="Europe/Vilnius"
    >
      {await RepertoiresPage({ searchParams: Promise.resolve(params) })}
    </NextIntlClientProvider>,
  );
}

describe('My repertoires', () => {
  it('shows the title, the session account’s cards by what needs it, New and the import link', async () => {
    await renderPage();
    // The session account's cards, never another account's.
    expect(server.cards).toHaveBeenCalledExactlyOnceWith(ROKAS);
    const london = screen.getByRole('link', { name: 'Londono sistema' });
    const [, standing] = (london.getAttribute('aria-describedby') ?? '').split(
      ' ',
    );
    expect(document.getElementById(standing ?? '')?.textContent).toBe(
      '6 learned · 3 due · 1 to learn',
    );
    expect(
      screen.getByRole('heading', { level: 1, name: l.title }),
    ).toBeDefined();
    expect(
      screen
        .getByRole('link', { name: 'Londono sistema' })
        .getAttribute('href'),
    ).toBe('/repertoires/r-1');
    expect(
      screen
        .getByRole('link', { name: 'Karo-Kan gynyba' })
        .getAttribute('href'),
    ).toBe('/repertoires/assigned/a-1');
    expect(screen.getByRole('region', { name: l.needsYou })).toBeDefined();
    expect(screen.getByRole('region', { name: l.upToDate })).toBeDefined();
    // With repertoires, the create form waits behind New.
    expect(
      screen.getByRole('button', { name: l.new }).getAttribute('aria-expanded'),
    ).toBe('false');
    expect(
      screen.queryByRole('region', { name: MESSAGES.repertoires.create.title }),
    ).toBeNull();
    expect(
      screen.getByRole('link', { name: l.import }).getAttribute('href'),
    ).toBe('/repertoires/import');
    expect(screen.queryByText(MESSAGES.repertoires.manage.deleted)).toBeNull();
  });

  it('opens on All (R-248)', async () => {
    await renderPage();
    expect(
      screen.getByRole('link', { name: l.all }).getAttribute('aria-current'),
    ).toBe('true');
  });

  it('shows the side the URL names (R-248)', async () => {
    await renderPage({ side: 'black' });
    expect(
      screen.getByRole('link', { name: l.black }).getAttribute('aria-current'),
    ).toBe('true');
    expect(screen.getByRole('link', { name: 'Karo-Kan gynyba' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Londono sistema' })).toBeNull();
  });

  it('opens the create form for an account with no repertoire at all, under the empty line', async () => {
    server.cards.mockResolvedValue([]);
    await renderPage();
    const empty = screen.getByText(l.empty);
    const form = screen.getByRole('region', {
      name: MESSAGES.repertoires.create.title,
    });
    expect(
      empty.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('opens the create form above the list, pushing it down', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: l.new }));
    const form = screen.getByRole('region', {
      name: MESSAGES.repertoires.create.title,
    });
    const card = screen.getByRole('link', { name: 'Londono sistema' });
    expect(
      form.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('says the repertoire was deleted after a delete', async () => {
    await renderPage({ deleted: '1' });
    expect(
      screen
        .getByText(MESSAGES.repertoires.manage.deleted)
        .getAttribute('role'),
    ).toBe('status');
  });

  it('shows the header and card skeletons while it loads', () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <RepertoiresLoading />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('main').getAttribute('aria-busy')).toBe('true');
    expect(
      screen.getByRole('heading', { level: 1, name: l.title }),
    ).toBeDefined();
  });
});
