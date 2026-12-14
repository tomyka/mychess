import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type { SettingsOverview } from '../../server/settings-overview';
import type { StopCoachingState } from './coaching-actions';
import { SettingsList } from './settings-list';

const server = vi.hoisted(() => ({
  start: vi.fn<() => Promise<void>>(),
  stop: vi.fn<() => Promise<StopCoachingState>>(),
  path: '/settings',
}));

vi.mock('./coaching-actions', () => ({
  startCoachingAction: server.start,
  stopCoachingAction: server.stop,
}));
vi.mock('next/navigation', () => ({
  usePathname: () => server.path,
  useSearchParams: () => new URLSearchParams(),
}));

const s = MESSAGES.settings;

const OVERVIEW: SettingsOverview = {
  displayName: 'Rokas Petrauskas',
  pace: 'steady',
  reviewBudget: 20,
  providers: ['google', 'lichess'],
  chesscom: null,
  coaches: 2,
  isCoach: false,
  lichessUnlinked: false,
};

function renderList(overview: Partial<SettingsOverview> = {}): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <SettingsList overview={{ ...OVERVIEW, ...overview }} />
    </NextIntlClientProvider>,
  );
}

const coachSwitch = () =>
  screen.getByRole('switch', { name: s.list.coachMode });

beforeEach(() => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false })),
  );
  server.start.mockReset().mockResolvedValue(undefined);
  server.stop.mockReset().mockResolvedValue({});
  server.path = '/settings';
});

afterEach(() => {
  // The install offer is held for the whole visit: end it between tests.
  window.dispatchEvent(new Event('appinstalled'));
  vi.unstubAllGlobals();
});

describe('SettingsList values (#485)', () => {
  it('names the pace and the reviews a day, the methods and the coaches', () => {
    renderList();
    const names = within(screen.getByRole('navigation', { name: s.title }))
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(names.slice(0, 5)).toEqual([
      'TrainingSteady, 20 reviews a day',
      'ProfileRokas Petrauskas',
      'Sign-in methodsEmail, Google, Lichess',
      'Chess.comNot connected',
      'My coaches2 coaches',
    ]);
  });

  it('names the linked Chess.com username on its row, which opens its screen (#436)', () => {
    renderList({ chesscom: 'Rokas_P' });
    const row = screen.getByRole('link', { name: /^Chess\.com/ });
    expect(row.textContent).toBe('Chess.comRokas_P');
    expect(row.getAttribute('href')).toBe('/settings/chesscom');
  });

  it('says Custom off the paces', () => {
    renderList({ pace: 'custom', reviewBudget: 25 });
    expect(screen.getByText('Custom, 25 reviews a day')).toBeDefined();
  });

  it('draws Delete account in the error colour, last', () => {
    renderList();
    const links = screen.getAllByRole('link');
    const last = links.at(-1);
    expect(last?.textContent).toBe(s.list.delete);
    expect(
      within(last ?? document.body).getByText(s.list.delete).dataset['tone'],
    ).toBe('error');
    expect(screen.getByText(s.list.profile).dataset['tone']).toBeUndefined();
  });

  it('offers Install the app only where the browser offers an install', () => {
    renderList();
    expect(screen.queryByRole('link', { name: s.list.install })).toBeNull();
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, { prompt: () => Promise.resolve() });
    act(() => {
      window.dispatchEvent(event);
    });
    expect(
      screen.getByRole('link', { name: s.list.install }).getAttribute('href'),
    ).toBe('/settings/install');
  });
});

describe('SettingsList Coach mode switch (R-11, R-100, #485)', () => {
  it('switches Coach mode on at once when it is off, saying what it does', async () => {
    renderList();
    expect(coachSwitch().getAttribute('aria-checked')).toBe('false');
    expect(
      document.getElementById(
        coachSwitch().getAttribute('aria-describedby') ?? '',
      )?.textContent,
    ).toBe(s.coachMode.intro);
    fireEvent.click(coachSwitch());
    await waitFor(() => {
      expect(server.start).toHaveBeenCalledTimes(1);
    });
    expect(server.stop).not.toHaveBeenCalled();
  });

  it('switches it off when it is on, saying what that does (R-109)', async () => {
    renderList({ isCoach: true });
    expect(coachSwitch().getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText(s.coachMode.offNote)).toBeDefined();
    fireEvent.click(coachSwitch());
    await waitFor(() => {
      expect(server.stop).toHaveBeenCalledTimes(1);
    });
    expect(server.start).not.toHaveBeenCalled();
  });

  it('lists the players to unlink first when switching off is refused (R-100)', async () => {
    server.stop.mockResolvedValue({
      refusal: 'coach.stillLinked',
      players: [
        { id: 'p-1', displayName: 'Gabija' },
        { id: 'p/2', displayName: 'Rokas' },
      ],
    });
    renderList({ isCoach: true });
    fireEvent.click(coachSwitch());
    await waitFor(() => {
      expect(screen.getByText(MESSAGES.coach.stillLinked)).toBeDefined();
    });
    expect(screen.getByText(s.coachMode.unlinkFirst)).toBeDefined();
    expect(
      screen.getByRole('link', { name: 'Gabija' }).getAttribute('href'),
    ).toBe('/coach/students/p-1');
    expect(
      screen.getByRole('link', { name: 'Rokas' }).getAttribute('href'),
    ).toBe('/coach/students/p%2F2');
  });
});

describe('SettingsList, the open screen (#485)', () => {
  it('names the open screen current', () => {
    server.path = '/settings/coaches';
    renderList();
    expect(
      screen
        .getByRole('link', { name: /^My coaches/u })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(
      screen
        .getByRole('link', { name: /^Training/u })
        .getAttribute('aria-current'),
    ).toBeNull();
  });
});
