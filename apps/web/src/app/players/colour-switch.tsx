'use client';

import { SIDES, type Side } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { SIDE_SWATCH } from '../games/side-swatch';

/** A toggle: the whole card is the target; the pressed one edged in accent on the surface. */
const TOGGLE =
  'flex min-h-touch flex-1 items-center gap-3 rounded-card border-2 px-4 py-3 text-left aria-pressed:border-accent aria-pressed:bg-surface aria-pressed:shadow-card border-transparent bg-sunken forced-colors:aria-pressed:border-[Highlight]';

/**
 * The colour the opponent had (R-328, level 1): "They had White" and "They
 * had Black", each with its game count and the Player's side it is for.
 * It is also the Player's side for prep (R-326).
 */
export function ColourSwitch({
  colour,
  counts,
  onChange,
}: {
  readonly colour: Side;
  readonly counts: Readonly<Record<Side, number>>;
  readonly onChange: (colour: Side) => void;
}): JSX.Element {
  const t = useTranslations('fide');
  return (
    <div
      role="group"
      aria-label={t('colours')}
      className="grid gap-2 sm:grid-cols-2 lg:gap-3"
    >
      {SIDES.map((choice) => (
        <button
          key={choice}
          type="button"
          aria-pressed={choice === colour}
          onClick={() => {
            onChange(choice);
          }}
          className={TOGGLE}
        >
          <span aria-hidden="true" className={SIDE_SWATCH[choice]} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-bold">{t(`colour.${choice}`)}</span>
            <span className="text-sm text-fg-muted">
              {t(`colourFor.${choice}`)}
            </span>
          </span>
          <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">
            {t('colourCount', { count: counts[choice] })}
          </span>
        </button>
      ))}
    </div>
  );
}
