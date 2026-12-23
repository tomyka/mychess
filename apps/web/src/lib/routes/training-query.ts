/**
 * The training page's query (R-142, R-272, R-326), as training.ts's links
 * write it. Apart from them, and not in the routes' entry: a prep check's
 * ids are checked against the opening table's size, and the browser never
 * loads that table (client-eco.test.ts). Only the training page imports it.
 */
import {
  ECO_ENTRY_COUNT,
  PREP_ENTRIES_MAX,
  sideSchema,
  variationIdSchema,
  type LearnFocus,
  type Side,
  type TrainingMode,
} from '@mychess/chess';
import { z } from 'zod';
import { VARIATION_PARAM, type SearchParams } from './shared';
import { PREP_PARAMS } from './training';

const trainingQuerySchema = z.object({
  mode: z.enum(['review', 'learn', 'practice', 'prep']).catch('review'),
  r: z.uuid().optional().catch(undefined),
  /** A variation id, as the repertoire page's `?variation=` takes one. */
  [VARIATION_PARAM]: variationIdSchema.optional().catch(undefined),
});

/** One taxonomy entry's id: digits only, within the bundled table. */
const entryId = z
  .string()
  .regex(/^\d{1,9}$/)
  .transform(Number)
  .pipe(
    z
      .number()
      .int()
      .min(0)
      .max(ECO_ENTRY_COUNT - 1),
  );

/** The ticked entries: 1 to PREP_ENTRIES_MAX ids, comma separated. */
const entriesParam = z
  .string()
  .transform((value) => value.split(','))
  .pipe(z.array(entryId).min(1).max(PREP_ENTRIES_MAX));

const prepQuerySchema = z.object({
  [PREP_PARAMS.side]: sideSchema,
  [PREP_PARAMS.entries]: entriesParam,
});

/** A prep check's scope: the Player's side and the ticked entries' ids (R-326). */
export interface PrepScope {
  readonly kind: 'prep';
  readonly side: Side;
  readonly entries: readonly number[];
}

/**
 * Every repertoire the player trains, the one `r=` names, or a prep
 * check's. The first two mirror @mychess/db's TrainingScope.
 */
type TrainingQueryScope =
  | { readonly kind: 'all' }
  | { readonly kind: 'repertoire'; readonly repertoireId: string }
  | PrepScope;

/**
 * The focus the URL names: learn or practice only, in the scoped
 * repertoire, with a variation.
 */
function focusOf(
  mode: Exclude<TrainingMode, 'test'>,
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
 * A prep check's scope from `params`. A malformed side or list of ids
 * asks nothing: the page says there is nothing to check.
 */
function prepScope(params: SearchParams): PrepScope {
  const parsed = prepQuerySchema.safeParse(params);
  return parsed.success
    ? {
        kind: 'prep',
        side: parsed.data[PREP_PARAMS.side],
        entries: parsed.data[PREP_PARAMS.entries],
      }
    : { kind: 'prep', side: 'white', entries: [] };
}

/** What the training page reads of its query. */
export interface TrainingQuery {
  readonly mode: TrainingMode;
  readonly scope: TrainingQueryScope;
  readonly focus: LearnFocus | null;
}

/**
 * The training page's query, as trainingPath, learnPath and prepCheckPath
 * write it (R-142, R-272, R-326): an unknown mode is a review, and so is
 * `test`, as a self-test is only a prep check now (R-321 amended); a bad
 * `r` or variation is dropped. The loader still checks the repertoire is
 * one the player trains. A prep check is a self-test over its own scope.
 */
export function readTrainingQuery(params: SearchParams): TrainingQuery {
  const { mode, r, variation } = trainingQuerySchema.parse(params);
  if (mode === 'prep')
    return { mode: 'test', scope: prepScope(params), focus: null };
  return {
    mode,
    scope:
      r === undefined
        ? { kind: 'all' }
        : { kind: 'repertoire', repertoireId: r },
    focus: focusOf(mode, r, variation),
  };
}
