'use client';

import type { GameAnalysis, MoveLabel, SideSummary } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { SECONDARY_BUTTON } from '../../buttons';
import { ENGINE_FILES } from '../../engine/stockfish-engine';
import type { RunStatus } from './analysis-run';
import { LABEL_STYLE } from './label-style';

/** Moves of progress between two announcements of it. */
const ANNOUNCE_EVERY = 10;

type Summary = NonNullable<GameAnalysis['summary']>;

type Action = 'analyse' | 'stop' | 'continue' | 'tryAgain';
type Note = 'downloadNote' | 'failed' | 'loadFailed' | 'unsupported';

const ACTION: Partial<Record<RunStatus, Action>> = {
  idle: 'analyse',
  running: 'stop',
  stopped: 'continue',
  failed: 'tryAgain',
};

/**
 * Whether the engine failed before it answered once: it could not be
 * loaded, so trying again now would not help (spec, failed download).
 */
const neverLoaded = (status: RunStatus, evaluated: number): boolean =>
  status === 'failed' && evaluated === 0;

/** What the control says under its button, by where the run stands. */
function noteOf(status: RunStatus, evaluated: number): Note | null {
  if (status === 'idle') return 'downloadNote';
  if (status === 'unsupported') return 'unsupported';
  if (status !== 'failed') return null;
  return neverLoaded(status, evaluated) ? 'loadFailed' : 'failed';
}

/**
 * The run's spoken state. It changes only when the run starts, stops,
 * fails, finishes or cannot run, and every ten moves of progress, so a
 * screen reader is not flooded with each move. A saved analysis shown on
 * opening (`fromSave`, R-289) finished nothing just now: it says nothing.
 */
function Announcement({
  status,
  evaluated,
  done,
  total,
  fromSave,
}: {
  readonly status: RunStatus;
  readonly evaluated: number;
  readonly done: number;
  readonly total: number;
  readonly fromSave: boolean;
}): JSX.Element {
  const t = useTranslations('games.game');
  const note = noteOf(status, evaluated);
  const stepped = Math.floor(done / ANNOUNCE_EVERY) * ANNOUNCE_EVERY;
  const said: Record<RunStatus, string> = {
    idle: '',
    running: t('progress', { done: stepped, total }),
    stopped: t('announce.stopped', { done, total }),
    failed: note === null ? '' : t(note),
    done: fromSave ? '' : t('announce.done'),
    unsupported: t('unsupported'),
  };
  return (
    <p role="status" className="sr-only">
      {said[status]}
    </p>
  );
}

function RunNote({
  status,
  evaluated,
  done,
  total,
}: {
  readonly status: RunStatus;
  readonly evaluated: number;
  readonly done: number;
  readonly total: number;
}): JSX.Element | null {
  const t = useTranslations('games.game');
  if (status === 'running')
    return <p className="text-fg-muted">{t('progress', { done, total })}</p>;
  if (status === 'stopped')
    return (
      <p className="text-fg-muted">{t('announce.stopped', { done, total })}</p>
    );
  const note = noteOf(status, evaluated);
  if (note === null) return null;
  return (
    <p
      className={note === 'downloadNote' ? 'text-sm text-fg-muted' : undefined}
    >
      {t(note)}
    </p>
  );
}

/**
 * Analyse and its run (R-286): the button for where the run stands, the
 * download note, the progress and what went wrong. `evaluated` counts the
 * positions analysed (the start included); `total` the game's moves.
 * `fromSave`: the analysis was saved and is shown on opening (R-289).
 */
export function AnalysisControl({
  status,
  evaluated,
  total,
  onStart,
  onStop,
  fromSave,
}: {
  readonly status: RunStatus;
  readonly evaluated: number;
  readonly total: number;
  readonly onStart: () => void;
  readonly onStop: () => void;
  readonly fromSave: boolean;
}): JSX.Element {
  const t = useTranslations('games.game');
  const action = neverLoaded(status, evaluated) ? undefined : ACTION[status];
  const run = { status, evaluated, total, done: Math.max(0, evaluated - 1) };
  return (
    <div data-testid="analysis-control" className="flex flex-col gap-2">
      {action !== undefined && (
        <button
          type="button"
          onClick={status === 'running' ? onStop : onStart}
          className={`${SECONDARY_BUTTON} lg:self-center`}
        >
          {t(action)}
        </button>
      )}
      <RunNote {...run} />
      <Announcement {...run} fromSave={fromSave} />
    </div>
  );
}

function NewTabLink({
  href,
  children,
}: {
  readonly href: string;
  readonly children: ReactNode;
}): JSX.Element {
  const t = useTranslations('fide');
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent underline"
    >
      {children}
      <span className="sr-only"> {t('newTab')}</span>
    </a>
  );
}

/** A count of labelled moves: coloured when there are any, muted at 0. */
function Count({
  label,
  count,
  children,
}: {
  readonly label: MoveLabel;
  readonly count: number;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <p className={count > 0 ? LABEL_STYLE[label].colour : 'text-fg-muted'}>
      {children}
    </p>
  );
}

function SideCard({
  name,
  summary,
}: {
  readonly name: string;
  readonly summary: SideSummary;
}): JSX.Element {
  const t = useTranslations('games.game.summary');
  const { inaccuracy, mistake, blunder } = summary;
  return (
    <div role="group" aria-label={name} className="flex flex-col gap-1">
      <p className="font-semibold">{name}</p>
      <p className="font-semibold">
        {t('accuracy', { accuracy: summary.accuracy })}
      </p>
      <Count label="inaccuracy" count={inaccuracy}>
        {t('inaccuracies', { count: inaccuracy })}
      </Count>
      <Count label="mistake" count={mistake}>
        {t('mistakes', { count: mistake })}
      </Count>
      <Count label="blunder" count={blunder}>
        {t('blunders', { count: blunder })}
      </Count>
    </div>
  );
}

/** Whether nothing on the page has the focus (it dropped to the body). */
const focusLost = (): boolean =>
  document.activeElement === null || document.activeElement === document.body;

/**
 * Each side's summary. When a run finishes it takes the focus if the focus
 * was lost, as when the button that had it goes; a focus the Player moved
 * elsewhere stays there. A saved analysis shown on opening never takes it
 * (`takeFocus` false): the page has only just loaded.
 */
function SummaryCards({
  summary,
  takeFocus,
}: {
  readonly summary: Summary;
  readonly takeFocus: boolean;
}): JSX.Element {
  const t = useTranslations('games.game');
  const sides = useTranslations('games.filters');
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (takeFocus && focusLost()) ref.current?.focus({ preventScroll: true });
  }, [takeFocus]);
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={t('summary.title')}
      className="grid grid-cols-2 gap-4"
    >
      <SideCard name={sides('white')} summary={summary.white} />
      <SideCard name={sides('black')} summary={summary.black} />
    </section>
  );
}

function Credit(): JSX.Element {
  const t = useTranslations('games.game');
  return (
    <p className="text-sm text-fg-muted">
      {t.rich('credit', {
        engine: (c) => <NewTabLink href={ENGINE_FILES.source}>{c}</NewTabLink>,
        licence: (c) => (
          <NewTabLink href={ENGINE_FILES.licence}>{c}</NewTabLink>
        ),
      })}
    </p>
  );
}

/**
 * What the run found (R-286): each side's summary once done, and the
 * credit once the engine has analysed a position (`evaluated` > 0).
 * `fromSave`: the analysis was saved and is shown on opening (R-289).
 */
export function AnalysisResults({
  status,
  evaluated,
  summary,
  fromSave,
}: {
  readonly status: RunStatus;
  readonly evaluated: number;
  readonly summary: Summary | null;
  readonly fromSave: boolean;
}): JSX.Element {
  return (
    <>
      {status === 'done' && summary !== null && (
        <SummaryCards summary={summary} takeFocus={!fromSave} />
      )}
      {evaluated > 0 && <Credit />}
    </>
  );
}
