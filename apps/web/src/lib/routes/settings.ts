/** Settings' pages, the tab they were opened from, and account deletion. */
import { ROUTES, SETTINGS_SCREENS } from './paths';
import { DELETED_PARAM, firstValue, type SearchParams } from './shared';

/** A Settings screen's path. */
export type SettingsScreen =
  (typeof SETTINGS_SCREENS)[keyof typeof SETTINGS_SCREENS];

/**
 * The screen an old one-page Settings link's hash named (`/settings#coaches`,
 * `/settings#training`), or null; the hash never reaches the server.
 */
export const settingsScreenOfHash = (hash: string): SettingsScreen | null =>
  hash === '#training'
    ? SETTINGS_SCREENS.training
    : hash === '#coaches'
      ? SETTINGS_SCREENS.coaches
      : null;

/**
 * The main navigation's tabs by id. Which tabs an account has, their pages
 * and their order are shell/nav-tabs.ts's (#400).
 */
export type TabId = 'today' | 'repertoires' | 'games' | 'players' | 'coach';

/** Settings' query parameters: the tab it came from, a provider's error. */
const SETTINGS_PARAMS = { from: 'from', error: 'error' } as const;

const TAB_IDS: readonly TabId[] = [
  'today',
  'repertoires',
  'games',
  'players',
  'coach',
];

/** `from` if it names a tab, else null: what Settings' links may carry on. */
export const tabIdOf = (from: string | null | undefined): TabId | null =>
  TAB_IDS.find((id) => id === from) ?? null;

/**
 * A Settings page (the list or a screen), keeping the tab Settings was opened
 * from, so the list's back link still returns there (#485).
 */
export const settingsPagePath = (path: string, from: TabId | null): string =>
  from === null ? path : `${path}?${SETTINGS_PARAMS.from}=${from}`;

/** Settings, opened from the tab `from`, so its back link returns there. */
export const settingsPath = (from: TabId): string =>
  settingsPagePath(ROUTES.settings, from);

/** Settings' My coaches screen, opened from the tab `from`. */
export const myCoachesPath = (from: TabId): string =>
  settingsPagePath(SETTINGS_SCREENS.coaches, from);

/**
 * Settings' query: the tab it was opened from (checked against the
 * account's tabs by shell/nav-tabs' settingsBack), and the reason a
 * provider link failed (Better Auth's `?error=`). The first of each.
 */
export const readSettingsQuery = (
  params: SearchParams,
): {
  readonly from: string | undefined;
  readonly error: string | undefined;
} => ({
  from: firstValue.parse(params[SETTINGS_PARAMS.from]),
  error: firstValue.parse(params[SETTINGS_PARAMS.error]),
});

/** Sign-in after the account was deleted: it says so (R-82). */
export const accountDeletedRoute = `${ROUTES.signIn}?${DELETED_PARAM}=1`;
