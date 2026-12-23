/**
 * The training page's links, and where results are posted. Its query is
 * read in training-query.ts, apart, as reading a prep check's ids takes the
 * opening table, which the browser never loads.
 */
import type { LearnFocus, Side, TrainingMode } from '@mychess/chess';
import { ROUTES } from './paths';
import { VARIATION_PARAM } from './shared';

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

/** A session in `mode` over one repertoire, or one variation of it. */
const scopedPath = (
  mode: TrainingMode,
  repertoireId: string,
  variationId: string | undefined,
): string =>
  `${trainingPath(mode, repertoireId)}${variationId === undefined ? '' : `&${VARIATION_PARAM}=${encodeURIComponent(variationId)}`}`;

/**
 * Practice over one repertoire, or one variation of it (R-320): its
 * tracked moves, at any time.
 */
export const practicePath = (
  repertoireId: string,
  variationId?: string,
): string => scopedPath('practice', repertoireId, variationId);

/**
 * A self-test of one repertoire, or one variation of it (R-321): every
 * own move, learned or not, changing nothing.
 */
export const selfTestPath = (
  repertoireId: string,
  variationId?: string,
): string => scopedPath('test', repertoireId, variationId);

/** The query parameters a prep check's address carries (R-326). */
export const PREP_PARAMS = { side: 'side', entries: 'o' } as const;

/**
 * A prep check (R-326): the Player's `side` and the ids (`ecoEntryId`) of
 * the ticked families' entries; never the opponent's FIDE ID. The server
 * finds the meeting points again from the Player's repertoires.
 */
export const prepCheckPath = (side: Side, entries: readonly number[]): string =>
  `${ROUTES.training}?mode=prep&${PREP_PARAMS.side}=${side}&${PREP_PARAMS.entries}=${entries.join(',')}`;

/** Where the browser posts its queued training results. */
export const trainingResultsRoute = '/api/training/results';
