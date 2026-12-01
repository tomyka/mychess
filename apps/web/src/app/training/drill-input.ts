'use client';

// What both drills share between the board and their state: the clock that
// stamps each result, the timer that runs their timed steps, and the way a
// move reaches them from the board or the promotion choice.
import type { Key } from '@lichess-org/chessground/types';
import type { BoardMove, Promotion } from '@mychess/chess';
import { useEffect, useState } from 'react';
import { movesBetween } from '../repertoire-view';

/** The `duration-feedback` token (tokens.css): an answer's flash, and a wrong move's hold. */
export const FEEDBACK_MS = 700;

/** The drill's time and result ids, so a test can fix them. */
export interface DrillClock {
  now(): Date;
  newId(): string;
}

export const BROWSER_CLOCK: DrillClock = {
  now: () => new Date(),
  newId: () => crypto.randomUUID(),
};

/**
 * Runs `step` after `ms` while `on` holds; a change of `on`, `step` or `key`
 * resets it. `key` tells apart one run of `on` from the next when `on` never
 * turns false between them.
 */
export function useTimer(
  on: boolean,
  ms: number,
  step: () => void,
  key = 0,
): void {
  useEffect(() => {
    if (!on) return undefined;
    const timer = setTimeout(step, ms);
    return () => {
      clearTimeout(timer);
    };
  }, [on, ms, step, key]);
}

/** A move from the board or the promotion choice. */
export interface MoveInput {
  /** A pawn's move to the last rank, waiting for its piece. */
  readonly promotion: readonly BoardMove[] | null;
  readonly onMove: (orig: Key, dest: Key) => void;
  readonly pick: (piece: Promotion) => void;
  readonly cancel: () => void;
}

/**
 * Where the moves go: the asked position's legal moves and what the drill
 * does with a move.
 */
export interface MoveTaker {
  /** The legal moves of the asked position. */
  readonly legal: readonly BoardMove[];
  /** Does the drill take a move from the board now? */
  readonly canPlay: boolean;
  readonly play: (move: BoardMove) => void;
  /** Puts a refused piece back on its square. */
  readonly putBack: () => void;
}

/** The drill's move input over `taker`, a promotion waiting for its piece. */
export function useMoveInput(taker: MoveTaker): MoveInput {
  const [promotion, setPromotion] = useState<readonly BoardMove[] | null>(null);
  return {
    promotion,
    onMove(orig, dest) {
      const options = movesBetween(taker.legal, orig, dest);
      const [only] = options;
      if (options.length > 1) setPromotion(options);
      else if (only !== undefined && taker.canPlay) taker.play(only);
      else taker.putBack();
    },
    pick(piece) {
      const move = promotion?.find((m) => m.promotion === piece);
      setPromotion(null);
      if (move !== undefined) taker.play(move);
    },
    cancel() {
      setPromotion(null);
      taker.putBack();
    },
  };
}
