import type { Score } from '@mychess/chess';

/** A score as Lichess writes it, from White's side (R-287). */
export function evalText(score: Score): string {
  if (score.kind === 'mate') return `#${String(score.moves)}`;
  if (score.kind === 'won') return score.winner === 'white' ? '1-0' : '0-1';
  const pawns = (score.cp / 100).toFixed(1);
  if (score.cp > 0) return `+${pawns}`;
  return pawns === '-0.0' ? '0.0' : pawns;
}
