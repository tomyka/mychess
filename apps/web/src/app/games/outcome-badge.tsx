import type { PlayerOutcome } from '@mychess/domain';
import type { JSX } from 'react';

/** Every badge has a border, so the outlined ones are no taller. */
const BADGE =
  'rounded-pill border border-transparent px-2 py-0.5 text-sm font-semibold';

/**
 * A game's result. A draw is a neutral pill, filled as Won and Lost are
 * tinted (ux-designer, #381 part 6 sign-off). An unknown result stays
 * outlined and dashed: it is not a result.
 */
const OUTCOME_BADGE: Record<PlayerOutcome, string> = {
  win: `${BADGE} bg-success-subtle text-success`,
  draw: `${BADGE} bg-sunken text-fg-muted`,
  loss: `${BADGE} bg-error-subtle text-error`,
  unknown: `${BADGE} border-dashed border-border-strong text-fg-muted`,
};

/** The result pill of a game list row; the caller's namespace words it. */
export function OutcomeBadge({
  outcome,
  label,
}: {
  readonly outcome: PlayerOutcome;
  readonly label: string;
}): JSX.Element {
  return (
    <span className={OUTCOME_BADGE[outcome]} data-outcome={outcome}>
      {label}
    </span>
  );
}
