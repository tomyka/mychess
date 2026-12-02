'use client';

import { winPercent, type Score } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';

const WIDTH = 100;
const HEIGHT = 30;
const MARKER_WIDTH = 0.4;

/** The marker's x, held inside the graph so it is never half cut at an edge. */
const markerX = (x: number): number =>
  Math.min(WIDTH - MARKER_WIDTH / 2, Math.max(MARKER_WIDTH / 2, x));

interface Point {
  readonly ply: number;
  readonly score: Score;
}

/** The analysed positions in runs of consecutive plies, each drawn as one line. */
function runsOf(scores: readonly (Score | undefined)[]): Point[][] {
  const runs: Point[][] = [];
  let current: Point[] = [];
  for (const [ply, score] of scores.entries()) {
    if (score !== undefined) {
      current.push({ ply, score });
      continue;
    }
    if (current.length > 0) runs.push(current);
    current = [];
  }
  if (current.length > 0) runs.push(current);
  return runs;
}

/**
 * White's win % over the game (R-286): White above the middle, Black
 * below. Each analysed position is a column the Player can press to go
 * there; a position not analysed yet leaves a gap (R-290: parts finish in
 * any order). `total` is the number of positions, so the graph grows in place.
 * The graph is a pointer shortcut; the move list stays the keyboard and
 * screen-reader way to jump, so the columns need no role of their own.
 */
export function EvalGraph({
  scores,
  total,
  ply,
  onGoto,
}: {
  readonly scores: readonly (Score | undefined)[];
  readonly total: number;
  readonly ply: number;
  readonly onGoto: (ply: number) => void;
}): JSX.Element {
  const t = useTranslations('games.game');
  const step = WIDTH / Math.max(1, total - 1);
  const y = (score: Score): number =>
    HEIGHT - (winPercent(score) / 100) * HEIGHT;
  return (
    <svg
      role="img"
      aria-label={t('graph')}
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
      preserveAspectRatio="none"
      className="h-20 w-full rounded-control bg-sunken"
    >
      <line
        x1={0}
        x2={WIDTH}
        y1={HEIGHT / 2}
        y2={HEIGHT / 2}
        className="stroke-border"
        strokeWidth={0.3}
      />
      {runsOf(scores).map((run, index) => (
        <polyline
          key={index}
          points={run
            .map((p) => `${String(p.ply * step)},${String(y(p.score))}`)
            .join(' ')}
          fill="none"
          className="stroke-fg"
          strokeWidth={0.6}
        />
      ))}
      <line
        x1={markerX(ply * step)}
        x2={markerX(ply * step)}
        y1={0}
        y2={HEIGHT}
        className="stroke-accent"
        strokeWidth={MARKER_WIDTH}
      />
      <Columns
        plies={scores.flatMap((s, i) => (s === undefined ? [] : [i]))}
        step={step}
        onGoto={onGoto}
      />
    </svg>
  );
}

/** One transparent column per analysed position, pressed to go there. */
function Columns({
  plies,
  step,
  onGoto,
}: {
  readonly plies: readonly number[];
  readonly step: number;
  readonly onGoto: (ply: number) => void;
}): JSX.Element {
  return (
    <>
      {plies.map((ply) => (
        <rect
          key={ply}
          data-testid={`graph-ply-${String(ply)}`}
          x={ply * step - step / 2}
          y={0}
          width={step}
          height={HEIGHT}
          fill="transparent"
          onClick={() => {
            onGoto(ply);
          }}
        />
      ))}
    </>
  );
}
