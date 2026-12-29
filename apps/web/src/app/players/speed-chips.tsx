'use client';

import type { GameSpeed } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';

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
          {speed === null ? t('fide.speedAll') : t(`games.speed.${speed}`)}
        </button>
      ))}
    </div>
  );
}
