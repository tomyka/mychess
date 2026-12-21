/** The training page's links and query, and where results are posted. */
import {
  variationIdSchema,
  type LearnFocus,
  type TrainingMode,
} from '@mychess/chess';
import { z } from 'zod';
import { ROUTES } from './paths';
import { VARIATION_PARAM, type SearchParams } from './shared';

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

const trainingQuerySchema = z.object({
  mode: z.enum(['review', 'learn', 'practice', 'test']).catch('review'),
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
 * The focus the URL names: learn, practice or a self-test only, in the
 * scoped repertoire, with a variation.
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
