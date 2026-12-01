/**
 * PGN export of a repertoire: one game per variation, which `importPgn` reads
 * back into the same moves, marks and sidelines.
 */
import { fenOf, START_KEY } from '../position-key';
import type {
  Variation,
  RepertoireGraph,
  RepertoireMove,
} from '../repertoire/graph';
import { numbering, START_NUMBERING } from '../repertoire/notation';
import {
  variationWalks,
  type VariationWalk,
  type WalkedMove,
} from '../repertoire/walk';

function variationName(variation: Variation): string {
  const source = variation.nameSource;
  switch (source.kind) {
    case 'custom':
    case 'header':
      return source.name;
    case 'eco':
      return source.eco;
    case 'index':
      return `Variation ${String(source.number)}`;
  }
}

const tagValue = (value: string): string => value.replace(/[\\"]/g, '\\$&');

/**
 * What a repertoire's variations are called in its export, built from the
 * repertoire (names are derived from it, R-216).
 */
export type VariationTitles = (
  graph: RepertoireGraph,
) => (variation: Variation) => string;

/** Each variation called by its name source itself: export's default titles. */
export const sourceVariationTitles: VariationTitles = () => variationName;

/** Options of `exportPgn`. */
export interface ExportOptions {
  /** How export names each variation's game; the default is the name source itself. */
  readonly title?: VariationTitles;
}

type Title = (variation: Variation) => string;

function headers(variation: Variation, title: Title): string[] {
  const setUp =
    variation.rootKey === START_KEY
      ? []
      : ['[SetUp "1"]', `[FEN "${fenOf(variation.rootKey)}"]`];
  return [`[Event "${tagValue(title(variation))}"]`, ...setUp, '[Result "*"]'];
}

/** A brace comment; a `}` inside would end it early, so it is dropped. */
const comment = (text: string): string => `{ ${text.replace(/\}/g, '')} }`;

/** A move's comment and marks as one brace comment, or nothing. */
function annotation(move: RepertoireMove): string[] {
  const { arrows, circles } = move;
  const parts = [
    ...(move.comment === null ? [] : [move.comment]),
    ...(arrows.length > 0
      ? [`[%cal ${arrows.map((a) => a.color + a.from + a.to).join(',')}]`]
      : []),
    ...(circles.length > 0
      ? [`[%csl ${circles.map((c) => c.color + c.square).join(',')}]`]
      : []),
  ];
  return parts.length > 0 ? [comment(parts.join(' '))] : [];
}

/**
 * A move with its number and its NAGs as `$n` (R-175): the number always
 * before a White move, and before a Black move when `numbered` (the start
 * of a line, or after a sideline). `ply` counts half-moves from White's
 * first move.
 */
function moveText(
  move: RepertoireMove,
  ply: number,
  numbered: boolean,
): string[] {
  const san =
    START_NUMBERING.isWhite(ply) || numbered
      ? `${START_NUMBERING.number(ply)} ${move.san}`
      : move.san;
  const nags = move.nags.map((nag) => `$${String(nag)}`);
  return [san, ...nags, ...annotation(move)];
}

/**
 * The movetext of `walked` at `ply`: the first move continues the line, the
 * others become sidelines. The variation walk takes each move once and ends a
 * line at a position it already walked (a transposition or a repetition), and
 * it walks the main continuation before the sidelines, so a sideline that
 * transposes into the main line ends there rather than cutting it short.
 */
function continuation(
  walked: readonly WalkedMove[],
  ply: number,
  numbered: boolean,
): string[] {
  const [main, ...others] = walked;
  if (main === undefined) return [];
  const sidelines = others.map((alternative) => {
    const line = [
      ...moveText(alternative.move, ply, true),
      ...continuation(alternative.next, ply + 1, false),
    ];
    return `(${line.join(' ')})`;
  });
  return [
    ...moveText(main.move, ply, numbered),
    ...sidelines,
    ...continuation(main.next, ply + 1, others.length > 0),
  ];
}

function game(walk: VariationWalk, variation: Variation, title: Title): string {
  // Numbering starts at move 1: a position key has no move counters, so the
  // variation's FEN tag (`fenOf`) says move 1 too, and a root with Black to
  // move starts at Black's half of it.
  const movetext = [
    ...(variation.intro === null ? [] : [comment(variation.intro)]),
    ...continuation(walk.tree(), numbering(variation.rootKey).firstPly, true),
    '*',
  ];
  return [...headers(variation, title), '', movetext.join(' ')].join('\n');
}

/**
 * Writes a repertoire as PGN: one game per variation, named by an `Event`
 * tag, with a `FEN` tag when the variation does not start from the initial
 * position, its intro before the first move, each move's NAGs as `$n`, its
 * comment and its arrows and circles (`[%cal]` / `[%csl]`) in one brace comment, and
 * alternatives as sidelines. `options.title` names each game; by default
 * the variation's name source itself.
 */
export function exportPgn(
  graph: RepertoireGraph,
  options: ExportOptions = {},
): string {
  const walks = variationWalks(graph);
  const title = (options.title ?? sourceVariationTitles)(graph);
  return graph.variations
    .map((variation) => game(walks(variation.id), variation, title))
    .join('\n\n');
}
