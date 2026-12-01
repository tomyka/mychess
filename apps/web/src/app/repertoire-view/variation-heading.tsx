'use client';

import type { Variation, Standing } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX, Ref } from 'react';
import { variationLabel, type VariationNames } from '../../lib/variation-label';
import { BACK_ICON, Icon } from '../line-icon';
import { TEXT_LINK } from '../settings/styles';
import { StandingLine } from '../standing-line';

/**
 * The open variation's head (R-275): "All variations" back to the list, then
 * "Ch 2/6 · <title>" wrapped in full, then its standing for a player who
 * trains it. The heading takes focus when the variation is opened from the
 * list (`headingRef`), so a keyboard or screen-reader user lands on it.
 */
export function VariationHeading({
  variations,
  variation,
  names,
  standing,
  onAll,
  headingRef,
}: {
  readonly variations: readonly Variation[];
  readonly variation: Variation;
  /** What titles the variations (decision 17, R-158). */
  readonly names: VariationNames;
  readonly standing: Standing | undefined;
  readonly onAll: () => void;
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
}): JSX.Element {
  const t = useTranslations();
  const index = variations.findIndex((c) => c.id === variation.id);
  return (
    <div className="flex flex-col gap-1">
      <button type="button" onClick={onAll} className={`${TEXT_LINK} gap-1`}>
        <Icon path={BACK_ICON} />
        {t('repertoires.variations.all')}
      </button>
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="break-words font-semibold focus:outline-none"
      >
        {t('repertoires.variations.line', {
          index: index + 1,
          count: variations.length,
          title: variationLabel(t, names, variations)(variation),
        })}
      </h2>
      {standing === undefined ? null : (
        <StandingLine standing={standing} due={standing.counts.due} />
      )}
    </div>
  );
}
