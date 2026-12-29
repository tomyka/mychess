'use client';

import { PREP_ENTRIES_MAX, type Side } from '@mychess/chess';
import type { ColourSection, OpeningFamilyGroup } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import { prepCheckPath } from '../../lib/routes';
import type { SearchSnapshot } from '../../server/fide-search';
import type { PrepRow } from '../../server/prep';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../buttons';
import { Badge } from './prep-status';
import { badgeOf, isTicked } from './prep-ticks';
import type { PrepChoice } from './saved-search';
import {
  Chevron,
  DRILL_ROW,
  MostLikely,
  ScoreLine,
  ShareBar,
} from './share-parts';
import type { PrepRowsLoad } from './use-prep-rows';

type FoundGame = SearchSnapshot['games'][number];
type FamilyGroup = OpeningFamilyGroup<FoundGame>;

/** What the openings level needs of the prep: the side, the ticks and what to do with them. */
export interface PrepTicks {
  readonly side: Side;
  readonly ticks: PrepChoice['ticks'];
  readonly onTick: (family: string, ticked: boolean) => void;
}

/** The prep row of `family`, when the rows have come. */
export const prepRowOf = (
  load: PrepRowsLoad,
  family: string | null,
): PrepRow | null =>
  load.kind === 'rows'
    ? (load.rows.find((row) => row.family === family) ?? null)
    : null;

/** A row's box (R-326): none for "Other" or before the prep rows come; disabled when nothing can be checked. */
function TickBox({
  row,
  prep,
}: {
  readonly row: PrepRow | null;
  readonly prep: PrepTicks;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  const family = row?.family ?? null;
  if (row === null || family === null)
    return <span aria-hidden="true" className="w-11 shrink-0" />;
  return (
    <label className="flex min-h-touch w-11 shrink-0 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        checked={isTicked(row, prep.side, prep.ticks)}
        disabled={!row.checkable}
        aria-label={t('include', { family })}
        onChange={(event) => {
          prep.onTick(family, event.currentTarget.checked);
        }}
        className="size-5 accent-accent"
      />
    </label>
  );
}

/** One opening of the colour: its box, then the button that chooses it. */
function OpeningRow({
  group,
  row,
  top,
  chosen,
  colour,
  prep,
  onChoose,
}: {
  readonly group: FamilyGroup;
  readonly row: PrepRow | null;
  readonly top: boolean;
  readonly chosen: boolean;
  readonly colour: Side;
  readonly prep: PrepTicks;
  readonly onChoose: () => void;
}): JSX.Element {
  const t = useTranslations('fide');
  const badge = row === null ? null : badgeOf(row);
  const percent = Math.round(group.share * 100);
  return (
    <li className="flex items-center">
      <TickBox row={row} prep={prep} />
      <button
        type="button"
        aria-pressed={chosen}
        onClick={onChoose}
        className={DRILL_ROW}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold break-words">
              {group.family ?? t('prep.other')}
            </span>
            {top ? <MostLikely /> : null}
          </span>
          <ShareBar share={group.share} />
          <span className="sr-only">
            {t(`prep.share.${colour}`, { percent })}
          </span>
          <span className="flex flex-wrap items-center justify-between gap-x-3">
            <ScoreLine count={group.games.length} score={group.score} />
            {badge === null ? null : <Badge badge={badge} />}
          </span>
        </span>
        <Chevron />
      </button>
    </li>
  );
}

/** A family the Player's repertoires cover, for a colour with no games (R-327). */
function CoveredRow({
  row,
  prep,
}: {
  readonly row: PrepRow;
  readonly prep: PrepTicks;
}): JSX.Element {
  return (
    <li className="flex min-h-touch items-center">
      <TickBox row={row} prep={prep} />
      <span className="flex-1 px-3 font-semibold break-words">
        {row.family}
      </span>
    </li>
  );
}

/** The entries of the ticked rows, each once: what the check's address carries. */
const tickedEntries = (rows: readonly PrepRow[]): number[] => [
  ...new Set(rows.flatMap((row) => row.entries)),
];

/**
 * "Check N openings" (R-326): a link to the check, which first hands the
 * choice to `onCheck` (to keep the search for Done); a disabled button
 * with nothing ticked, or more ticked than one check's address carries.
 */
function CheckButton({
  ticked,
  side,
  onCheck,
}: {
  readonly ticked: readonly PrepRow[];
  readonly side: Side;
  readonly onCheck: () => void;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  const entries = tickedEntries(ticked);
  const tooMany = entries.length > PREP_ENTRIES_MAX;
  const label = t('check', { count: ticked.length });
  return (
    <>
      {ticked.length === 0 || tooMany ? (
        <button type="button" disabled className={SECONDARY_BUTTON}>
          {label}
        </button>
      ) : (
        <Link
          href={prepCheckPath(side, entries)}
          onClick={onCheck}
          className={PRIMARY_BUTTON}
        >
          {label}
        </Link>
      )}
      {tooMany ? (
        <p role="status" className="text-sm text-error">
          {t('tooMany')}
        </p>
      ) : null}
    </>
  );
}

/** While the prep rows are asked for, or why they did not come. */
function Pending({
  load,
  onRetry,
}: {
  readonly load: Exclude<PrepRowsLoad, { readonly kind: 'rows' }>;
  readonly onRetry: () => void;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  const text = useTranslations();
  if (load.kind === 'loading')
    return (
      <p role="status" className="text-sm text-fg-muted">
        {t('loading')}
      </p>
    );
  if (load.kind === 'refused') return <p role="status">{text(load.refusal)}</p>;
  return (
    <div className="flex flex-col gap-2">
      <p role="status">{t('failed')}</p>
      <button
        type="button"
        onClick={onRetry}
        className={`${SECONDARY_BUTTON} self-start`}
      >
        {t('retry')}
      </button>
    </div>
  );
}

/** Under the openings: the check, or why it cannot be offered yet; sticky on a phone. */
function CheckBar({
  load,
  prep,
  onCheck,
  onRetry,
}: {
  readonly load: PrepRowsLoad;
  readonly prep: PrepTicks;
  readonly onCheck: () => void;
  readonly onRetry: () => void;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  return (
    <div className="sticky bottom-0 -mx-4 mt-auto flex flex-col gap-2 border-t border-border bg-surface px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center lg:static lg:mx-0 lg:flex-col lg:items-start lg:px-0">
      {load.kind === 'rows' ? (
        <>
          <CheckButton
            ticked={load.rows.filter((row) =>
              isTicked(row, prep.side, prep.ticks),
            )}
            side={prep.side}
            onCheck={onCheck}
          />
          <p className="text-sm text-fg-muted sm:flex-1">{t('oneOff')}</p>
        </>
      ) : (
        <Pending load={load} onRetry={onRetry} />
      )}
    </div>
  );
}

/** What the openings say when the colour has no games: why, then the Player's families (R-327). */
function CoveredLead({
  load,
  side,
  anyGames,
}: {
  readonly load: PrepRowsLoad;
  readonly side: Side;
  readonly anyGames: boolean;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  const empty = load.kind === 'rows' && load.rows.length === 0;
  return (
    <>
      <p className="text-fg-muted">
        {anyGames ? t(`noGamesAgainst.${side}`) : t('noGames')}
      </p>
      {empty ? <p>{t(`noCovered.${side}`)}</p> : null}
    </>
  );
}

export interface OpeningListProps {
  /** The chosen colour's games; null when the opponent had none in it. */
  readonly section: ColourSection<FoundGame> | null;
  readonly colour: Side;
  /** The chosen family. */
  readonly chosen: FamilyGroup | null;
  readonly onChoose: (family: string | null) => void;
  readonly load: PrepRowsLoad;
  readonly prep: PrepTicks;
  /** Whether the search found games of either colour. */
  readonly anyGames: boolean;
  readonly onCheck: () => void;
  readonly onRetry: () => void;
}

/**
 * Level 2 of the drill-down (R-328): the opponent's openings in the chosen
 * colour, most first, each with its share, count, score and how the
 * Player's repertoire meets it, and its box for the check (R-326); the
 * check under them. A colour with no games lists the families the Player's
 * repertoires cover instead (R-327).
 */
export function OpeningList({
  section,
  colour,
  chosen,
  onChoose,
  load,
  prep,
  anyGames,
  onCheck,
  onRetry,
}: OpeningListProps): JSX.Element {
  const groups = section?.groups ?? [];
  const covered = section === null && load.kind === 'rows' ? load.rows : [];
  return (
    <>
      {section === null ? (
        <CoveredLead load={load} side={prep.side} anyGames={anyGames} />
      ) : null}
      {groups.length + covered.length === 0 ? null : (
        <ul className="flex flex-col gap-1">
          {section === null
            ? covered.map((row) => (
                <CoveredRow key={row.family ?? ''} row={row} prep={prep} />
              ))
            : groups.map((group, index) => (
                <OpeningRow
                  key={group.family ?? ''}
                  group={group}
                  row={prepRowOf(load, group.family)}
                  top={index === 0 && group.family !== null}
                  chosen={group === chosen}
                  colour={colour}
                  prep={prep}
                  onChoose={() => {
                    onChoose(group.family);
                  }}
                />
              ))}
        </ul>
      )}
      <CheckBar load={load} prep={prep} onCheck={onCheck} onRetry={onRetry} />
    </>
  );
}
