'use client';

import type { GamePosition } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type JSX } from 'react';
import { revealInScroller } from '../../repertoire-view/reveal-in-scroller';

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
  onGoto,
}: {
  readonly ply: number;
  readonly san: string;
  readonly current: boolean;
  readonly onGoto: (ply: number) => void;
}): JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const button = ref.current;
    if (current && button !== null) revealInScroller(button);
  }, [current]);
  return (
    <button
      ref={ref}
      type="button"
      aria-current={current ? 'true' : undefined}
      onClick={() => {
        onGoto(ply);
      }}
      className={`inline-flex min-h-touch min-w-touch items-center justify-center rounded-control px-2 tabular-nums lg:min-h-7 lg:min-w-0 lg:px-1.5 ${
        current ? 'bg-accent font-semibold text-accent-fg' : 'text-fg'
      }`}
    >
      {moveText(ply, san)}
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
  onGoto,
}: {
  readonly positions: readonly GamePosition[];
  readonly ply: number;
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
              onGoto={onGoto}
            />
          </li>
        ),
      )}
    </ol>
  );
}
