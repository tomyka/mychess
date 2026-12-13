import {
  gamesListPath,
  readGamesQuery,
  type GamesQuery,
} from '../../lib/routes';

/**
 * Where a search or filter form leads (#484): the fields it sends over the
 * query it was shown with, the rest kept, back at the first page. A field
 * sent empty is the filter's All, or no search.
 */
export function submittedPath(base: GamesQuery, form: FormData): string {
  const params = new URLSearchParams(gamesListPath(base).split('?')[1] ?? '');
  for (const [name, value] of form) {
    if (typeof value === 'string') params.set(name, value);
  }
  return gamesListPath({
    ...readGamesQuery(Object.fromEntries(params)),
    page: 1,
  });
}

/** How many of the side, result, played, speed and opening filters are set (the search is not one). */
export const activeFilters = (query: GamesQuery): number =>
  [query.side, query.outcome, query.played, query.speed, query.opening].filter(
    (value) => value !== null,
  ).length;

/** Whether a search or any filter is set. */
export const hasQuery = (query: GamesQuery): boolean =>
  query.q !== null || activeFilters(query) > 0;
