import { describe, expect, it } from 'vitest';
import {
  accountDeletedRoute,
  myCoachesPath,
  readSettingsQuery,
  settingsPagePath,
  settingsPath,
  settingsScreenOfHash,
  tabIdOf,
} from './settings';
import { SETTINGS_SCREENS } from './paths';

// Where Settings goes back to is shell/nav-tabs' settingsBack (#400).
describe('settings from a tab', () => {
  it('carries the tab it is opened from', () => {
    expect(settingsPath('coach')).toBe('/settings?from=coach');
    expect(myCoachesPath('repertoires')).toBe(
      '/settings/coaches?from=repertoires',
    );
    expect(myCoachesPath('today')).toBe('/settings/coaches?from=today');
  });

  it('keeps the tab on any Settings page, and none when there is none (#485)', () => {
    expect(settingsPagePath(SETTINGS_SCREENS.profile, 'games')).toBe(
      '/settings/profile?from=games',
    );
    expect(settingsPagePath(SETTINGS_SCREENS.delete, null)).toBe(
      '/settings/delete',
    );
  });

  it('reads a tab id, and nothing else, from a query value', () => {
    expect(tabIdOf('coach')).toBe('coach');
    expect(tabIdOf('today')).toBe('today');
    expect(tabIdOf('players')).toBe('players');
    expect(tabIdOf('opponents')).toBeNull();
    expect(tabIdOf('settings')).toBeNull();
    expect(tabIdOf(undefined)).toBeNull();
    expect(tabIdOf(null)).toBeNull();
  });
});

describe('Settings screens (#485)', () => {
  it('names one path per screen, under /settings', () => {
    expect(Object.values(SETTINGS_SCREENS)).toEqual([
      '/settings/training',
      '/settings/training/repertoires',
      '/settings/profile',
      '/settings/sign-in',
      '/settings/chesscom',
      '/settings/coaches',
      '/settings/install',
      '/settings/export',
      '/settings/delete',
    ]);
  });

  it('takes an old one-page link to its screen', () => {
    expect(settingsScreenOfHash('#training')).toBe('/settings/training');
    expect(settingsScreenOfHash('#coaches')).toBe('/settings/coaches');
    expect(settingsScreenOfHash('#account')).toBeNull();
    expect(settingsScreenOfHash('')).toBeNull();
  });
});

describe('accountDeletedRoute', () => {
  it('is sign-in saying the account was deleted', () => {
    expect(accountDeletedRoute).toBe('/sign-in?deleted=1');
  });
});

// Each route that takes a query reads it beside its link builder (#402):
// what the builder writes, the reader reads back; anything else is absent.
describe('query readers (#402)', () => {
  /** A link's query as Next hands it to the page. */
  const queryOf = (link: string): Record<string, string> =>
    Object.fromEntries(new URL(link, 'http://x').searchParams);

  it('reads Settings’ tab and provider error, the first of a repeated one', () => {
    expect(readSettingsQuery(queryOf(settingsPath('coach')))).toEqual({
      from: 'coach',
      error: undefined,
    });
    expect(
      readSettingsQuery({ from: ['games', 'coach'], error: 'link_failed' }),
    ).toEqual({ from: 'games', error: 'link_failed' });
    expect(readSettingsQuery({})).toEqual({
      from: undefined,
      error: undefined,
    });
  });
});
