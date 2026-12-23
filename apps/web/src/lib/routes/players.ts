/**
 * The Players tab's query (#316, R-326): it never carries a FIDE ID, only
 * that the page is opened from a prep check's Done, so it restores the
 * search the check started from (kept in the tab, players/saved-search.ts).
 */
import { ROUTES } from './paths';
import { single, type SearchParams } from './shared';

const FROM_PARAM = 'from';
const FROM_PREP = 'prep';

/** Players, opened from a prep check's Done: the search it came from is restored. */
export const playersAfterPrepPath = `${ROUTES.players}?${FROM_PARAM}=${FROM_PREP}`;

/** Whether Players restores the search a prep check started from: `from=prep` given once. */
export const readPlayersQuery = (
  params: SearchParams,
): { readonly restore: boolean } => ({
  restore: single.parse(params[FROM_PARAM]) === FROM_PREP,
});
