'use client';

import { isPlayerMove, numberedMoveText } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { MoveGlyphs, MoveSan } from './move-glyphs';
import type { ListContext } from './move-list-context';
import { MARK_LOOK, type MoveMark } from './move-marks';
import { pathId, type MoveToken } from './move-rows';
import { revealInScroller } from './reveal-in-scroller';

/**
 * The chip's accessible name: number and SAN, then what the move carries,
 * in the order its glyphs are drawn.
 */
function useChipLabel(text: string, marks: readonly MoveMark[]): string {
  const t = useTranslations('repertoires.moves');
  return [text, ...marks.map((mark) => t(MARK_LOOK[mark].word))].join(', ');
}

/** A transposing chip's hover title, what its two-arrow mark means; none otherwise. */
function useTransposesHint(transposes: boolean): string | undefined {
  const t = useTranslations('repertoires.moves');
  return transposes ? t('transposesHint') : undefined;
}

/**
 * A chip's size, weight and tone: the main line in full, a sideline
 * block smaller and muted with the player's moves a step stronger (R-260);
 * the current move on the accent.
 */
function chipLook(
  playerMove: boolean,
  current: boolean,
  inSidelineBlock: boolean,
): string {
  const size = inSidelineBlock ? 'text-sm' : 'text-base';
  const weight = playerMove ? 'font-semibold' : '';
  if (current) return `${size} ${weight} bg-accent text-accent-fg`;
  if (!inSidelineBlock) return `${size} ${weight} text-fg`;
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
  const parts = context.numbering.parts(token.ply, move);
  const isCurrent = pathId(token.path) === pathId(context.path);
  const marks = context.marksOf(token);
  const label = useChipLabel(numberedMoveText(parts), marks);
  const hint = useTransposesHint(token.transposes);
  useEffect(() => {
    const chip = ref.current;
    if (isCurrent && chip !== null) revealInScroller(chip);
  }, [isCurrent]);
  const playerMove = isPlayerMove(context.graph, move);
  const look = chipLook(playerMove, isCurrent, context.inSidelineBlock);
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={hint}
      aria-current={isCurrent ? 'true' : undefined}
      data-side={playerMove ? 'own' : 'theirs'}
      onClick={() => {
        context.onGoto(token.path);
      }}
      className={`inline-flex min-h-touch min-w-touch items-center justify-center gap-1 rounded-control px-2 tabular-nums lg:min-h-7 lg:min-w-0 lg:px-1.5 ${look}`}
    >
      <MoveSan parts={parts} muted={!isCurrent} />
      <MoveGlyphs marks={marks} />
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
  const { numbering } = context;
  // White's moves always show their number; Black's only when `numbered`.
  const showNumber = token.numbered || numbering.isWhite(token.ply);
  // The number, its move and a badge after it wrap as one, so "6." never
  // ends a line alone and "+1" never starts one.
  return (
    <span className="inline-flex items-center gap-x-1 whitespace-nowrap lg:gap-x-0.5">
      {showNumber ? (
        <span
          aria-hidden="true"
          className="text-fg-muted tabular-nums"
          data-move-number=""
        >
          {numbering.number(token.ply)}
        </span>
      ) : null}
      <MoveChip token={token} context={context} />
      {children}
    </span>
  );
}
