/** The repertoire's shapes as zod schemas, for parsing at the edges (db rows, edit requests). */
import { z } from 'zod';
import type { MoveChanges } from './changes';
import { VARIATION_ID, type RepertoireGraph } from './graph';
import { NAG_MAX } from './nags';

export const SIDES = ['white', 'black'] as const;
export const sideSchema = z.enum(SIDES);

/** The longest variation id a request may name: far past any real variation number. */
const VARIATION_ID_MAX = 20;

/**
 * A variation id from a request (an edit's, a page's `?variation=`, a learned
 * result's): the shape `nextVariationId` gives one. Its issues carry zod's
 * own messages: an edge that shows or answers them wraps it with its
 * catalogue key.
 */
export const variationIdSchema = z
  .string()
  .max(VARIATION_ID_MAX)
  .regex(VARIATION_ID);

/*
 * The bounds of a move a request names. Generous: a position key (a FEN
 * without the move counters) is at most 81 characters and a SAN at most 7;
 * they only keep an oversized request out before anything is looked up.
 * Their issues carry zod's own messages, as variationIdSchema's do.
 */
const POSITION_KEY_MAX = 100;
const SAN_MAX = 10;
/** Room for a position key, the `|` and a SAN (`moveKey`). */
const MOVE_KEY_MAX = 120;

/** A position key from a request: the position a move leaves. */
export const positionKeySchema = z.string().min(1).max(POSITION_KEY_MAX);
/** A move's SAN from a request. */
export const sanSchema = z.string().min(1).max(SAN_MAX);
/** A move key from a request (`moveKey`: position key, `|`, SAN). */
export const moveKeySchema = z.string().min(1).max(MOVE_KEY_MAX);

const markColorSchema = z.enum(['G', 'R', 'Y', 'B']);

const square = z.string().regex(/^[a-h][1-8]$/);

/** A NAG as PGN writes it after `$`: a whole number from 1 to 255 (R-175). */
export const nagSchema = z.number().int().min(1).max(NAG_MAX);

export const arrowSchema = z.object({
  from: square,
  to: square,
  color: markColorSchema,
});
export const circleSchema = z.object({ square, color: markColorSchema });

/** The most arrows or circles one builder edit may draw on a move. */
const MARKS_MAX = 64;

export const marksInputSchema = z.object({
  arrows: z.array(arrowSchema).max(MARKS_MAX),
  circles: z.array(circleSchema).max(MARKS_MAX),
});

export const variationNameSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('custom'), name: z.string() }),
  z.object({ kind: z.literal('eco'), eco: z.string() }),
  z.object({ kind: z.literal('header'), name: z.string() }),
  z.object({ kind: z.literal('index'), number: z.number().int().positive() }),
]);

const variationSchema = z.object({
  id: z.string().min(1),
  rootKey: z.string().min(1),
  intro: z.string().nullable(),
  nameSource: variationNameSourceSchema,
});

const moveSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  san: z.string().min(1),
  uci: z.string().min(1),
  arrows: z.array(arrowSchema),
  circles: z.array(circleSchema),
  comment: z.string().nullable(),
  // A graph stored before NAGs were kept (R-175) has none.
  nags: z.array(nagSchema).default([]),
  variations: z.array(z.string().min(1)),
});

const moveLinkSchema = z.object({
  moveKey: z.string().min(1),
  variationId: z.string().min(1),
});

/**
 * What one edit changed for players, for parsing one stored as JSON
 * (`repertoire_changes.changes`).
 */
export const moveChangesSchema = z.object({
  added: z.array(moveLinkSchema),
  removed: z.array(moveLinkSchema),
  commentsChanged: z.number().int().nonnegative(),
}) satisfies z.ZodType<MoveChanges>;

/** A whole repertoire graph, for parsing one stored as JSON (a fork offer's snapshot). */
export const repertoireGraphSchema = z.object({
  side: sideSchema,
  variations: z.array(variationSchema),
  moves: z.array(moveSchema),
}) satisfies z.ZodType<RepertoireGraph>;
