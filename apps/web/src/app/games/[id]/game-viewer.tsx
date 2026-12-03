'use client';

import type { DrawShape } from '@lichess-org/chessground/draw';
import {
  sideToMove,
  type GamePosition,
  type PositionEvaluation,
  type Score,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type JSX } from 'react';
import { Board, type BoardProps } from '../../board/board';
import type { BoardView } from '../../board/board-config';
import { useSquareWords } from '../../board/square-words';
import { isKey } from '../../board/squares';
import type { Engine } from '../../engine/engine';
import { openStockfish } from '../../engine/stockfish-engine';
import { Icon } from '../../line-icon';
import {
  AnalysisNotes,
  AnalysisResults,
  EngineControl,
  RunProgress,
} from './analysis-panel';
import { saveGameAnalysisAction } from './actions';
import { AdvantageBar } from './advantage-bar';
import { BestMoveLine, bestArrow } from './best-move';
import { EvalGraph } from './eval-graph';
import { GameMoves, moveText } from './game-moves';
import {
  useEngineRun,
  useSaveWhenDone,
  useViewerAnalysis,
  type SaveAnalysis,
  type ViewerAnalysis,
} from './use-viewer-analysis';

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

/**
 * Beside the board on a wide screen, under it on a phone: the better move,
 * the graph, the move list, then each side's summary and the credit.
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
      <BestMoveLine
        ply={ply}
        san={positions[ply + 1]?.san ?? null}
        next={analysis.moves[ply + 1]}
      />
      {evaluated > 1 && (
        <EvalGraph
          scores={scores}
          total={positions.length}
          ply={ply}
          onGoto={onGoto}
        />
      )}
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
 * The board with the advantage bar at its left edge (R-298): the bar is
 * as tall as the board and turns over with it.
 */
function BoardWithBar({
  view,
  score,
  describe,
}: {
  readonly view: BoardView;
  readonly score: Score | undefined;
  readonly describe: BoardProps['describe'];
}): JSX.Element {
  const t = useTranslations('games.game');
  return (
    <div className="flex items-stretch gap-2">
      <AdvantageBar score={score} orientation={view.orientation} />
      <div className="min-w-0 flex-1">
        <Board
          view={view}
          label={t('boardLabel')}
          describe={describe}
          onMove={() => undefined}
        />
      </div>
    </div>
  );
}

/**
 * Under or beside the move list: the board with its bar, the step buttons
 * and the engine switch with its run (R-298, R-299).
 */
function BoardColumn({
  positions,
  ply,
  orientation,
  viewer,
  engine,
  onGoto,
  fromSave,
}: {
  readonly positions: readonly GamePosition[];
  readonly ply: number;
  readonly orientation: 'white' | 'black';
  readonly viewer: ViewerAnalysis;
  readonly engine: ReturnType<typeof useEngineRun>;
  readonly onGoto: (ply: number) => void;
  readonly fromSave: boolean;
}): JSX.Element {
  const position = positions[ply];
  const describe = useSquareWords(position?.fen ?? '');
  if (position === undefined) return <></>;
  const arrow = bestArrow(viewer.analysis.moves[ply + 1]);
  const { status } = viewer.run;
  const total = positions.length - 1;
  // On a phone this column's parts are items of the page's own grid
  // (`contents`), so the pinned block stays while everything under it
  // scrolls; from lg it is the left column again (#478).
  return (
    <div className="contents lg:flex lg:flex-col lg:gap-3">
      <div className="sticky top-0 z-10 flex flex-col gap-2 bg-bg pb-2 lg:static lg:pb-0">
        <div className="mx-auto w-full max-w-[min(100%,42svh)] max-md:portrait:-mx-gutter max-md:portrait:w-auto max-md:portrait:max-w-none lg:max-w-none">
          <BoardWithBar
            view={boardView(position, orientation, arrow)}
            score={viewer.scores[ply]}
            describe={describe}
          />
        </div>
        <div className="flex items-center justify-between gap-2 lg:flex-col lg:items-stretch">
          <Steps ply={ply} last={total} goto={onGoto} />
          <EngineControl
            status={status}
            on={engine.on}
            onSwitch={engine.setOn}
          />
        </div>
        <RunProgress
          status={status}
          evaluated={viewer.evaluated}
          total={total}
        />
      </div>
      <AnalysisNotes
        status={status}
        evaluated={viewer.evaluated}
        total={total}
        on={engine.on}
        onRetry={viewer.start}
        fromSave={fromSave}
      />
    </div>
  );
}

/**
 * A stored game to step through (#434): the board on the player's side,
 * the step buttons and keys, and the move list. It plays nothing: the board
 * has no moves to offer. With the engine switched on (R-299) `openEngine`
 * (Stockfish by default) evaluates it in the browser, nearest the move on
 * screen first (R-297), and the advantage bar follows (R-298); a finished
 * analysis is sent to `save` once (R-289). A `saved` analysis, read by the
 * page for the session Player's own game, is shown at once, with no switch.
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
  const viewer = useViewerAnalysis(positions, openEngine, saved, ply);
  const { run } = viewer;
  const engine = useEngineRun(viewer, saved !== null);
  useSaveWhenDone(id, run, positions.length, save);
  const position = positions[ply];
  if (position === undefined) return <></>;
  return (
    <section className="grid gap-3 lg:gap-4 lg:grid-cols-[minmax(0,32rem)_minmax(0,1fr)]">
      <BoardColumn
        positions={positions}
        ply={ply}
        orientation={orientation}
        viewer={viewer}
        engine={engine}
        onGoto={setPly}
        fromSave={saved !== null}
      />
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
