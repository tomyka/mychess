'use client';

import {
  annotatedSan,
  isPlayerMove,
  isWhitePly,
  moveKey,
  moveNumber,
  sanParts,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import {
  MoveGlyphs,
  MoveSan,
  type ChipGlyphs,
  type NoteMark,
} from './move-glyphs';
import type { ListContext } from './move-list-context';
import { pathId, type MoveToken } from './move-rows';
import { revealInScroller } from './reveal-in-scroller';

/** What each mark means, as the chip's name says it. */
const MARK_WORD = {
  personal: 'hasNote',
  coach: 'hasCoachNote',
  kept: 'hasKeptCoachNote',
} as const;

/** The chip's accessible name: number and SAN, then what the move carries. */
function useChipLabel(text: string, glyphs: ChipGlyphs): string {
  const t = useTranslations('repertoires.moves');
  return [
    text,
    ...(glyphs.comment ? [t('hasComment')] : []),
    ...glyphs.marks.map((mark) => t(MARK_WORD[mark])),
    ...(glyphs.transposes ? [t('transposes')] : []),
  ].join(', ');
}

/** A transposing chip's hover title, what its two-arrow mark means; none otherwise. */
function useTransposesHint(transposes: boolean): string | undefined {
  const t = useTranslations('repertoires.moves');
  return transposes ? t('transposesHint') : undefined;
}

/** The marks of the move `key`: the viewer's own note, then a kept one. */
function marksOf(context: ListContext, key: string): NoteMark[] {
  return [
    ...(context.notedMoves[key] === undefined ? [] : [context.noteKind]),
    ...(context.keptNoteMoves.has(key) ? ['kept' as const] : []),
  ];
}

/**
 * A chip's size, weight and tone: the main line in full, a variation
 * block smaller and muted with the player's moves a step stronger (R-260);
 * the current move on the accent.
 */
function chipLook(
  playerMove: boolean,
  current: boolean,
  inVariationBlock: boolean,
): string {
  const size = inVariationBlock ? 'text-sm' : 'text-base';
  const weight = playerMove ? 'font-semibold' : '';
  if (current) return `${size} ${weight} bg-accent text-accent-fg`;
  if (!inVariationBlock) return `${size} ${weight} text-fg`;
  return `${size} ${weight} ${playerMove ? 'text-fg/80' : 'text-fg-muted'}`;
}

/**
 * A move's chip, named by its number and SAN: a touch target on a phone,
 * compact (28px) on a desktop, where the pointer is precise.
 */
function MoveChip({
  token,
  context,
}: {
  readonly token: MoveToken;
  readonly context: ListContext;
}): JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  const { move } = token;
  const number = moveNumber(token.ply, context.whiteFirst);
  const isCurrent = pathId(token.path) === pathId(context.path);
  const glyphs: ChipGlyphs = {
    comment: move.comment !== null,
    marks: marksOf(context, moveKey(move.from, move.san)),
    transposes: token.transposes,
  };
  const label = useChipLabel(
    `${number} ${annotatedSan(move.san, move.nags)}`,
    glyphs,
  );
  const hint = useTransposesHint(token.transposes);
  useEffect(() => {
    const chip = ref.current;
    if (isCurrent && chip !== null) revealInScroller(chip);
  }, [isCurrent]);
  const look = chipLook(
    isPlayerMove(context.graph, move),
    isCurrent,
    context.inVariationBlock,
  );
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={hint}
      aria-current={isCurrent ? 'true' : undefined}
      onClick={() => {
        context.onGoto(token.path);
      }}
      className={`inline-flex min-h-touch min-w-touch items-center justify-center gap-1 rounded-control px-2 tabular-nums lg:min-h-7 lg:min-w-0 lg:px-1.5 ${look}`}
    >
      <MoveSan parts={sanParts(move.san, move.nags)} muted={!isCurrent} />
      <MoveGlyphs glyphs={glyphs} />
    </button>
  );
}

/**
 * A move of the list, after its number where the line needs one, and
 * before what `children` writes right after it (a folded run's badge).
 */
export function InlineMove({
  token,
  context,
  children,
}: {
  readonly token: MoveToken;
  readonly context: ListContext;
  readonly children?: ReactNode;
}): JSX.Element {
  const number = moveNumber(token.ply, context.whiteFirst);
  // White's moves always show their number; Black's only when `numbered`.
  const showNumber =
    token.numbered || isWhitePly(token.ply, context.whiteFirst);
  // The number, its move and a badge after it wrap as one, so "6." never
  // ends a line alone and "+1" never starts one.
  return (
    <span className="inline-flex items-center gap-x-1 whitespace-nowrap lg:gap-x-0.5">
      {showNumber ? (
        <span aria-hidden="true" className="text-fg-muted tabular-nums">
          {number}
        </span>
      ) : null}
      <MoveChip token={token} context={context} />
      {children}
    </span>
  );
}
