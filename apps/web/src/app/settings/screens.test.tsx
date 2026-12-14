import type { PlayerAssignment } from '@mychess/db';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { MESSAGES } from '../../i18n/catalogue';
import ChesscomPage from './chesscom/page';
import MyCoachesPage from './coaches/page';
import DeleteAccountPage from './delete/page';
import ExportPage from './export/page';
import InstallPage from './install/page';
import ProfilePage from './profile/page';
import SignInMethodsPage from './sign-in/page';
import RepertoireLimitsPage from './training/repertoires/page';
import TrainingSettingsPage from './training/page';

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

vi.mock('../../server/chesscom-link', () => ({
  chesscomLinkView: () => Promise.resolve({ linked: null, pending: null }),
}));

vi.mock('./chesscom-actions', () => ({
  requestChesscomCodeAction: vi.fn(),
  checkChesscomCodeAction: vi.fn(),
  unlinkChesscomAction: vi.fn(),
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

// The player's coaches, as the repository lists them for the account asked.
vi.mock('@mychess/db', async (original) => ({
  ...(await original<typeof import('@mychess/db')>()),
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

type Page = (props: {
  readonly searchParams: Promise<Search>;
}) => Promise<JSX.Element>;

const open = async (page: Page, search: Search = {}): Promise<void> => {
  show(await page({ searchParams: Promise.resolve(search) }));
};

const back = (): HTMLElement =>
  screen
    .getAllByRole('link')
    .find((link) => link.getAttribute('aria-label')?.startsWith('Back to')) ??
  document.body;

const provider = (template: string, name: string) =>
  template.replace('{provider}', name);

describe('each Settings screen (#485)', () => {
  it.each([
    [TrainingSettingsPage, s.list.training],
    [ProfilePage, s.list.profile],
    [SignInMethodsPage, s.list.signIn],
    [ChesscomPage, s.list.chesscom],
    [MyCoachesPage, s.list.coaches],
    [InstallPage, s.list.install],
    [ExportPage, s.list.export],
    [DeleteAccountPage, s.list.delete],
  ])(
    'is titled by its row and goes back to the list, keeping the tab (%#)',
    async (page, title) => {
      await open(page, { from: 'games' });
      expect(
        screen.getByRole('heading', { level: 1, name: title }),
      ).toBeDefined();
      expect(back().getAttribute('aria-label')).toBe('Back to Settings');
      expect(back().getAttribute('href')).toBe('/settings?from=games');
    },
  );

  it('goes back to the plain list without a tab, or with a bad one', async () => {
    await open(ProfilePage, { from: 'https://evil.example' });
    expect(back().getAttribute('href')).toBe('/settings');
  });
});

describe('the Training screen', () => {
  it("shows the session account's settings, numbers in the fold (R-62, R-205, R-269)", async () => {
    await open(TrainingSettingsPage);
    const t = MESSAGES.training.settings;
    expect(server.trainingOf).toEqual(['a1']);
    expect(
      screen.getByLabelText<HTMLInputElement>(t.reviewBudgetLabel).value,
    ).toBe('30');
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', {
        name: t.learnArrowsLabel,
      }).checked,
    ).toBe(false);
    expect(
      screen.getByText(s.training.fineTune).closest('details'),
    ).not.toBeNull();
  });

  it('leads to Per repertoire, keeping the tab, with how many have their own number', async () => {
    await open(TrainingSettingsPage, { from: 'today' });
    const link = screen.getByRole('link', { name: /Per repertoire/u });
    expect(link.getAttribute('href')).toBe(
      '/settings/training/repertoires?from=today',
    );
    expect(link.textContent).toContain('1 repertoire with its own number');
  });
});

describe('the Per repertoire screen (R-238)', () => {
  it("lists the session account's repertoires with their own numbers, the default as placeholder", async () => {
    await open(RepertoireLimitsPage);
    expect(server.trainingOf).toEqual(['a1']);
    const field = screen.getByRole<HTMLInputElement>('spinbutton', {
      name: /Sicilian/u,
    });
    expect(field.value).toBe('2');
    expect(field.placeholder).toBe('3');
  });

  it('goes back to Training, keeping the tab', async () => {
    await open(RepertoireLimitsPage, { from: 'coach' });
    expect(back().getAttribute('aria-label')).toBe('Back to Training');
    expect(back().getAttribute('href')).toBe('/settings/training?from=coach');
  });
});

describe('the Profile screen', () => {
  it('holds the display name', async () => {
    await open(ProfilePage);
    expect(
      screen.getByLabelText<HTMLInputElement>(s.profile.displayName).value,
    ).toBe('Rūta Jonaitė');
  });
});

describe('the Sign-in methods screen', () => {
  it('shows the account’s links and the error code a link came back with', async () => {
    server.links = [{ id: 'pa-1', provider: 'lichess' }];
    await open(SignInMethodsPage, {
      error: ['account_already_linked_to_different_user'],
    });
    expect(
      screen.getByRole('button', {
        name: provider(s.providers.unlink, 'Lichess'),
      }),
    ).toBeDefined();
    expect(
      screen
        .getAllByRole('status')
        .some((line) => line.textContent === s.providers.error.linkedElsewhere),
    ).toBe(true);
  });

  it('offers no Google when its secret is missing', async () => {
    server.google = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: '' };
    await open(SignInMethodsPage);
    expect(
      screen.queryByRole('button', {
        name: provider(s.providers.link, 'Google'),
      }),
    ).toBeNull();
    expect(
      screen.getByRole('button', {
        name: provider(s.providers.link, 'Lichess'),
      }),
    ).toBeDefined();
  });
});

describe('the My coaches screen', () => {
  it("lists the session account's own coaches with what each assigns and the groups (R-237)", async () => {
    server.coaches = [
      {
        id: 'c-1',
        displayName: 'Jonas',
        linkedAt: new Date(),
        groups: [{ id: 'g-1', name: 'Šeštadienio grupė' }],
      },
    ];
    server.assignments = [
      {
        repertoireId: 'r-1',
        name: 'Caro-Kann basics',
        side: 'black',
        variations: 1,
        moves: 12,
        coachId: 'c-1',
        coachName: 'Jonas',
        deadline: null,
        paused: false,
        done: false,
        badges: { overdue: false, paused: false, updated: false },
      },
    ];
    await open(MyCoachesPage);
    expect(server.coachesOf).toEqual(['a1']);
    expect(server.assignmentsOf).toEqual(['a1']);
    expect(
      screen.getByRole('heading', { level: 3, name: 'Jonas' }),
    ).toBeDefined();
    expect(screen.getByText('Caro-Kann basics')).toBeDefined();
    expect(screen.getByText('Šeštadienio grupė')).toBeDefined();
  });

  it('says how a coach links with none', async () => {
    await open(MyCoachesPage);
    expect(screen.getByText(s.myCoaches.empty)).toBeDefined();
  });
});

describe('the Install the app screen', () => {
  it('says so where the browser has no install to offer', async () => {
    await open(InstallPage);
    expect(screen.getByText(s.install.none)).toBeDefined();
  });
});

describe('the Export my data screen', () => {
  it('offers the download for a fresh session (R-40)', async () => {
    await open(ExportPage);
    expect(
      screen
        .getByRole('link', { name: s.export.download })
        .getAttribute('href'),
    ).toBe('/api/account/export');
  });

  it('asks a session older than a day to sign in again instead (R-95)', async () => {
    server.fresh = false;
    await open(ExportPage);
    expect(screen.queryByRole('link', { name: s.export.download })).toBeNull();
    expect(screen.getByRole('note').textContent).toBe(s.export.notFresh);
  });
});

describe('the Delete account screen', () => {
  it('hands the delete form only what deciding a deletion needs', async () => {
    handed.accounts = [];
    await open(DeleteAccountPage);
    const [account] = handed.accounts;
    expect(Object.keys(z.object({}).loose().parse(account)).sort()).toEqual([
      'displayName',
      'email',
      'onboardedAt',
    ]);
    expect(
      screen.getByRole('button', { name: s.delete.confirm }),
    ).toBeDefined();
  });

  it('links the export first for a fresh session, and asks to sign in again otherwise', async () => {
    await open(DeleteAccountPage);
    expect(
      within(screen.getByRole('main'))
        .getAllByRole('link')
        .some((link) => link.getAttribute('href') === '/api/account/export'),
    ).toBe(true);
  });

  it('asks a session older than a day to sign in again, in place of the form (R-285, #465)', async () => {
    server.fresh = false;
    await open(DeleteAccountPage);
    expect(screen.getByRole('note').textContent).toBe(s.delete.notFresh);
    expect(screen.queryByRole('button', { name: s.delete.confirm })).toBeNull();
  });
});
