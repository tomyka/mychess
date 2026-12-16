/**
 * The app's top-level pages and Settings' screens. The paths themselves are
 * Next's file-system routes under `src/app`.
 */

/**
 * Settings' screens (#485): the list at `/settings` opens each one. Training
 * has its own sub-screen for each repertoire's number.
 */
export const SETTINGS_SCREENS = {
  training: '/settings/training',
  repertoireLimits: '/settings/training/repertoires',
  profile: '/settings/profile',
  signIn: '/settings/sign-in',
  /** The linked Chess.com account (#436): a username, never a sign-in. */
  chesscom: '/settings/chesscom',
  coaches: '/settings/coaches',
  install: '/settings/install',
  export: '/settings/export',
  delete: '/settings/delete',
} as const;

export const ROUTES = {
  home: '/',
  signIn: '/sign-in',
  onboarding: '/welcome',
  settings: '/settings',
  repertoires: '/repertoires',
  repertoireImport: '/repertoires/import',
  coach: '/coach',
  /** The training page (S6 plan decision 9); trainingPath builds its links. */
  training: '/training',
  /** The Games tab: My games (#434). */
  games: '/games',
  /** Add games to My games from a PGN file or text (#434). */
  gamesImport: '/games/import',
  /** The Players tab, the FIDE ID search (#316, R-309); the ID is posted, never in the URL. */
  players: '/players',
  /** Settings' My coaches screen (plan decision 12, #485). */
  myCoaches: SETTINGS_SCREENS.coaches,
  /** Settings' Training screen: the pace, the limits and the arrows (R-205, #485). */
  trainingSettings: SETTINGS_SCREENS.training,
} as const;
