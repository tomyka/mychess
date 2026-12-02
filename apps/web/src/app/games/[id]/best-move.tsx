'use client';

import type { DrawShape } from '@lichess-org/chessground/draw';
import type { MoveAnalysis } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { isKey } from '../../board/squares';
import { evalText } from './eval-text';
import { numberedLine } from './numbered-line';

/** The arrow of the better move for the move after `ply`, if it was labelled. */
export function bestArrow(next: MoveAnalysis | undefined): DrawShape[] {
  const best = next?.best ?? null;
  if (best === null || !isKey(best.from) || !isKey(best.to)) return [];
  return [{ orig: best.from, dest: best.to, brush: 'green' }];
}

/** Plies of the better line shown before it is cut. */
const LINE_PLIES = 6;

/**
 * "3... Nf6: Blunder. Best was 3... g6 (-0.4): 3... g6 4. Qf3 …" for the
 * move after `ply` (R-286), numbered as the move list (R-268); `san` is
 * that move's SAN.
 */
export function BestMoveLine({
  ply,
  san,
  next,
}: {
  readonly ply: number;
  readonly san: string | null;
  readonly next: MoveAnalysis | undefined;
}): JSX.Element | null {
  const t = useTranslations('games.game');
  const label = next?.label ?? null;
  const best = next?.best ?? null;
  if (label === null || best === null || san === null) return null;
  return (
    <p className="text-fg-muted">
      {t('best', {
        move: numberedLine(ply + 1, [san], 1),
        label: t(`label.${label}`),
        best: numberedLine(ply + 1, best.san.slice(0, 1), 1),
        eval: evalText(best.score),
        line: numberedLine(ply + 1, best.san, LINE_PLIES),
      })}
    </p>
  );
}
