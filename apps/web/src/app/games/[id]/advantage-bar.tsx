import { advantageFill, type Score } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { evalText } from './eval-text';

/**
 * The advantage bar (spec: live advantage bar): a vertical bar the height
 * of the board, White's share filled from White's end, which is the bottom
 * when the board is shown from White's side. Its length is the win chance,
 * not centipawns, so it does not saturate. The number sits at the end of
 * the side that is ahead. Until the position on screen is evaluated the
 * bar is half filled with no number and says it is busy.
 */
export function AdvantageBar({
  score,
  orientation,
}: {
  readonly score: Score | undefined;
  readonly orientation: 'white' | 'black';
}): JSX.Element {
  const t = useTranslations('games.game.bar');
  const fill = score === undefined ? 50 : advantageFill(score);
  const whiteAtBottom = orientation === 'white';
  const whiteAhead = fill >= 50;
  // The number goes to White's end when White is ahead, else to Black's.
  const numberAtBottom = whiteAhead === whiteAtBottom;
  const text = score === undefined ? null : evalText(score);
  return (
    <div
      role="img"
      aria-busy={score === undefined}
      aria-label={
        score === undefined ? t('waiting') : t('label', { eval: text ?? '' })
      }
      data-testid="advantage-bar"
      className="relative w-6 shrink-0 self-stretch overflow-hidden rounded-control border border-border-strong bg-eval-black"
    >
      <div
        data-testid="advantage-fill"
        className={`absolute inset-x-0 bg-eval-white transition-[height] duration-300 motion-reduce:transition-none ${whiteAtBottom ? 'bottom-0' : 'top-0'}`}
        style={{ height: `${String(fill)}%` }}
      />
      {text !== null && (
        <span
          aria-hidden="true"
          className={`absolute inset-x-0 text-center text-[10px] font-semibold leading-4 ${numberAtBottom ? 'bottom-0' : 'top-0'} ${whiteAhead ? 'text-eval-black' : 'text-eval-white'}`}
        >
          {text}
        </span>
      )}
    </div>
  );
}
