// A game's speed as an icon (R-312, #495): an original monochrome line
// drawing per speed (bullet, lightning, stopwatch, hourglass, sun, question
// mark), named by the speed so it is both the tooltip and the accessible name.
// Shared by My games and the Players page's found games (R-313).
import type { GameSpeed } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';

/** Each speed's path, on a 24 x 24 grid, drawn as a 2px stroke. */
export const SPEED_ICON: Readonly<Record<GameSpeed, string>> = {
  bullet: 'M3 12h3M2 8.5h4M2 15.5h4M9 9h7.5a3 3 0 0 1 0 6H9z',
  blitz: 'M13 2 5 13.5h6L10 22l8-11.5h-6z',
  rapid:
    'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2.5M10 2h4M19 5.5l1.5-1.5',
  classical:
    'M6 2h12M6 22h12M7 2c0 5 10 5 10 10S7 17 7 22M17 2c0 5-10 5-10 10s10 5 10 10',
  correspondence:
    'M12 4V2M12 22v-2M4 12H2M22 12h-2M6.3 6.3 4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z',
  unknown:
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6M12 17h.01',
};

/** The speed's icon, 18px in the muted text colour, named by the speed. */
export function SpeedIcon({
  speed,
}: {
  readonly speed: GameSpeed;
}): JSX.Element {
  const t = useTranslations('games.speed');
  const name = t(speed);
  return (
    <svg
      role="img"
      aria-label={name}
      viewBox="0 0 24 24"
      className="size-4.5 shrink-0 text-fg-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <title>{name}</title>
      <path d={SPEED_ICON[speed]} />
    </svg>
  );
}
