// A review's Hint (R-311): a quiet text button with a lightbulb, so it
// never competes with the board. Muted text, no border or fill, the 44px
// target; pulled left by its padding so the bulb lines up with the panel's
// text. Once used it carries aria-disabled (buttons.ts): half faded, still
// focusable, its click guarded by the drill.
import type { JSX } from 'react';
import { Icon } from '../line-icon';

/** A lightbulb: its glass, its base and two lines of thread. */
const BULB_ICON =
  'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3Z';

const HINT_BUTTON =
  '-ml-2 inline-flex min-h-touch items-center gap-2 rounded-control px-2 text-base font-medium text-fg-muted hover:text-fg aria-disabled:cursor-not-allowed aria-disabled:opacity-50';

export function HintButton({
  label,
  available,
  onHint,
}: {
  readonly label: string;
  /** Whether a hint can be given now; otherwise aria-disabled. */
  readonly available: boolean;
  readonly onHint: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onHint}
      aria-disabled={!available}
      className={HINT_BUTTON}
    >
      <Icon path={BULB_ICON} />
      {label}
    </button>
  );
}
