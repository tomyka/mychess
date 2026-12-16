/** My games, one game's page and Add games (#434, #484). */
import { GAME_SPEEDS, type GameSpeed, type Side } from '@mychess/chess';
import {
  FILTER_OUTCOMES,
  GAME_PLAYS,
  GAMES_PAGES_MAX,
  type FilterOutcome,
  type GamePlayed,
} from '@mychess/domain';
import { z } from 'zod';
import { ROUTES } from './paths';
import { SIDE_PARAM, firstValue, sideParam, type SearchParams } from './shared';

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
