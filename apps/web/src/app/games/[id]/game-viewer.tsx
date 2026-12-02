'use client';

import type { DrawShape } from '@lichess-org/chessground/draw';
import {
  analyseGame,
  checkSavedAnalysisCount,
  sideToMove,
  type GameAnalysis,
  type GamePosition,
  type PositionEvaluation,
  type Score,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { Board } from '../../board/board';
import type { BoardView } from '../../board/board-config';
import { useSquareWords } from '../../board/square-words';
import { isKey } from '../../board/squares';
import type { Engine } from '../../engine/engine';
import { openStockfish } from '../../engine/stockfish-engine';
import { Icon } from '../../line-icon';
import { AnalysisControl, AnalysisResults } from './analysis-panel';
import { saveGameAnalysisAction } from './actions';
import {
  analysedRun,
  completeEvaluations,
  IDLE,
  type RunState,
} from './analysis-run';
import { BestMoveLine, bestArrow } from './best-move';
import { EvalGraph } from './eval-graph';
import { GameMoves, moveText, type MoveMark } from './game-moves';
import { useGameAnalysis } from './use-game-analysis';

const STEP_BUTTON =
  'inline-flex min-h-touch min-w-touch items-center justify-center rounded-control border border-border-strong bg-surface text-fg disabled:opacity-60';

const START_ICON = 'M7 6v12M17 6l-6 6 6 6';
const BACK_ICON = 'M15 6l-6 6 6 6';
const NEXT_ICON = 'M9 6l6 6-6 6';
const END_ICON = 'M17 6v12M7 6l6 6-6 6';

/**
 * The board of a stored position: the player's side below, nothing to move,
 * and `autoShapes` (the analysis's better move) drawn on it.
 */
function boardView(
  position: GamePosition,
  orientation: 'white' | 'black',
  autoShapes: readonly DrawShape[],
): BoardView {
  return {
    fen: position.fen,
    orientation,
    turnColor: sideToMove(position.fen) === 'w' ? 'white' : 'black',
    check: position.check,
    lastMove: position.lastMove.filter(isKey),
    dests: new Map(),
    shapes: [],
    autoShapes,
    drawing: false,
    picking: false,
    picked: null,
    revision: 0,
  };
}

/** Where a key takes the viewer from `ply` of `last`, or null for a key it ignores. */
function target(key: string, ply: number, last: number): number | null {
  if (key === 'ArrowLeft') return Math.max(0, ply - 1);
  if (key === 'ArrowRight') return Math.min(last, ply + 1);
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  return null;
}

/** Whether a key press is for something other than the viewer. */
function belongsElsewhere(event: KeyboardEvent): boolean {
  if (event.defaultPrevented) return true;
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey)
    return true;
  const node = event.target;
  return (
    node instanceof HTMLElement &&
    (node.isContentEditable ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName))
  );
}

/** Arrow keys, Home and End step the game while the viewer is on the page. */
function useStepKeys(
  last: number,
  goto: (to: (ply: number) => number) => void,
): void {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (belongsElsewhere(event)) return;
      const key = event.key;
      if (target(key, 0, last) === null) return;
      event.preventDefault();
      goto((ply) => target(key, ply, last) ?? ply);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [last, goto]);
}

function StepButton({
  label,
  icon,
  disabled,
  onPress,
}: {
  readonly label: string;
  readonly icon: string;
  readonly disabled: boolean;
  readonly onPress: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onPress}
      className={STEP_BUTTON}
    >
      <Icon path={icon} />
    </button>
  );
}

function Steps({
  ply,
  last,
  goto,
}: {
  readonly ply: number;
  readonly last: number;
  readonly goto: (ply: number) => void;
}): JSX.Element {
  const t = useTranslations('games.game');
  return (
    <div className="flex justify-center gap-2">
      <StepButton
        label={t('start')}
        icon={START_ICON}
        disabled={ply === 0}
        onPress={() => {
          goto(0);
        }}
      />
      <StepButton
        label={t('previous')}
        icon={BACK_ICON}
        disabled={ply === 0}
        onPress={() => {
          goto(ply - 1);
        }}
      />
      <StepButton
        label={t('next')}
        icon={NEXT_ICON}
        disabled={ply === last}
        onPress={() => {
          goto(ply + 1);
        }}
      />
      <StepButton
        label={t('end')}
        icon={END_ICON}
        disabled={ply === last}
        onPress={() => {
          goto(last);
        }}
      />
    </div>
  );
}

interface ViewerAnalysis {
  readonly run: RunState;
  readonly start: () => void;
  readonly stop: () => void;
  readonly analysis: GameAnalysis;
  /** Positions evaluated so far, the start included; a gap is not counted. */
  readonly evaluated: number;
  readonly scores: readonly (Score | undefined)[];
  readonly marks: readonly (MoveMark | undefined)[];
}

/**
 * The game's analysis run (R-286) and what it says so far, per move. A
 * saved analysis (R-289) starts the run done.
 */
function useViewerAnalysis(
  positions: readonly GamePosition[],
  openEngine: () => Engine,
  saved: readonly PositionEvaluation[] | null,
): ViewerAnalysis {
  const fens = useMemo(() => positions.map((p) => p.fen), [positions]);
  const { state, start, stop } = useGameAnalysis(
    fens,
    openEngine,
    saved === null ? IDLE : analysedRun(saved),
  );
  const analysis = useMemo(
    () => analyseGame(fens, state.evaluations),
    [fens, state.evaluations],
  );
  const scores = useMemo(() => analysis.moves.map((m) => m?.score), [analysis]);
  const evaluated = scores.filter((s) => s !== undefined).length;
  const marks = useMemo(
    () =>
      analysis.moves.map((m, i) =>
        i === 0 || m === undefined
          ? undefined
          : { score: m.score, label: m.label },
      ),
    [analysis],
  );
  return { run: state, start, stop, analysis, evaluated, scores, marks };
}

/**
 * What of a run to save: its evaluations once it is done with one per
 * position, for a game short enough to be saved (R-292); else null.
 */
function savable(
  run: RunState,
  positionCount: number,
): readonly PositionEvaluation[] | null {
  const evaluations = completeEvaluations(run, positionCount);
  if (evaluations === null) return null;
  return checkSavedAnalysisCount(positionCount, evaluations.length).ok
    ? evaluations
    : null;
}

/** Sends the analysis of the game `id` to be saved; its answer is not read. */
type SaveAnalysis = (
  id: string,
  evaluations: readonly PositionEvaluation[],
) => Promise<unknown>;

/**
 * Sends a finished analysis of the game `id` to be saved, once (R-289,
 * R-291); one shown from the save is never sent again: a run that is done
 * on the first render came from the save. A
 * refused or failed save leaves the analysis on screen, unsaved: the
 * Player loses only the saving, so nothing is said and nothing is retried
 * (R-293).
 */
function useSaveWhenDone(
  id: string,
  run: RunState,
  positionCount: number,
  save: SaveAnalysis,
): void {
  const sent = useRef(run.status === 'done');
  useEffect(() => {
    if (sent.current) return;
    const evaluations = savable(run, positionCount);
    if (evaluations === null) return;
    sent.current = true;
    void save(id, evaluations).catch(() => undefined); // a lost save is not news: see above
  }, [id, run, positionCount, save]);
}

/**
 * Beside the board on a wide screen, under it on a phone: the graph, the
 * better move, the move list, then each side's summary and the credit.
 */
function SidePanel({
  positions,
  ply,
  viewer,
  onGoto,
  fromSave,
}: {
  readonly positions: readonly GamePosition[];
  readonly ply: number;
  readonly viewer: ViewerAnalysis;
  readonly onGoto: (ply: number) => void;
  readonly fromSave: boolean;
}): JSX.Element {
  const { run, analysis, scores, evaluated } = viewer;
  return (
    <div className="flex flex-col gap-3">
      {evaluated > 1 && (
        <EvalGraph
          scores={scores}
          total={positions.length}
          ply={ply}
          onGoto={onGoto}
        />
      )}
      <BestMoveLine
        ply={ply}
        san={positions[ply + 1]?.san ?? null}
        next={analysis.moves[ply + 1]}
      />
      <GameMoves
        positions={positions}
        ply={ply}
        marks={viewer.marks}
        onGoto={onGoto}
      />
      <AnalysisResults
        status={run.status}
        evaluated={evaluated}
        summary={analysis.summary}
        fromSave={fromSave}
      />
    </div>
  );
}

/**
 * A stored game to step through (#434): the board on the player's side,
 * the step buttons and keys, and the move list. It plays nothing: the board
 * has no moves to offer. Analyse runs `openEngine` (Stockfish by default)
 * over it in the browser (R-286, R-290); a finished analysis is sent to
 * `save` once (R-289). A `saved` analysis, read by the page for the
 * session Player's own game, is shown at once, with no Analyse.
 */
export function GameViewer({
  id,
  positions,
  orientation,
  saved,
  openEngine = openStockfish,
  save = saveGameAnalysisAction,
}: {
  readonly id: string;
  readonly positions: readonly GamePosition[];
  readonly orientation: 'white' | 'black';
  readonly saved: readonly PositionEvaluation[] | null;
  readonly openEngine?: () => Engine;
  readonly save?: SaveAnalysis;
}): JSX.Element {
  const t = useTranslations('games.game');
  const [ply, setPly] = useState(0);
  const last = positions.length - 1;
  useStepKeys(last, setPly);
  const viewer = useViewerAnalysis(positions, openEngine, saved);
  const { run, analysis } = viewer;
  useSaveWhenDone(id, run, positions.length, save);
  const position = positions[ply];
  const describe = useSquareWords(position?.fen ?? '');
  if (position === undefined) return <></>;
  const next = analysis.moves[ply + 1];
  return (
    <section className="grid gap-4 lg:grid-cols-[minmax(0,32rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-3">
        <Board
          view={boardView(position, orientation, bestArrow(next))}
          label={t('boardLabel')}
          describe={describe}
          onMove={() => undefined}
        />
        <Steps ply={ply} last={last} goto={setPly} />
        <AnalysisControl
          status={run.status}
          evaluated={viewer.evaluated}
          total={last}
          onStart={viewer.start}
          onStop={viewer.stop}
          fromSave={saved !== null}
        />
      </div>
      <SidePanel
        positions={positions}
        ply={ply}
        viewer={viewer}
        onGoto={setPly}
        fromSave={saved !== null}
      />
      <p role="status" className="sr-only">
        {position.san === null
          ? t('startPosition')
          : moveText(ply, position.san)}
      </p>
    </section>
  );
}
