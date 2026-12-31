'use client';

import type {
  OpeningFamilyGroup,
  OpeningVariationGroup,
} from '@mychess/domain';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import type { SearchSnapshot } from '../../server/fide-search';
import type { PrepRow } from '../../server/prep';
import { hasPrepDetails, PrepDetails } from './prep-status';
import { isTicked } from './prep-ticks';
import type { PrepTicks } from './opening-list';
import {
  Chevron,
  DRILL_ROW,
  MostLikely,
  ScoreLine,
  ShareBar,
} from './share-parts';

type FoundGame = SearchSnapshot['games'][number];

/** One variation of the opening: the button that chooses it. */
function VariationRow({
  group,
  family,
  top,
  chosen,
  onChoose,
}: {
  readonly group: OpeningVariationGroup<FoundGame>;
  readonly family: string;
  readonly top: boolean;
  readonly chosen: boolean;
  readonly onChoose: () => void;
}): JSX.Element {
  const t = useTranslations('fide');
  const percent = Math.round(group.share * 100);
  return (
    <li>
      <button
        type="button"
        aria-pressed={chosen}
        onClick={onChoose}
        className={DRILL_ROW}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center gap-2">
            <span className="flex-1 font-semibold break-words">
              {group.variation ?? t('noVariation')}
            </span>
            {top ? <MostLikely /> : null}
          </span>
          <ShareBar share={group.share} />
          <span className="sr-only">
            {t('variationShare', { percent, family })}
          </span>
          <ScoreLine count={group.games.length} score={group.score} />
        </span>
        <Chevron />
      </button>
    </li>
  );
}

/** Under the variations: what the Player's repertoire says of the opening, if anything, and (on a phone) its box. */
function RepertoireHere({
  row,
  prep,
}: {
  readonly row: PrepRow;
  readonly prep: PrepTicks;
}): JSX.Element | null {
  const t = useTranslations('fide.prep');
  const { family } = row;
  const says = hasPrepDetails(row);
  if (!says && family === null) return null;
  // With nothing to say, only the phone's tick is left: a desktop ticks on the opening row.
  return (
    <div
      className={`mt-auto flex flex-col gap-1 border-t border-border pt-3 ${says ? '' : 'lg:hidden'}`}
    >
      {says ? (
        <>
          <h4 className="text-xs font-semibold tracking-wide text-fg-muted uppercase">
            {t('repertoireHere')}
          </h4>
          <PrepDetails row={row} side={prep.side} />
        </>
      ) : null}
      {family === null ? null : (
        <label className="flex min-h-touch cursor-pointer items-center gap-3 font-semibold lg:hidden">
          <input
            type="checkbox"
            checked={isTicked(row, prep.side, prep.ticks)}
            disabled={!row.checkable}
            onChange={(event) => {
              prep.onTick(family, event.currentTarget.checked);
            }}
            className="size-5 accent-accent"
          />
          {t('includeHere')}
        </label>
      )}
    </div>
  );
}

/**
 * Level 3 of the drill-down (R-328): the variations of the chosen opening,
 * most first, each with its share of the opening's games, count and
 * score; under them, what the Player's repertoire says of the opening.
 */
export function VariationList({
  family,
  chosen,
  onChoose,
  row,
  prep,
}: {
  readonly family: OpeningFamilyGroup<FoundGame>;
  readonly chosen: OpeningVariationGroup<FoundGame> | null;
  readonly onChoose: (variation: string | null) => void;
  /** The opening's prep row, when the rows have come. */
  readonly row: PrepRow | null;
  readonly prep: PrepTicks;
}): JSX.Element {
  const t = useTranslations('fide');
  const name = family.family ?? t('prep.other');
  const several = family.variations.length > 1;
  return (
    <>
      <ul className="flex flex-col gap-1">
        {family.variations.map((group, index) => (
          <VariationRow
            key={group.variation ?? ''}
            group={group}
            family={name}
            top={index === 0 && several}
            chosen={group === chosen}
            onChoose={() => {
              onChoose(group.variation);
            }}
          />
        ))}
      </ul>
      {row === null ? null : <RepertoireHere row={row} prep={prep} />}
    </>
  );
}
