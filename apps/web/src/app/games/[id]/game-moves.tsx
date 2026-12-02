'use client';

import type { GamePosition, MoveLabel, Score } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type JSX } from 'react';
import { revealInScroller } from '../../repertoire-view/reveal-in-scroller';
import { evalText } from './eval-text';

/** What the analysis says about a ply's move, when it is analysed. */
export interface MoveMark {
  readonly score: Score;
  readonly label: MoveLabel | null;
}

const GLYPH: Record<MoveLabel, string> = {
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};

const LABEL_CLASS: Record<MoveLabel, string> = {
  inaccuracy: 'text-inaccuracy',
  mistake: 'text-mistake',
  blunder: 'text-blunder',
};

/** The score as the list shows it; none once the game is decided (the mate). */
function shownScore(score: Score): string | null {
  return score.kind === 'won' ? null : evalText(score);
}

/** The label and the score in words ("Blunder, +2.5"), if there is either. */
function useSpokenMark(mark: MoveMark | undefined): string | null {
  const t = useTranslations('games.game');
  if (mark === undefined) return null;
  const label = mark.label === null ? null : t(`label.${mark.label}`);
  const score =
    mark.score.kind === 'mate'
      ? t('mateIn', {
          side: mark.score.moves < 0 ? 'black' : 'white',
          moves: Math.abs(mark.score.moves),
        })
      : shownScore(mark.score);
  if (label !== null && score !== null)
    return t('markSr.both', { label, eval: score });
  if (label !== null) return t('markSr.label', { label });
  if (score !== null) return t('markSr.eval', { eval: score });
  return null;
}

/**
 * The move's name for assistive technology when it is marked: "e5,
 * Blunder, +2.5". Undefined leaves the name to the visible text.
 */
function useMoveName(
  text: string,
  mark: MoveMark | undefined,
): string | undefined {
  const t = useTranslations('games.game');
  const spoken = useSpokenMark(mark);
  return spoken === null
    ? undefined
    : t('markedMove', { move: text, mark: spoken });
}

/**
 * The move's label glyph and evaluation; on the current move, its colours.
 * The button's name says them in words instead (`useMoveName`).
 */
function Mark({
  mark,
  current,
}: {
  readonly mark: MoveMark;
  readonly current: boolean;
}): JSX.Element {
  const shown = shownScore(mark.score);
  return (
    <>
      {mark.label !== null && (
        <span
          aria-hidden="true"
          className={`font-semibold ${current ? '' : LABEL_CLASS[mark.label]}`}
        >
          {GLYPH[mark.label]}
        </span>
      )}
      {shown !== null && (
        <span
          aria-hidden="true"
          className={`ms-1 text-xs ${current ? '' : 'text-fg-muted'}`}
        >
          {shown}
        </span>
      )}
    </>
  );
}

/**
 * A move as the list writes it: White's with its number ("1. e4"), Black's
 * alone. `ply` counts from 1, the first move.
 */
export function moveText(ply: number, san: string): string {
  return ply % 2 === 1 ? `${String(Math.ceil(ply / 2))}. ${san}` : san;
}

function MoveButton({
  ply,
  san,
  current,
  mark,
  onGoto,
}: {
  readonly ply: number;
  readonly san: string;
  readonly current: boolean;
  readonly mark: MoveMark | undefined;
  readonly onGoto: (ply: number) => void;
}): JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  const text = moveText(ply, san);
  const name = useMoveName(text, mark);
  useEffect(() => {
    const button = ref.current;
    if (current && button !== null) revealInScroller(button);
  }, [current]);
  return (
    <button
      ref={ref}
      type="button"
      aria-label={name}
      aria-current={current ? 'true' : undefined}
      onClick={() => {
        onGoto(ply);
      }}
      className={`inline-flex min-h-touch min-w-touch items-center justify-center rounded-control px-2 tabular-nums lg:min-h-7 lg:min-w-0 lg:px-1.5 ${
        current ? 'bg-accent font-semibold text-accent-fg' : 'text-fg'
      }`}
    >
      {text}
      {mark !== undefined && <Mark mark={mark} current={current} />}
    </button>
  );
}

/**
 * The game's moves in order; a press jumps to that move. The current one
 * is marked and kept in view of the list's own scroll.
 */
export function GameMoves({
  positions,
  ply,
  marks,
  onGoto,
}: {
  readonly positions: readonly GamePosition[];
  readonly ply: number;
  readonly marks?: readonly (MoveMark | undefined)[];
  readonly onGoto: (ply: number) => void;
}): JSX.Element {
  const t = useTranslations('games.game');
  return (
    <ol
      aria-label={t('moves')}
      className="flex flex-wrap content-start gap-x-1 lg:max-h-[32rem] lg:overflow-y-auto"
    >
      {positions.map((position, index) =>
        position.san === null ? null : (
          <li key={position.fen + String(index)}>
            <MoveButton
              ply={index}
              san={position.san}
              current={index === ply}
              mark={marks?.[index]}
              onGoto={onGoto}
            />
          </li>
        ),
      )}
    </ol>
  );
}
