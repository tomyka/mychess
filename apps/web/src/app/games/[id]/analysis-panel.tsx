'use client';

import type { SideSummary } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { SECONDARY_BUTTON } from '../../buttons';
import { ENGINE_FILES } from '../../engine/stockfish-engine';
import type { RunStatus } from './analysis-run';

/** Moves of progress between two announcements of it. */
const ANNOUNCE_EVERY = 10;

interface Summary {
  readonly white: SideSummary;
  readonly black: SideSummary;
}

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
 * screen reader is not flooded with each move.
 */
function Announcement({
  status,
  evaluated,
  done,
  total,
}: {
  readonly status: RunStatus;
  readonly evaluated: number;
  readonly done: number;
  readonly total: number;
}): JSX.Element {
  const t = useTranslations('games.game');
  const note = noteOf(status, evaluated);
  const stepped = Math.floor(done / ANNOUNCE_EVERY) * ANNOUNCE_EVERY;
  const said: Record<RunStatus, string> = {
    idle: '',
    running: t('progress', { done: stepped, total }),
    stopped: t('announce.stopped', { done, total }),
    failed: note === null ? '' : t(note),
    done: t('announce.done'),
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
 */
export function AnalysisControl({
  status,
  evaluated,
  total,
  onStart,
  onStop,
}: {
  readonly status: RunStatus;
  readonly evaluated: number;
  readonly total: number;
  readonly onStart: () => void;
  readonly onStop: () => void;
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
      <Announcement {...run} />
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

const COUNT_CLASS = {
  inaccuracy: 'text-inaccuracy',
  mistake: 'text-mistake',
  blunder: 'text-blunder',
} as const;

/** A count of labelled moves: coloured when there are any, muted at 0. */
function Count({
  label,
  count,
  children,
}: {
  readonly label: keyof typeof COUNT_CLASS;
  readonly count: number;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <p className={count > 0 ? COUNT_CLASS[label] : 'text-fg-muted'}>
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
 * Each side's summary. It appears when the run finishes and takes the
 * focus then if the focus was lost, as when the button that had it goes;
 * a focus the Player moved elsewhere stays there.
 */
function SummaryCards({ summary }: { readonly summary: Summary }): JSX.Element {
  const t = useTranslations('games.game');
  const sides = useTranslations('games.filters');
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focusLost()) ref.current?.focus({ preventScroll: true });
  }, []);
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
 */
export function AnalysisResults({
  status,
  evaluated,
  summary,
}: {
  readonly status: RunStatus;
  readonly evaluated: number;
  readonly summary: Summary | null;
}): JSX.Element {
  return (
    <>
      {status === 'done' && summary !== null && (
        <SummaryCards summary={summary} />
      )}
      {evaluated > 0 && <Credit />}
    </>
  );
}
