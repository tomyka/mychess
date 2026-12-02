import {
  variationIdSchema,
  marksInputSchema,
  moveKeySchema,
  positionKeySchema,
  sanSchema,
  type EditOp,
} from '@mychess/chess';
import { variationNameSchema, commentSchema } from '@mychess/domain';
import { z } from 'zod';

// A variation id has one shape (chess's variationIdSchema), the one a page's
// `?variation=` and a learned result are read with too; a move's bounds are
// chess's too.
const from = positionKeySchema;
const san = sanSchema;

/**
 * One builder edit, as the client sends it (parsed at the edge);
 * `editRepertoire` decides it, through chess's `applyChange`.
 */
const editOpSchema = z.discriminatedUnion('kind', [
  // A null variation is the first move of a repertoire without variations (R-111).
  z.object({
    kind: z.literal('addMove'),
    variationId: variationIdSchema.nullable(),
    from,
    san,
  }),
  z.object({
    kind: z.literal('removeMove'),
    variationId: variationIdSchema,
    from,
    san,
  }),
  z.object({
    kind: z.literal('setMarks'),
    variationId: variationIdSchema,
    from,
    san,
    marks: marksInputSchema,
  }),
  z.object({
    kind: z.literal('editComment'),
    moveKey: moveKeySchema,
    comment: commentSchema,
  }),
  z.object({ kind: z.literal('addVariation') }),
  z.object({
    kind: z.literal('renameVariation'),
    variationId: variationIdSchema,
    name: variationNameSchema,
  }),
  z.object({
    kind: z.literal('removeVariation'),
    variationId: variationIdSchema,
  }),
]) satisfies z.ZodType<EditOp>;

/**
 * The catalogue key a malformed edit request reads as, unless its first
 * issue is one the domain names (a variation name or a comment).
 */
export const INVALID_EDIT = 'repertoire.invalidEdit';

/** A builder edit with the repertoire and the version the client holds. */
export const editRequestSchema = z.object({
  repertoireId: z.uuid(),
  version: z.number().int().positive(),
  op: editOpSchema,
});
