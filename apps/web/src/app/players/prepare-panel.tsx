'use client';

import {
  otherSide,
  PREP_ENTRIES_MAX,
  prepSide,
  SIDES,
  type Side,
} from '@mychess/chess';
import { useFormatter, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, useState, type JSX } from 'react';
import { prepCheckPath } from '../../lib/routes';
import type { SearchSnapshot } from '../../server/fide-search';
import type { PrepFlag, PrepRow } from '../../server/prep';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../buttons';
import { CARD } from '../surfaces';
import type { PrepChoice } from './saved-search';
import { usePrepRows, type PrepRowsLoad } from './use-prep-rows';

type FoundGame = SearchSnapshot['games'][number];

/** Where a family's box state is kept: per side, as a family name can come up on both. */
const tickKey = (side: Side, family: string): string => `${side} ${family}`;

/** Whether `row` is ticked: as the Player left it, else as it starts; never when it cannot be checked. */
const isTicked = (
  row: PrepRow,
  side: Side,
  ticks: PrepChoice['ticks'],
): boolean =>
  row.checkable &&
  row.family !== null &&
  (ticks[tickKey(side, row.family)] ?? row.ticked);

/** The sunken track of the side chips, as My repertoires' side filter. */
const TRACK = 'flex self-stretch rounded-control bg-sunken sm:self-start';

/** A chip: the whole 44px target, the chosen one a surface pill edged in border-strong. */
const CHIP =
  'flex min-h-touch flex-1 items-center justify-center rounded-control border-4 border-transparent bg-clip-padding px-3 text-sm font-semibold text-fg-muted sm:flex-none aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:inset-ring aria-pressed:inset-ring-border-strong forced-colors:border-[Canvas] forced-colors:aria-pressed:border-[Highlight]';

/** "I play White" / "I play Black": toggle buttons, one pressed. */
function SideChips({
  side,
  onChange,
}: {
  readonly side: Side;
  readonly onChange: (side: Side) => void;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  return (
    <div role="group" aria-label={t('sides')} className={TRACK}>
      {SIDES.map((choice) => (
        <button
          key={choice}
          type="button"
          aria-pressed={choice === side}
          onClick={() => {
            onChange(choice);
          }}
          className={CHIP}
        >
          {t(`side.${choice}`)}
        </button>
      ))}
    </div>
  );
}

/** The flag of a family where the Player has no line. */
function Flag({
  flag,
  side,
}: {
  readonly flag: PrepFlag;
  readonly side: Side;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  return (
    <span className="self-start rounded-pill border border-due px-2 text-xs font-medium text-due">
      {flag.kind === 'after'
        ? t('noLineAfter', { line: flag.line })
        : t(`noRepertoire.${side}`)}
    </span>
  );
}

/** A family's share of the opponent's games: a bar, then the words. */
function Share({
  share,
  side,
}: {
  readonly share: number;
  readonly side: Side;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  const percent = Math.round(share * 100);
  return (
    <>
      <div
        aria-hidden="true"
        className="h-1.5 overflow-hidden rounded-pill bg-border"
      >
        <div
          className="h-full bg-accent"
          style={{ width: `${String(percent)}%` }}
        />
      </div>
      <span className="text-sm text-fg-muted">
        {t(`share.${otherSide(side)}`, { percent })}
      </span>
    </>
  );
}

/** What a row says under its name: share, the Player's lines, a flag, or that it never arises. */
function RowDetails({
  row,
  side,
}: {
  readonly row: PrepRow;
  readonly side: Side;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  const format = useFormatter();
  return (
    <>
      {row.share === null ? null : <Share share={row.share} side={side} />}
      {row.lines.length === 0 ? null : (
        <span className="text-sm text-fg-muted">
          {t('lines', {
            count: row.lines.length,
            names: format.list(row.lines, { type: 'unit' }),
          })}
        </span>
      )}
      {row.flag === null ? null : <Flag flag={row.flag} side={side} />}
      {row.notMet ? (
        <span className="text-sm text-fg-muted">{t('notMet')}</span>
      ) : null}
      {row.unmatched ? (
        <span className="text-sm text-fg-muted">{t('notInTable')}</span>
      ) : null}
    </>
  );
}

/**
 * One family: its box (none for "Other", which is never checked; a
 * disabled one where there is nothing to check), its name, and what the
 * row says. The whole row is the box's label and its 44px target.
 */
function FamilyRow({
  row,
  ticked,
  side,
  onTick,
}: {
  readonly row: PrepRow;
  readonly ticked: boolean;
  readonly side: Side;
  readonly onTick: (ticked: boolean) => void;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  const box =
    row.family === null ? (
      <span aria-hidden="true" className="size-5 shrink-0" />
    ) : (
      <input
        type="checkbox"
        checked={ticked}
        disabled={!row.checkable}
        onChange={(event) => {
          onTick(event.currentTarget.checked);
        }}
        className="mt-0.5 size-5 shrink-0 accent-accent"
      />
    );
  return (
    <li className="border-t border-border">
      <label
        className={`flex min-h-touch items-start gap-3 py-2 ${row.checkable ? 'cursor-pointer' : ''}`}
      >
        {box}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-medium break-words">
            {row.family ?? t('other')}
          </span>
          <RowDetails row={row} side={side} />
        </span>
      </label>
    </li>
  );
}

/** The entries of the ticked rows, each once: what the check's address carries. */
const tickedEntries = (rows: readonly PrepRow[]): number[] => [
  ...new Set(rows.flatMap((row) => row.entries)),
];

/**
 * "Check N openings": a link to the check, which first hands the panel's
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
    <div className="flex flex-col gap-2">
      {ticked.length === 0 || tooMany ? (
        <button
          type="button"
          disabled
          className={`${SECONDARY_BUTTON} self-start`}
        >
          {label}
        </button>
      ) : (
        <Link
          href={prepCheckPath(side, entries)}
          onClick={onCheck}
          className={`${PRIMARY_BUTTON} self-start`}
        >
          {label}
        </Link>
      )}
      {tooMany ? (
        <p role="status" className="text-sm text-error">
          {t('tooMany')}
        </p>
      ) : null}
    </div>
  );
}

/** The rows, or why there are none. */
function FamilyList({
  rows,
  side,
  ticks,
  onTick,
}: {
  readonly rows: readonly PrepRow[];
  readonly side: Side;
  readonly ticks: PrepChoice['ticks'];
  readonly onTick: (family: string, ticked: boolean) => void;
}): JSX.Element | null {
  if (rows.length === 0) return null;
  return (
    <ul className="flex flex-col">
      {rows.map((row) => (
        <FamilyRow
          key={row.family ?? ''}
          row={row}
          side={side}
          ticked={isTicked(row, side, ticks)}
          onTick={(ticked) => {
            if (row.family !== null) onTick(row.family, ticked);
          }}
        />
      ))}
    </ul>
  );
}

/** What the panel says over its rows: whose games, or that it lists the Player's own. */
function Lead({
  source,
  side,
  anyGames,
  empty,
}: {
  readonly source: 'games' | 'covered';
  readonly side: Side;
  /** Whether the search found games at all, if not against this side. */
  readonly anyGames: boolean;
  readonly empty: boolean;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  if (source === 'games')
    return <p className="text-fg-muted">{t(`against.${side}`)}</p>;
  return (
    <>
      <p className="text-fg-muted">
        {anyGames ? t(`noGamesAgainst.${side}`) : t('noGames')}
      </p>
      {empty ? <p>{t(`noCovered.${side}`)}</p> : null}
    </>
  );
}

export interface PreparePanelProps {
  /** Every game the search found, of both colours. */
  readonly games: readonly FoundGame[];
  /** The choice the panel had when the Player left for a check, if restored. */
  readonly initial: PrepChoice | null;
  /** Called as the Player starts the check, with the panel's choice. */
  readonly onCheck: (choice: PrepChoice) => void;
}

/** The side as chosen, else as the opponent's games suggest (R-326). */
function useSide(
  games: readonly FoundGame[],
  initial: Side | undefined,
): readonly [Side, (side: Side) => void] {
  const [chosen, choose] = useState<Side | undefined>(initial);
  return [
    // A found game's colour is the searched player's: the opponent's.
    chosen ?? prepSide(games.map((g) => g.colour)),
    choose,
  ];
}

/**
 * "Prepare for this game" (R-326, R-327) on a search result: the Player's
 * side, the opponent's families against it from their found games (or,
 * with none, the families the Player's repertoires cover), each with its
 * box, and "Check N openings" to the one-off check. Rows come from the
 * server; the side follows the games until the Player picks one.
 */
export function PreparePanel({
  games,
  initial,
  onCheck,
}: PreparePanelProps): JSX.Element {
  const t = useTranslations('fide.prep');
  const titleId = useId();
  const [side, setSide] = useSide(games, initial?.side);
  const [ticks, setTicks] = useState<PrepChoice['ticks']>(initial?.ticks ?? {});
  const { load, retry } = usePrepRows(side, games);
  return (
    <section
      aria-labelledby={titleId}
      className={`${CARD} flex flex-col gap-3 p-4`}
    >
      <h3 id={titleId} className="font-display text-lg font-bold">
        {t('title')}
      </h3>
      <SideChips side={side} onChange={setSide} />
      {load.kind === 'rows' ? (
        <>
          <Lead
            source={load.source}
            side={side}
            anyGames={games.length > 0}
            empty={load.rows.length === 0}
          />
          <FamilyList
            rows={load.rows}
            side={side}
            ticks={ticks}
            onTick={(family, ticked) => {
              setTicks({ ...ticks, [tickKey(side, family)]: ticked });
            }}
          />
          <CheckButton
            ticked={load.rows.filter((row) => isTicked(row, side, ticks))}
            side={side}
            onCheck={() => {
              onCheck({ side, ticks });
            }}
          />
          <p className="text-sm text-fg-muted">{t('oneOff')}</p>
        </>
      ) : (
        <Pending load={load} onRetry={retry} />
      )}
    </section>
  );
}

/** While the rows are asked for, or why they did not come. */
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
      <p role="status" className="text-fg-muted">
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
