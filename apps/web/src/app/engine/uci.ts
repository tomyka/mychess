import type { MoverScore } from '@mychess/chess';

const SCORE = /\bscore (cp|mate) (-?\d+)(?: (lowerbound|upperbound))?/;
const PV = /\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]? ?)+)$/;

/** An `info` line's score (from the side to move) and line; null for any other. */
export function parseInfo(
  line: string,
): { readonly score: MoverScore; readonly pv: readonly string[] } | null {
  if (!line.startsWith('info ')) return null;
  const score = SCORE.exec(line);
  const pv = PV.exec(line);
  if (score === null || pv === null || score[3] !== undefined) return null;
  const value = Number(score[2]);
  return {
    score:
      score[1] === 'cp'
        ? { kind: 'cp', cp: value }
        : { kind: 'mate', moves: value },
    pv: (pv[1] ?? '').trim().split(' '),
  };
}

/**
 * A `bestmove` line's move, null for `(none)` (no legal move), undefined
 * for any other line.
 */
export function parseBestMove(line: string): string | null | undefined {
  if (!line.startsWith('bestmove ')) return undefined;
  const move = line.split(' ')[1] ?? '(none)';
  return move === '(none)' ? null : move;
}
