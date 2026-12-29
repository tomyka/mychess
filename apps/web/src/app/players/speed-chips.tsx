'use client';

import type { GameSpeed, Side } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { SIDE_SWATCH } from '../games/side-swatch';
import type { DrillLevel } from './use-drill';

/** A chip: a 44px pill; the pressed one filled with the text colour. */
const CHIP =
  'inline-flex min-h-touch items-center rounded-pill border border-border bg-surface px-4 text-sm font-semibold text-fg-muted aria-pressed:border-fg aria-pressed:bg-fg aria-pressed:text-bg forced-colors:aria-pressed:border-[Highlight]';

/**
 * The speed filter over the games found (R-313, R-328): All speeds, then
 * each speed of the games, as toggle buttons. It narrows every level of
 * the drill-down and the prep rows.
 */
export function SpeedChips({
  speeds,
  value,
  onChange,
}: {
  readonly speeds: readonly GameSpeed[];
  readonly value: GameSpeed | null;
  readonly onChange: (speed: GameSpeed | null) => void;
}): JSX.Element {
  const t = useTranslations();
  const chips: readonly (GameSpeed | null)[] = [null, ...speeds];
  const label = useSpeedLabel();
  return (
    <div
      role="group"
      aria-label={t('games.filters.speed')}
      className="flex flex-wrap gap-2"
    >
      {chips.map((speed) => (
        <button
          key={speed ?? ''}
          type="button"
          aria-pressed={speed === value}
          onClick={() => {
            onChange(speed);
          }}
          className={CHIP}
        >
          {label(speed)}
        </button>
      ))}
    </div>
  );
}

/** A speed's name, or "All speeds" for none. */
function useSpeedLabel(): (speed: GameSpeed | null) => string {
  const t = useTranslations();
  return (speed) =>
    speed === null ? t('fide.speedAll') : t(`games.speed.${speed}`);
}

/**
 * The colour and speed shown, for a phone's deeper levels, where the
 * colour switch and the speed filter are out of view (R-328); nothing on
 * the openings level, which shows both.
 */
export function ShownFor({
  level,
  colour,
  speed,
}: {
  readonly level: DrillLevel;
  readonly colour: Side;
  readonly speed: GameSpeed | null;
}): JSX.Element | null {
  const t = useTranslations('fide');
  const label = useSpeedLabel();
  if (level === 'openings') return null;
  return (
    <p className="flex items-center gap-2 text-sm font-semibold text-fg-muted lg:hidden">
      <span aria-hidden="true" className={SIDE_SWATCH[colour]} />
      {t('shownFor', { colour: t(`colour.${colour}`), speed: label(speed) })}
    </p>
  );
}
