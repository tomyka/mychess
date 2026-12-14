import type { PlayerAssignment } from '@mychess/db';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { PRIMARY_BUTTON } from '../buttons';
import SettingsLayout from './layout';
import SettingsPage from './page';

// What the mocked server knows: the Google pair and the account's links.
const server = vi.hoisted(() => {
  const state: {
    google: { GOOGLE_CLIENT_ID: string; GOOGLE_CLIENT_SECRET: string };
    links: { id: string; provider: 'google' | 'lichess' }[];
    lichessUnlinked: boolean;
    fresh: boolean;
    coachSince: Date | null;
    coaches: {
      id: string;
      displayName: string;
      linkedAt: Date;
      groups: { id: string; name: string }[];
    }[];
    coachesOf: string[];
    assignments: PlayerAssignment[];
    assignmentsOf: string[];
    trainingOf: string[];
    path: string;
    search: string;
  } = {
    google: { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' },
    links: [],
    lichessUnlinked: false,
    fresh: true,
    coachSince: null,
    coaches: [],
    coachesOf: [],
    assignments: [],
    assignmentsOf: [],
    trainingOf: [],
    path: '/settings',
    search: '',
  };
  return state;
});

// requireOnboarded never returns for a signed-out or new account;
// session-helpers.test.ts covers that.
vi.mock('../../server/session', () => ({
  hasFreshSession: () => Promise.resolve(server.fresh),
  requireOnboarded: () =>
    Promise.resolve({
      id: 'a1',
      email: 'ruta@example.lt',
      displayName: 'Rūta Jonaitė',
      entitlement: 'free',
      admin: false,
      disabledAt: null,
      onboardedAt: new Date(),
      coachSince: server.coachSince,
      createdAt: new Date(),
    }),
}));

vi.mock('../../server/provider-links', () => ({
  linkedProviders: () => Promise.resolve(server.links),
}));

vi.mock('../../server/lichess-unlinked', () => ({
  showLichessUnlinked: (accountId: string) =>
    Promise.resolve(accountId === 'a1' && server.lichessUnlinked),
}));

vi.mock('../../server/env', async (original) => ({
  ...(await original<typeof import('../../server/env')>()),
  readWebEnv: () => server.google,
}));

vi.mock('../../lib/auth-client', () => ({
  authClient: { linkSocial: vi.fn(), unlinkAccount: vi.fn() },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => server.path,
  useSearchParams: () => new URLSearchParams(server.search),
}));

// The delete form as it is, keeping the account each render hands it:
// a client component, so whatever it is given reaches the browser.
const handed = vi.hoisted(() => {
  const state: { accounts: unknown[] } = { accounts: [] };
  return state;
});
vi.mock('../delete-account-form', async (original) => {
  const actual = await original<typeof import('../delete-account-form')>();
  return {
    ...actual,
    DeleteAccountForm: (
      props: Parameters<typeof actual.DeleteAccountForm>[0],
    ) => {
      handed.accounts.push(props.account);
      return actual.DeleteAccountForm(props);
    },
  };
});

vi.mock('../../server/db', () => ({ getDb: () => ({}) }));

// The app shell (tabs, account menu) is the shell's own tests'.
vi.mock('../shell/shell-layout', () => ({
  default: ({ children }: { children: JSX.Element }) => children,
}));

// The player's coaches, as the repository lists them for the account asked.
vi.mock('@mychess/db', async (original) => ({
  ...(await original<typeof import('@mychess/db')>()),
  // No Chess.com link: the row says so.
  readChesscomLink: () => Promise.resolve(null),
  playerCoaches: (_db: unknown, playerId: string) => {
    server.coachesOf.push(playerId);
    return Promise.resolve(server.coaches);
  },
  // The player's live assignments, as the repository lists them (R-237).
  playerAssignments: (_db: unknown, playerId: string) => {
    server.assignmentsOf.push(playerId);
    return Promise.resolve(server.assignments);
  },
  // The account's training limits and each repertoire it trains with its
  // own number (R-238), as the repository reads them in one go.
  trainingSettings: (_db: unknown, playerId: string) => {
    server.trainingOf.push(playerId);
    return Promise.resolve({
      settings: {
        reviewBudget: 30,
        breakEvery: 10,
        learningHold: 40,
        variationsPerDay: 3,
        learnArrows: false,
      },
      repertoires: [
        {
          id: 'r-1',
          name: 'Sicilian',
          side: 'black',
          paused: false,
          variationsPerDay: 2,
        },
      ],
    });
  },
}));

vi.mock('./coaching-actions', () => ({
  startCoachingAction: vi.fn(),
  stopCoachingAction: vi.fn(),
  unlinkCoachAction: vi.fn(),
  leaveGroupAction: vi.fn(),
}));

vi.mock('./actions', () => ({
  updateProfileAction: vi.fn(),
  deleteAccountAction: vi.fn(),
  dismissLichessUnlinkedAction: vi.fn(),
  updateTrainingSettingsAction: vi.fn(),
  updateRepertoireLimitsAction: vi.fn(),
}));

type Search = Record<string, string | string[] | undefined>;

function show(element: JSX.Element): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      {element}
    </NextIntlClientProvider>,
  );
}

const s = MESSAGES.settings;

beforeEach(() => {
  // jsdom has no matchMedia; the Install row asks it if the app is installed.
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false })),
  );
  server.google = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' };
  server.links = [];
  server.lichessUnlinked = false;
  server.fresh = true;
  server.coachSince = null;
  server.coaches = [];
  server.coachesOf = [];
  server.assignments = [];
  server.assignmentsOf = [];
  server.trainingOf = [];
  server.path = '/settings';
  server.search = '';
});

const home = async (search: Search = {}): Promise<void> => {
  show(await SettingsPage({ searchParams: Promise.resolve(search) }));
};

/** The list's row link named `label` (its value is part of its name). */
const row = (label: string): HTMLElement =>
  within(
    screen.getAllByRole('navigation', { name: s.title })[0] ?? document.body,
  )
    .getAllByRole('link')
    .find((link) => link.textContent.startsWith(label)) ?? document.body;

describe('the Settings list (#485)', () => {
  it('names each screen with its current value, in order', async () => {
    server.links = [{ id: 'pa-1', provider: 'lichess' }];
    server.coaches = [
      { id: 'c-1', displayName: 'Jonas', linkedAt: new Date(), groups: [] },
    ];
    await home();
    expect(
      screen.getByRole('heading', { level: 1, name: s.title }),
    ).toBeDefined();
    const nav = screen.getByRole('navigation', { name: s.title });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['TrainingCustom, 30 reviews a day', '/settings/training'],
      ['ProfileRūta Jonaitė', '/settings/profile'],
      ['Sign-in methodsEmail, Lichess', '/settings/sign-in'],
      ['Chess.comNot connected', '/settings/chesscom'],
      ['My coaches1 coach', '/settings/coaches'],
      ['Export my data', '/settings/export'],
      ['Delete account', '/settings/delete'],
    ]);
  });

  it('says None for no coach, and Email alone with nothing linked', async () => {
    await home();
    expect(row(s.list.coaches).textContent).toBe('My coachesNone');
    expect(row(s.list.signIn).textContent).toBe('Sign-in methodsEmail');
  });

  it('keeps the tab it was opened from on every row', async () => {
    server.search = 'from=games';
    await home({ from: 'games' });
    expect(row(s.list.profile).getAttribute('href')).toBe(
      '/settings/profile?from=games',
    );
  });

  it('has Coach mode as a switch, off with its intro, on with the off note', async () => {
    await home();
    const off = screen.getByRole('switch', { name: s.list.coachMode });
    expect(off.getAttribute('aria-checked')).toBe('false');
    expect(off.getAttribute('aria-describedby')).not.toBeNull();
    expect(screen.getByText(s.coachMode.intro)).toBeDefined();
  });

  it('shows Coach mode on for a coach (R-11)', async () => {
    server.coachSince = new Date('2026-10-17T08:00:00Z');
    await home();
    expect(
      screen
        .getByRole('switch', { name: s.list.coachMode })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getByText(s.coachMode.offNote)).toBeDefined();
  });

  it.each([
    ['repertoires', 'Back to Repertoires', '/repertoires'],
    ['games', 'Back to Games', '/games'],
    [undefined, 'Back to Today', '/'],
    ['https://evil.example', 'Back to Today', '/'],
    ['toString', 'Back to Today', '/'],
  ])(
    'goes back to the tab it was opened from (from=%s)',
    async (from, name, href) => {
      await home(from === undefined ? {} : { from });
      expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(
        href,
      );
    },
  );

  it('goes back to Coach for a coach opened from Coach', async () => {
    server.coachSince = new Date('2026-10-17T08:00:00Z');
    await home({ from: 'coach' });
    expect(
      screen.getByRole('link', { name: 'Back to Coach' }).getAttribute('href'),
    ).toBe('/coach');
  });

  it('goes back to Today for a player with ?from=coach: a player has no Coach tab (#400)', async () => {
    await home({ from: 'coach' });
    expect(
      screen.getByRole('link', { name: 'Back to Today' }).getAttribute('href'),
    ).toBe('/');
  });

  it("shows the session account's Training beside the list", async () => {
    await home();
    const t = MESSAGES.training.settings;
    expect(server.trainingOf).toContain('a1');
    const training = screen.getByRole('region', { name: s.list.training });
    expect(
      within(training).getByLabelText<HTMLInputElement>(t.reviewBudgetLabel)
        .value,
    ).toBe('30');
    expect(
      within(training)
        .getByRole('link', { name: /Per repertoire/u })
        .getAttribute('href'),
    ).toBe('/settings/training/repertoires');
  });

  it('has no primary button: every Save is secondary', async () => {
    await home();
    for (const button of screen.getAllByRole('button'))
      expect(button.className).not.toContain(PRIMARY_BUTTON);
  });
});

describe('the Settings layout (#485)', () => {
  const layout = async (): Promise<void> => {
    show(await SettingsLayout({ children: <p>the screen</p> }));
  };

  it('puts the list beside the open screen', async () => {
    server.path = '/settings/profile';
    await layout();
    expect(screen.getByText('the screen')).toBeDefined();
    expect(screen.getByRole('navigation', { name: s.title })).toBeDefined();
    expect(row(s.list.profile).getAttribute('aria-current')).toBe('page');
    expect(row(s.list.training).getAttribute('aria-current')).toBeNull();
  });

  it('marks Training beside the list on /settings, without naming it current', async () => {
    await layout();
    const training = row(s.list.training);
    expect(training.getAttribute('aria-current')).toBeNull();
    expect(training.dataset['state']).toBe('beside');
    expect(row(s.list.profile).dataset['state']).toBeUndefined();
  });

  it('says why Lichess is gone when proving the email ended its link (R-90)', async () => {
    server.lichessUnlinked = true;
    await layout();
    expect(screen.getByRole('note').textContent).toContain(
      s.providers.lichessUnlinked,
    );
  });

  it('says nothing about Lichess otherwise', async () => {
    await layout();
    expect(screen.queryByRole('note')).toBeNull();
  });
});
