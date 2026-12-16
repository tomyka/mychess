/**
 * What more than one feature's routes read their queries with: the shape
 * Next hands a query in, the param parsers and the param names two
 * features share.
 */
import { sideSchema } from '@mychess/chess';
import { z } from 'zod';

/**
 * A page's query as Next hands it (`searchParams`). Each route that takes
 * one reads it with its own reader, beside the link builder that writes it
 * (#402); a page never reads a raw param.
 */
export type SearchParams = Readonly<
  Record<string, string | string[] | undefined>
>;

/** A param given once; a repeated or missing one is absent. */
export const single = z.string().optional().catch(undefined);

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
export const flag = z
  .literal('1')
  .transform(() => true)
  .catch(false);

/** The query parameter a repertoire's page and training open a variation by. */
export const VARIATION_PARAM = 'variation';

/** The query parameter a page says a delete happened by. */
export const DELETED_PARAM = 'deleted';

/** The query parameter My repertoires' and My games' side filter lives in (R-248). */
export const SIDE_PARAM = 'side';

/** A side the filter names; anything else is none (All). */
export const sideParam = sideSchema.nullable().catch(null);
