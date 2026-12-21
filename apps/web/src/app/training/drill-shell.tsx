'use client';

// One drill shell for both modes (docs/design/training-screen.md, #384): the
// board, the panel (the live line, the tools, the taught move's notices,
// the line so far), the bottom bar (Next while a note holds the drill, End
// session) and, once the session is over, the Done summary with the steps
// the drill offers. A mode supplies only its words: what the live line
// says, what is said before it, the tools under it, its counter, its line
// and its counts.
import type { RepertoireMove } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState, type JSX, type ReactNode } from 'react';
import { Board } from '../board/board';
import { useSquareWords } from '../board/square-words';
import { QUIET_ACTION } from '../buttons';
import { BreakActions, BreakPanel } from './break-panel';
import { DrillCoachNote } from './coach-note';
import { DoneActions, DoneSummary, type SessionCounts } from './done-summary';
import type { DrillProps, FrameParts } from './drill';
import {
  LineSoFar,
  MoveRow,
  StatusLine,
  ToMove,
  type StatusTone,
} from './drill-panel';
import { NextButton } from './next-button';
import { TwoAnswersNotice } from './two-answers-notice';
import type { Drill } from './use-drill';

/** What the live line can say: a review's results and prompts, a learn pass's. */
type StatusKey =
  | 'correct'
  | 'lapse'
  | 'wrong'
  | 'hinted'
  | 'again'
  | 'prompt'
  | 'covered'
  | 'arrows'
  | 'blind'
  | 'recall'
  | 'leadIn';

/** Each status's look: a right answer, a wrong one, a warning, or the prompt. */
const TONES: Record<StatusKey, StatusTone> = {
  correct: 'success',
  lapse: 'error',
  wrong: 'error',
  hinted: 'due',
  again: 'due',
  prompt: 'prompt',
  covered: 'prompt',
  leadIn: 'prompt',
  arrows: 'prompt',
  blind: 'prompt',
  recall: 'prompt',
};

export interface DrillShellProps extends Pick<DrillProps, 'links' | 'frame'> {
  readonly drill: Drill<unknown>;
  /** The session's done / total: the counter and the progress bar. */
  readonly progress: NonNullable<FrameParts['progress']>;
  /** What the session did, for the Done summary. */
  readonly counts: SessionCounts;
  /** The live line's status, in the mode's words. */
  readonly status: { readonly key: StatusKey; readonly text: string };
  /** Said between the side to move and the status: a review's reply. */
  readonly said?: ReactNode;
  /**
   * A review's break (R-303): offered after every `every` Reviews while
   * `ready`, the moment between two asks; absent for a learn pass.
   */
  readonly rest?: {
    readonly every: number;
    readonly ready: boolean;
    /** Called on Keep going, as the player is back. */
    readonly resume?: () => void;
  };
  /** A press on any square of the board: a review's replay skips (R-308). */
  readonly onBoardPress?: () => void;
  /** The daily review budget the done screen forecasts at (R-303); absent for a learn pass. */
  readonly forecastBudget?: number;
  /** The live panel's tools, under the status: a review's Hint. */
  readonly tools?: ReactNode;
  /**
   * A self-test's End (R-321): it finishes the session on this screen, to
   * its done panel; absent, End session leaves for where the player came
   * from.
   */
  readonly onEnd?: () => void;
  /**
   * The done frame's panel and buttons in place of the Done summary and
   * its steps: a self-test's score (R-321).
   */
  readonly finish?: { readonly panel: ReactNode; readonly actions: ReactNode };
  /** The line so far, from its root. */
  readonly line: {
    readonly moves: readonly RepertoireMove[];
    readonly rootKey: string | undefined;
  };
}

/** The live line: the side to move, what is said and the status, heard as each comes. */
function Status({
  drill,
  said,
  status,
}: Pick<DrillShellProps, 'drill' | 'said' | 'status'>): JSX.Element {
  return (
    <div aria-live="polite" className="flex flex-col gap-1">
      <ToMove color={drill.toMove} />
      {said}
      <StatusLine tone={TONES[status.key]} text={status.text} />
    </div>
  );
}

/**
 * The live panel. While a coach note or the two-answers notice holds the
 * drill only it and Next count: the tools cannot be used, and on a
 * portrait tablet they would push the note out of the panel.
 */
function LivePanel(props: DrillShellProps): JSX.Element {
  const { drill, line } = props;
  return (
    <>
      <Status drill={drill} said={props.said} status={props.status} />
      {drill.next === null ? (
        <MoveRow input={drill} color={drill.toMove}>
          {props.tools}
        </MoveRow>
      ) : null}
      <DrillCoachNote notes={drill.notes} />
      <TwoAnswersNotice answers={drill.answers} />
      <LineSoFar moves={line.moves} rootKey={line.rootKey} />
    </>
  );
}

/**
 * Whether a break is on now, and how to keep going: the session has done a
 * multiple of `rest.every` Reviews, is between two asks, and the player
 * has not already kept going at this count (R-303).
 */
function useBreak(props: DrillShellProps): {
  readonly on: boolean;
  readonly keepGoing: () => void;
} {
  const [keptAt, setKeptAt] = useState(0);
  const { rest, progress, drill } = props;
  const reviewed = progress.done;
  const on =
    rest !== undefined &&
    drill.done === null &&
    rest.ready &&
    reviewed > 0 &&
    reviewed % rest.every === 0 &&
    reviewed !== keptAt;
  return {
    on,
    keepGoing: () => {
      setKeptAt(reviewed);
      rest?.resume?.();
    },
  };
}

/** The break's frame: the board dimmed, Keep going or Stop for today (R-303). */
function breakParts(
  { progress, links }: DrillShellProps,
  board: ReactNode,
  keepGoing: () => void,
): FrameParts {
  return {
    progress,
    board,
    finished: true,
    panel: (
      <BreakPanel
        reviewed={progress.done}
        left={progress.total - progress.done}
      />
    ),
    actions: <BreakActions backHref={links.back} onKeepGoing={keepGoing} />,
  };
}

/** The Done frame; it names no item: it has no context line (training-screen.md). */
function doneParts(
  props: DrillShellProps,
  board: ReactNode,
  offer: NonNullable<Drill<unknown>['done']>,
): FrameParts {
  const { drill, links, progress, forecastBudget, finish } = props;
  if (finish !== undefined)
    return { progress, board, finished: true, ...finish };
  return {
    progress,
    board,
    finished: true,
    panel: (
      <DoneSummary
        counts={props.counts}
        progress={drill.progress()}
        standing={drill.standing()}
        forecast={
          forecastBudget === undefined
            ? undefined
            : drill.forecast(forecastBudget)
        }
      />
    ),
    actions: (
      <DoneActions offer={offer} links={links} onContinue={drill.restart} />
    ),
  };
}

/** End: the session over on this screen (a self-test's), or the way back. */
function EndAction({
  onEnd,
  back,
}: {
  readonly onEnd: (() => void) | undefined;
  readonly back: string;
}): JSX.Element {
  const t = useTranslations();
  if (onEnd !== undefined)
    return (
      <button type="button" onClick={onEnd} className={QUIET_ACTION}>
        {t('training.test.end')}
      </button>
    );
  return (
    <Link href={back} className={QUIET_ACTION}>
      {t('training.drill.end')}
    </Link>
  );
}

/** A drill's screen: live until its session is over, then its Done summary. */
export function DrillShell(props: DrillShellProps): JSX.Element {
  const { drill, links, frame, progress } = props;
  const t = useTranslations();
  const rest = useBreak(props);
  const describe = useSquareWords(drill.view.fen);
  const board = (
    <Board
      view={drill.view}
      label={t('board.label')}
      describe={describe}
      onMove={drill.onMove}
      onSquare={() => props.onBoardPress?.()}
    />
  );
  if (rest.on) return frame(breakParts(props, board, rest.keepGoing));
  if (drill.done !== null) return frame(doneParts(props, board, drill.done));
  return frame({
    item: drill.item,
    progress,
    board,
    panel: <LivePanel {...props} />,
    actions: (
      <>
        {drill.next === null ? null : <NextButton onNext={drill.next} />}
        <EndAction onEnd={props.onEnd} back={links.back} />
      </>
    ),
  });
}
