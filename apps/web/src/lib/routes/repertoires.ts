/**
 * My repertoires, one repertoire's pages (own and assigned), its PGN
 * download, and the page that imports PGN into a repertoire.
 */
import { variationIdSchema, type Side } from '@mychess/chess';
import { ROUTES } from './paths';
import {
  DELETED_PARAM,
  SIDE_PARAM,
  VARIATION_PARAM,
  firstValue,
  flag,
  sideParam,
  single,
  type SearchParams,
} from './shared';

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

/** My repertoires after a delete: its status line says so. */
export const repertoireDeletedRoute = `${ROUTES.repertoires}?${DELETED_PARAM}=1`;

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
