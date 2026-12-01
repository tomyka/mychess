import { Chess, type Move } from 'chess.js';
import { fenOf, positionKey, START_KEY } from '../position-key';
import { ok, refuse, type Result } from '../result';
import { normalizeComment } from './comment';
import {
  variationOf,
  moveKey,
  nextVariationId,
  nextVariationNumber,
  type Variation,
  type Marks,
  type RepertoireGraph,
} from './graph';
import { RepertoireMoves, type PlayedMove } from './moves';
import { renamedByMoves } from './naming';
import { same, walkedMoves, withoutVariation, withoutMove } from './remove';

/** Why a builder edit was refused; each reason is a message-catalogue key. */
export type EditRefusal =
  | { reason: 'repertoire.unknownVariation' }
  | { reason: 'repertoire.illegalMove' }
  | { reason: 'repertoire.unknownPosition' }
  | { reason: 'repertoire.secondAnswer' }
  | { reason: 'repertoire.unknownMove' };

type EditResult = Result<RepertoireGraph, EditRefusal>;

/**
 * The positions a variation reaches: its root and where each of its moves lands.
 * Every move of a variation is reachable from its root: `addMove` adds only from
 * a position the variation reaches, and `removeMove` prunes what its root no
 * longer reaches. So the walk's moves are all of the variation's moves.
 */
function reachableKeys(
  graph: RepertoireGraph,
  variation: Variation,
): Set<string> {
  return new Set([
    variation.rootKey,
    ...walkedMoves(graph, variation).map((m) => m.to),
  ]);
}

function play(fromKey: string, san: string): PlayedMove | null {
  let played: Move;
  try {
    played = new Chess(fenOf(fromKey)).move(san);
  } catch {
    return null;
  }
  return {
    from: fromKey,
    to: positionKey(played.after),
    san: played.san,
    uci: played.from + played.to + (played.promotion ?? ''),
  };
}

/**
 * Adds `san` from `fromKey` to a variation. The move is stored once per
 * position: a move another variation already has gains this variation. The
 * player keeps one answer per position in a repertoire. The variation's name
 * follows its moves (R-104, `renamedByMoves`).
 */
export function addMove(
  graph: RepertoireGraph,
  variationId: string,
  fromKey: string,
  san: string,
): EditResult {
  const variation = variationOf(graph, variationId);
  if (variation === undefined) return refuse('repertoire.unknownVariation');
  if (!reachableKeys(graph, variation).has(fromKey))
    return refuse('repertoire.unknownPosition');
  const played = play(fromKey, san);
  if (played === null) return refuse('repertoire.illegalMove');
  const held = graph.moves.some(
    (m) => same(m, fromKey, played.san) && m.variations.includes(variationId),
  );
  if (held) return ok(graph);
  const moves = new RepertoireMoves(graph.side, graph.moves);
  const put = moves.put(played, variationId);
  if (!put.ok) return put;
  const value = { ...graph, moves: moves.list() };
  return ok(renamedByMoves(value, variationId));
}

/**
 * Takes `san` from `fromKey` out of a variation, with every move of the variation
 * that only it reached. A move still reachable another way (a transposition)
 * or used by another variation stays (`withoutMove`). The variation's name
 * follows its moves (R-104, `renamedByMoves`).
 */
export function removeMove(
  graph: RepertoireGraph,
  variationId: string,
  fromKey: string,
  san: string,
): EditResult {
  const variation = variationOf(graph, variationId);
  if (variation === undefined) return refuse('repertoire.unknownVariation');
  const value = withoutMove(graph, variation, fromKey, san);
  return ok(renamedByMoves(value, variationId));
}

/** Replaces the arrows and circles on one move of a variation. */
export function setMarks(
  graph: RepertoireGraph,
  variationId: string,
  at: { readonly from: string; readonly san: string },
  { arrows, circles }: Marks,
): EditResult {
  const variation = variationOf(graph, variationId);
  if (variation === undefined) return refuse('repertoire.unknownVariation');
  const target = graph.moves.find(
    (m) => same(m, at.from, at.san) && m.variations.includes(variationId),
  );
  if (target === undefined) return refuse('repertoire.unknownMove');
  const moves = graph.moves.map((m) =>
    m === target ? { ...m, arrows, circles } : m,
  );
  return ok({ ...graph, moves });
}

/**
 * Sets the comment of a move (R-102), in the form PGN carries
 * (`normalizeComment`, R-105); blank text removes it. The comment belongs to
 * the move, so every variation holding the move shows it.
 */
export function editComment(
  graph: RepertoireGraph,
  key: string,
  text: string,
): EditResult {
  const target = graph.moves.find((m) => moveKey(m.from, m.san) === key);
  if (target === undefined) return refuse('repertoire.unknownMove');
  const comment = normalizeComment(text);
  const moves = graph.moves.map((m) => (m === target ? { ...m, comment } : m));
  return ok({ ...graph, moves });
}

/**
 * Removes a variation and every move only it used. A move another variation
 * holds stays; that variation's moves are still reachable from its own root.
 */
export function removeVariation(
  graph: RepertoireGraph,
  variationId: string,
): EditResult {
  if (variationOf(graph, variationId) === undefined)
    return refuse('repertoire.unknownVariation');
  const moves = graph.moves
    .map((m) => withoutVariation(m, variationId))
    .filter((m) => m.variations.length > 0);
  const variations = graph.variations.filter((c) => c.id !== variationId);
  return ok({ ...graph, variations, moves });
}

/**
 * Adds an empty variation starting at `rootKey`, numbered "Variation N" until
 * its moves classify (R-104).
 */
export function addVariation(
  graph: RepertoireGraph,
  rootKey: string,
): { readonly graph: RepertoireGraph; readonly variationId: string } {
  const variationId = nextVariationId(graph.variations);
  const variation: Variation = {
    id: variationId,
    rootKey,
    intro: null,
    nameSource: {
      kind: 'index',
      number: nextVariationNumber(graph.variations),
    },
  };
  const variations = [...graph.variations, variation];
  return { graph: { ...graph, variations }, variationId };
}

/** Names a variation as its owner typed it; the domain checked the name. */
export function renameVariation(
  graph: RepertoireGraph,
  variationId: string,
  name: string,
): EditResult {
  if (variationOf(graph, variationId) === undefined)
    return refuse('repertoire.unknownVariation');
  const variations = graph.variations.map((c): Variation =>
    c.id === variationId ? { ...c, nameSource: { kind: 'custom', name } } : c,
  );
  return ok({ ...graph, variations });
}

/**
 * Adds the first move of a repertoire without variations: it starts variation
 * one from the standard start and adds the move to it in the same edit, so
 * it is saved once (R-111). A repertoire that has variations takes a move only
 * into one of them.
 */
export function addFirstMove(
  graph: RepertoireGraph,
  fromKey: string,
  san: string,
): EditResult {
  if (graph.variations.length > 0) return refuse('repertoire.unknownVariation');
  const started = addVariation(graph, START_KEY);
  return addMove(started.graph, started.variationId, fromKey, san);
}

/** One builder edit; the caller parsed it at its edge. */
export type EditOp =
  | {
      readonly kind: 'addMove';
      /** Null for the first move of a repertoire without variations (R-111). */
      readonly variationId: string | null;
      readonly from: string;
      readonly san: string;
    }
  | {
      readonly kind: 'removeMove';
      readonly variationId: string;
      readonly from: string;
      readonly san: string;
    }
  | {
      readonly kind: 'setMarks';
      readonly variationId: string;
      readonly from: string;
      readonly san: string;
      readonly marks: Marks;
    }
  | {
      readonly kind: 'editComment';
      readonly moveKey: string;
      readonly comment: string;
    }
  | { readonly kind: 'addVariation' }
  | {
      readonly kind: 'renameVariation';
      readonly variationId: string;
      readonly name: string;
    }
  | { readonly kind: 'removeVariation'; readonly variationId: string };

/** A move edit's target: into its variation, or as the first move (R-111). */
const addTo = (
  graph: RepertoireGraph,
  op: Extract<EditOp, { kind: 'addMove' }>,
): EditResult =>
  op.variationId === null
    ? addFirstMove(graph, op.from, op.san)
    : addMove(graph, op.variationId, op.from, op.san);

/** Applies one builder edit with the function that decides it. */
export function applyEdit(graph: RepertoireGraph, op: EditOp): EditResult {
  switch (op.kind) {
    case 'addMove':
      return addTo(graph, op);
    case 'removeMove':
      return removeMove(graph, op.variationId, op.from, op.san);
    case 'setMarks':
      return setMarks(graph, op.variationId, op, op.marks);
    case 'editComment':
      return editComment(graph, op.moveKey, op.comment);
    case 'addVariation':
      return ok(addVariation(graph, START_KEY).graph);
    case 'renameVariation':
      return renameVariation(graph, op.variationId, op.name);
    case 'removeVariation':
      return removeVariation(graph, op.variationId);
  }
}
