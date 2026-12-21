'use client';

import type { Variation, VariationLearnState, Standing } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX, Ref } from 'react';
import {
  variationLabel,
  plainVariationLabel,
  type VariationNames,
} from '../../lib/variation-label';
import { SECONDARY_BUTTON } from '../buttons';
import { VariationRow, type VariationBuilder } from './variation-row';
import { useLearnNote, useTitleOf } from './learn-variation-button';

export type { VariationBuilder } from './variation-row';

export interface VariationListProps {
  readonly variations: readonly Variation[];
  /** The variation on the board, marked current. */
  readonly variationId: string | null;
  /** What titles the variations (decision 17, R-158). */
  readonly names: VariationNames;
  /** Opens a variation. */
  readonly onSelect: (variationId: string) => void;
  /** Builder mode: add, rename and delete variations. */
  readonly builder?: VariationBuilder | undefined;
  /** Each variation's standing by id, for a player who trains it (R-225). */
  readonly standings?: Readonly<Record<string, Standing>> | undefined;
  /**
   * Each variation's Learn variation state by id, as the server answered it,
   * for a player who may train it now (R-270, R-275).
   */
  readonly learnStates?:
    Readonly<Record<string, VariationLearnState>> | undefined;
  /**
   * Each variation's Practice link (R-320), null for one with no tracked
   * move; absent for a viewer who may not train it now.
   */
  readonly practiceHref?: ((variationId: string) => string | null) | undefined;
  /**
   * Each variation's Test yourself link (R-321), null for one with no own
   * move; absent for a viewer who may not train it now.
   */
  readonly selfTestHref?: ((variationId: string) => string | null) | undefined;
  /** The list, for focus to return to a row on the way back from a variation. */
  readonly listRef?: Ref<HTMLUListElement> | undefined;
}

/**
 * The variation list the repertoire page opens on (R-275): every variation as
 * a row with its title in full (R-158), its progress (R-225) and, while it
 * may be trained, the variation in progress and the variation to finish
 * first on a refused one (R-270); always open; a row opens its variation. No scroller of its own:
 * the panel scrolls. In builder mode each row renames in place and
 * deletes after a confirmation, and Add variation ends the list.
 */
export function VariationList({
  variations,
  variationId,
  names,
  onSelect,
  builder,
  standings,
  learnStates,
  practiceHref,
  selfTestHref,
  listRef,
}: VariationListProps): JSX.Element | null {
  const t = useTranslations();
  const note = useLearnNote(useTitleOf(variations, names));
  if (variations.length === 0) return null;
  const title = variationLabel(t, names, variations);
  const name = plainVariationLabel(t, names);
  return (
    <div className="flex flex-col gap-2">
      <ul
        ref={listRef}
        aria-label={t('repertoires.variations.title')}
        className="flex flex-col divide-y divide-border"
      >
        {variations.map((c) => (
          <li key={c.id}>
            <VariationRow
              variation={c}
              current={c.id === variationId}
              title={title(c)}
              name={name(c)}
              onChoose={onSelect}
              builder={builder}
              standing={standings?.[c.id]}
              learnNote={note(learnStates?.[c.id])}
              practiceHref={practiceHref?.(c.id) ?? null}
              selfTestHref={selfTestHref?.(c.id) ?? null}
            />
          </li>
        ))}
      </ul>
      {builder === undefined ? null : (
        <button
          type="button"
          disabled={builder.disabled}
          onClick={() => {
            builder.onAdd();
          }}
          className={`${SECONDARY_BUTTON} self-start`}
        >
          {t('repertoires.variations.add')}
        </button>
      )}
    </div>
  );
}
