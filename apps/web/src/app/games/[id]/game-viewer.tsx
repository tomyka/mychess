'use client';

import { sideToMove, type GamePosition } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type JSX } from 'react';
import { Board } from '../../board/board';
import type { BoardView } from '../../board/board-config';
import { useSquareWords } from '../../board/square-words';
import { isKey } from '../../board/squares';
import { Icon } from '../../line-icon';
import { GameMoves, moveText } from './game-moves';

const STEP_BUTTON =
  'inline-flex min-h-touch min-w-touch items-center justify-center rounded-control border border-border-strong bg-surface text-fg disabled:opacity-60';

const START_ICON = 'M7 6v12M17 6l-6 6 6 6';
const BACK_ICON = 'M15 6l-6 6 6 6';
const NEXT_ICON = 'M9 6l6 6-6 6';
const END_ICON = 'M17 6v12M7 6l6 6-6 6';

/** The board of a stored position: the player's side below, nothing to move. */
function boardView(
  position: GamePosition,
  orientation: 'white' | 'black',
): BoardView {
  return {
    fen: position.fen,
    orientation,
    turnColor: sideToMove(position.fen) === 'w' ? 'white' : 'black',
    check: position.check,
    lastMove: position.lastMove.filter(isKey),
    dests: new Map(),
    shapes: [],
    autoShapes: [],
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
 * A stored game to step through (#434): the board on the player's side,
 * the step buttons and keys, and the move list. It plays nothing: the board
 * has no moves to offer.
 */
export function GameViewer({
  positions,
  orientation,
}: {
  readonly positions: readonly GamePosition[];
  readonly orientation: 'white' | 'black';
}): JSX.Element {
  const t = useTranslations('games.game');
  const [ply, setPly] = useState(0);
  const last = positions.length - 1;
  useStepKeys(last, setPly);
  const position = positions[ply];
  const describe = useSquareWords(position?.fen ?? '');
  if (position === undefined) return <></>;
  return (
    <section className="grid gap-4 lg:grid-cols-[minmax(0,32rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-3">
        <Board
          view={boardView(position, orientation)}
          label={t('boardLabel')}
          describe={describe}
          onMove={() => undefined}
        />
        <Steps ply={ply} last={last} goto={setPly} />
      </div>
      <GameMoves positions={positions} ply={ply} onGoto={setPly} />
      <p role="status" className="sr-only">
        {position.san === null
          ? t('startPosition')
          : moveText(ply, position.san)}
      </p>
    </section>
  );
}
