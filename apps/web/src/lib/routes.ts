/**
 * The app's pages by what they are for. The paths themselves are Next's
 * file-system routes under `src/app`; this is the one place code names them.
 */
import {
  GAME_SPEEDS,
  variationIdSchema,
  sideSchema,
  type GameSpeed,
  type LearnFocus,
  type Side,
  type TrainingMode,
} from '@mychess/chess';
import {
  FILTER_OUTCOMES,
  GAME_PLAYS,
  GAMES_PAGES_MAX,
  type FilterOutcome,
  type GamePlayed,
} from '@mychess/domain';
import { z } from 'zod';

/**
 * A page's query as Next hands it (`searchParams`). Each route that takes
 * one reads it with its own reader below, beside the link builder that
 * writes it (#402); a page never reads a raw param.
 */
export type SearchParams = Readonly<
  Record<string, string | string[] | undefined>
>;

/** A param given once; a repeated or missing one is absent. */
const single = z.string().optional().catch(undefined);

/**
 * A param's first value, repeated or not; absent when missing. For the
 * params whose pages always took the first (sign-in, welcome, Settings).
 */
export const firstValue = z
  .union([
    z.string(),
    z
      .array(z.string())
      .nonempty()
      .transform(([value]) => value),
  ])
  .optional()
  .catch(undefined);

/** A flag a link sets as `=1`: on only for that single value. */
const flag = z
  .literal('1')
  .transform(() => true)
  .catch(false);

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

/** An invite link's page; the token is one path segment. */
export const invitePath = (token: string): string =>
  `/invite/${encodeURIComponent(token)}`;

/**
 * The names of the params accepting an invite lands on Today with (R-234):
 * the coach's id and, for a group invite, the group's. Today reads them
 * and the notice takes them out of the address once shown.
 */
export const LINKED_PARAMS = { coach: 'linked', group: 'group' } as const;

/**
 * Today after accepting an invite, with whom (R-234): the coach and, for a
 * group invite, the group, by id. Today names them only for a coach the
 * session account is linked to, never from the URL.
 */
export const acceptedInvitePath = (
  coachId: string,
  groupId: string | null,
): string => {
  const query = new URLSearchParams({ [LINKED_PARAMS.coach]: coachId });
  if (groupId !== null) query.set(LINKED_PARAMS.group, groupId);
  return `${ROUTES.home}?${query.toString()}`;
};

/** What Today reads of acceptedInvitePath's query: untrusted ids. */
export interface LinkedQuery {
  readonly coachId: string | undefined;
  readonly groupId: string | undefined;
}

/**
 * Today's query after accepting an invite: each id given once, or absent.
 * A repeated one is absent, so the address cannot pick among them; Today
 * still names a coach only from the player's own links.
 */
export const readLinkedQuery = (params: SearchParams): LinkedQuery => ({
  coachId: single.parse(params[LINKED_PARAMS.coach]),
  groupId: single.parse(params[LINKED_PARAMS.group]),
});

/**
 * The invite token of a return path to an invite, or null. The raw segment:
 * the caller parses it with `inviteTokenSchema`.
 */
export const inviteTokenOf = (path: string | null): string | null => {
  const match = /^\/invite\/([^/?#]+)$/u.exec(path ?? '');
  return match?.[1] ?? null;
};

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

/**
 * One linked player's page in the coach dashboard. The Coach section calls
 * its players Students (R-310); `/coach/players/...` redirects here.
 */
export const coachPlayerPath = (playerId: string): string =>
  `${ROUTES.coach}/students/${encodeURIComponent(playerId)}`;

/** A player's repertoire shared with the coach, in the coach dashboard. */
export const coachSharedRepertoirePath = (
  playerId: string,
  repertoireId: string,
): string =>
  `${coachPlayerPath(playerId)}/repertoires/${encodeURIComponent(repertoireId)}`;

/** A player's progress on one repertoire, in the coach dashboard (R-152). */
export const coachProgressPath = (
  playerId: string,
  repertoireId: string,
): string =>
  `${coachPlayerPath(playerId)}/progress/${encodeURIComponent(repertoireId)}`;

/** One group's page in the coach dashboard. */
export const coachGroupPath = (groupId: string): string =>
  `${ROUTES.coach}/groups/${encodeURIComponent(groupId)}`;

/** One repertoire's page (browse and builder). */
export const repertoireRoute = (id: string): string =>
  `${ROUTES.repertoires}/${encodeURIComponent(id)}`;

/** A repertoire the player has by assignment, as they see it (decision 11). */
export const assignedRepertoirePath = (id: string): string =>
  `${ROUTES.repertoires}/assigned/${encodeURIComponent(id)}`;

/** The repertoire's own actions, its Repertoire screen (R-226). */
export const repertoireManageRoute = (id: string): string =>
  `${repertoireRoute(id)}/manage`;

/** An assigned repertoire's actions, its Repertoire screen (R-226). */
export const assignedManageRoute = (id: string): string =>
  `${assignedRepertoirePath(id)}/manage`;

/**
 * The query parameter the assigned Repertoire screen opens "make my own
 * copy"'s question by (`?fork=1`).
 */
const FORK_PARAM = 'fork';

/** The assigned Repertoire screen with "make my own copy"'s question open. */
export const assignedForkRoute = (id: string): string =>
  `${assignedManageRoute(id)}?${FORK_PARAM}=1`;

/** The assigned Repertoire screen's query: whether the fork question opens. */
export const readAssignedManageQuery = (
  params: SearchParams,
): { readonly forkOpen: boolean } => ({
  forkOpen: flag.parse(params[FORK_PARAM]),
});

/** The query parameter a repertoire's page opens on a variation by. */
const VARIATION_PARAM = 'variation';

/** One repertoire's page, opened on one of its variations. */
export const repertoireVariationRoute = (
  id: string,
  variationId: string,
): string =>
  `${repertoireRoute(id)}?${VARIATION_PARAM}=${encodeURIComponent(variationId)}`;

/** An assigned repertoire's page, opened on one of its variations (R-270). */
export const assignedVariationRoute = (
  id: string,
  variationId: string,
): string =>
  `${assignedRepertoirePath(id)}?${VARIATION_PARAM}=${encodeURIComponent(variationId)}`;

/**
 * A repertoire page's query, own or assigned: the variation it opens on, a well-formed id
 * given once, else null (the variation list opens, R-275).
 */
export const readRepertoireQuery = (
  params: SearchParams,
): { readonly variationId: string | null } => {
  const variation = variationIdSchema.safeParse(params[VARIATION_PARAM]);
  return { variationId: variation.success ? variation.data : null };
};

/**
 * A repertoire page's URL (`href`, absolute) as a path, its `?variation=`
 * set to `variationId` or dropped for null, the rest kept: what the page
 * writes to the browser's history as a variation opens and closes (R-277).
 */
export const variationUrl = (
  href: string,
  variationId: string | null,
): string => {
  const url = new URL(href);
  if (variationId === null) url.searchParams.delete(VARIATION_PARAM);
  else url.searchParams.set(VARIATION_PARAM, variationId);
  return `${url.pathname}${url.search}${url.hash}`;
};

/**
 * The variation a repertoire page's URL search names, read as the page reads
 * its query: a repeated `variation` is a list, which names none.
 */
export const variationInUrl = (search: string): string | null => {
  const given = new URLSearchParams(search).getAll(VARIATION_PARAM);
  return readRepertoireQuery({
    [VARIATION_PARAM]: given.length > 1 ? given : given[0],
  }).variationId;
};

/** One repertoire's PGN download. */
export const repertoireExportRoute = (id: string): string =>
  `/api/repertoires/${encodeURIComponent(id)}/export`;

/** The query parameter the import page names its opening repertoire by. */
const IMPORT_INTO_PARAM = 'i';

/** The import page with an existing repertoire chosen as the target. */
export const importIntoRoute = (id: string): string =>
  `${ROUTES.repertoireImport}?${IMPORT_INTO_PARAM}=${encodeURIComponent(id)}`;

/**
 * The import page's query: the repertoire it was opened from, given once.
 * Untrusted: the page counts it only among the account's own targets.
 */
export const readImportQuery = (
  params: SearchParams,
): { readonly into: string | undefined } => ({
  into: single.parse(params[IMPORT_INTO_PARAM]),
});

/** The training page; `repertoireId` scopes it to one repertoire (R-142). */
export const trainingPath = (
  mode: TrainingMode,
  repertoireId?: string,
): string =>
  `${ROUTES.training}?mode=${mode}${repertoireId === undefined ? '' : `&r=${encodeURIComponent(repertoireId)}`}`;

/** The learn pass over one variation of a repertoire (R-272). */
export const learnPath = (
  repertoireId: string,
  focus: Omit<LearnFocus, 'repertoireId'>,
): string =>
  `${trainingPath('learn', repertoireId)}&${VARIATION_PARAM}=${encodeURIComponent(focus.variationId)}`;

/**
 * Practice over one repertoire, or one variation of it (R-320): its
 * tracked moves, at any time.
 */
export const practicePath = (
  repertoireId: string,
  variationId?: string,
): string =>
  `${trainingPath('practice', repertoireId)}${variationId === undefined ? '' : `&${VARIATION_PARAM}=${encodeURIComponent(variationId)}`}`;

const trainingQuerySchema = z.object({
  mode: z.enum(['review', 'learn', 'practice']).catch('review'),
  r: z.uuid().optional().catch(undefined),
  /** A variation id, as the repertoire page's `?variation=` takes one. */
  [VARIATION_PARAM]: variationIdSchema.optional().catch(undefined),
});

/**
 * Every repertoire the player trains, or the one `r=` names. Mirrors
 * @mychess/db's TrainingScope, copied because client components import
 * this module and must not pull in the db package.
 */
type TrainingQueryScope =
  | { readonly kind: 'all' }
  | { readonly kind: 'repertoire'; readonly repertoireId: string };

/**
 * The focus the URL names: learn or practice only, in the scoped
 * repertoire, with a variation.
 */
function focusOf(
  mode: TrainingMode,
  repertoireId: string | undefined,
  variationId: string | undefined,
): LearnFocus | null {
  if (
    mode === 'review' ||
    repertoireId === undefined ||
    variationId === undefined
  )
    return null;
  return { repertoireId, variationId };
}

/**
 * The training page's query, as trainingPath and learnPath write it
 * (R-142, R-272): an unknown mode is a review; a bad `r` or variation is
 * dropped. The loader still checks the repertoire is one the player
 * trains.
 */
export function readTrainingQuery(params: SearchParams): {
  readonly mode: TrainingMode;
  readonly scope: TrainingQueryScope;
  readonly focus: LearnFocus | null;
} {
  const { mode, r, variation } = trainingQuerySchema.parse(params);
  return {
    mode,
    scope:
      r === undefined
        ? { kind: 'all' }
        : { kind: 'repertoire', repertoireId: r },
    focus: focusOf(mode, r, variation),
  };
}

/** Where the browser posts its queued training results. */
export const trainingResultsRoute = '/api/training/results';

/** The query parameter a page says a delete happened by. */
const DELETED_PARAM = 'deleted';

/** My repertoires after a delete: its status line says so. */
export const repertoireDeletedRoute = `${ROUTES.repertoires}?${DELETED_PARAM}=1`;

/** Sign-in after the account was deleted: it says so (R-82). */
export const accountDeletedRoute = `${ROUTES.signIn}?${DELETED_PARAM}=1`;

/** The query parameter My repertoires' side filter lives in (R-248). */
const SIDE_PARAM = 'side';

/** A side the filter names; anything else is none (All). */
const sideParam = sideSchema.nullable().catch(null);

/**
 * My repertoires' query: whether it says a repertoire was deleted, and the
 * side its filter shows (null for All).
 */
export const readRepertoiresQuery = (
  params: SearchParams,
): { readonly deleted: boolean; readonly side: Side | null } => ({
  deleted: flag.parse(params[DELETED_PARAM]),
  // A repeated side param counts by its first value.
  side: sideParam.parse(firstValue.parse(params[SIDE_PARAM]) ?? null),
});

/** My repertoires filtered to `side`, or all of them (R-242, R-248). */
export const repertoiresListPath = (side: Side | null): string =>
  side === null
    ? ROUTES.repertoires
    : `${ROUTES.repertoires}?${SIDE_PARAM}=${side}`;

/** One stored game's page (#434). */
export const gamePath = (id: string): string =>
  `${ROUTES.games}/${encodeURIComponent(id)}`;

const OUTCOME_PARAM = 'result';
const PAGE_PARAM = 'page';
const SEARCH_PARAM = 'q';
const OPENING_PARAM = 'opening';
const PLAYED_PARAM = 'played';
const SPEED_PARAM = 'speed';
const outcomeParam = z.enum(FILTER_OUTCOMES).nullable().catch(null);
const playedParam = z.enum(GAME_PLAYS).nullable().catch(null);
const speedParam = z.enum(GAME_SPEEDS).nullable().catch(null);
const pageParam = z.coerce.number().int().min(1).max(GAMES_PAGES_MAX).catch(1);

/** The longest search My games takes, in characters (#484). */
export const GAMES_SEARCH_MAX = 100;

/** The longest opening family the URL carries, in characters (#484). */
const OPENING_MAX = 200;

/** A text param, trimmed; empty, missing or longer than `max` is none. */
const textParam = (max: number) =>
  z.string().trim().min(1).max(max).nullable().catch(null);

const searchParam = textParam(GAMES_SEARCH_MAX);
const openingParam = textParam(OPENING_MAX);

/** My games' filters and how many pages are shown (#434, #484). */
export interface GamesQuery {
  readonly side: Side | null;
  readonly outcome: FilterOutcome | null;
  /** A part of the opponent's name, the ECO code or the opening name. */
  readonly q: string | null;
  /** An opening family (`openingFamily`). */
  readonly opening: string | null;
  /** Online or over the board (#486). */
  readonly played: GamePlayed | null;
  /** A speed of R-312 (R-313). */
  readonly speed: GameSpeed | null;
  readonly page: number;
}

/** My games' query: the filters and the search (null for none) and how many pages are shown. */
export const readGamesQuery = (params: SearchParams): GamesQuery => ({
  side: sideParam.parse(firstValue.parse(params[SIDE_PARAM]) ?? null),
  outcome: outcomeParam.parse(firstValue.parse(params[OUTCOME_PARAM]) ?? null),
  q: searchParam.parse(firstValue.parse(params[SEARCH_PARAM]) ?? null),
  opening: openingParam.parse(firstValue.parse(params[OPENING_PARAM]) ?? null),
  played: playedParam.parse(firstValue.parse(params[PLAYED_PARAM]) ?? null),
  speed: speedParam.parse(firstValue.parse(params[SPEED_PARAM]) ?? null),
  page: pageParam.parse(firstValue.parse(params[PAGE_PARAM]) ?? 1),
});

/** No filter, no search, the first page: plain My games. */
export const ALL_GAMES: GamesQuery = {
  side: null,
  outcome: null,
  q: null,
  opening: null,
  played: null,
  speed: null,
  page: 1,
};

/** My games with the given filters, search and pages shown; defaults are left out. */
export const gamesListPath = (q: GamesQuery): string => {
  const query = new URLSearchParams();
  if (q.q !== null) query.set(SEARCH_PARAM, q.q);
  if (q.side !== null) query.set(SIDE_PARAM, q.side);
  if (q.outcome !== null) query.set(OUTCOME_PARAM, q.outcome);
  if (q.opening !== null) query.set(OPENING_PARAM, q.opening);
  if (q.played !== null) query.set(PLAYED_PARAM, q.played);
  if (q.speed !== null) query.set(SPEED_PARAM, q.speed);
  if (q.page > 1) query.set(PAGE_PARAM, String(q.page));
  const text = query.toString();
  return text === '' ? ROUTES.games : `${ROUTES.games}?${text}`;
};

/** Which field Add games focuses: the PGN file or the pasted text (#484). */
export type AddGamesFrom = 'file' | 'paste';

const FROM_PARAM = 'from';
const fromParam = z.enum(['file', 'paste']).nullable().catch(null);

/** Add games with the field for `from` focused. */
export const addGamesPath = (from: AddGamesFrom): string =>
  `${ROUTES.gamesImport}?${FROM_PARAM}=${from}`;

/** The field Add games focuses, or null for none. */
export const readAddGamesFrom = (params: SearchParams): AddGamesFrom | null =>
  fromParam.parse(firstValue.parse(params[FROM_PARAM]) ?? null);

/** The names of My games' params, for the search and filter forms (GET). */
export const GAMES_PARAMS = {
  q: SEARCH_PARAM,
  side: SIDE_PARAM,
  outcome: OUTCOME_PARAM,
  opening: OPENING_PARAM,
  played: PLAYED_PARAM,
  speed: SPEED_PARAM,
} as const;
