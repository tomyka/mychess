import { gamesAgainst, type Side } from '@mychess/chess';
import { useEffect, useMemo, useState } from 'react';
import type { SearchSnapshot } from '../../server/fide-search';
import type { PrepRowsState } from '../../server/prep';
import { prepRowsAction } from './actions';

type FoundGame = SearchSnapshot['games'][number];

/** How many games have one ECO code and opening name: what the server matches by. */
interface GameCount {
  readonly eco: string | null;
  readonly opening: string | null;
  readonly count: number;
}

/** `games` counted by ECO code and opening name, in the order first met. */
function countsOf(games: readonly FoundGame[]): GameCount[] {
  const counts = new Map<string, GameCount>();
  for (const { eco, opening } of games) {
    const key = JSON.stringify([eco, opening]);
    const count = (counts.get(key)?.count ?? 0) + 1;
    counts.set(key, { eco, opening, count });
  }
  return [...counts.values()];
}

/** The panel's rows as they stand: asked for, answered, or the ask failed. */
export type PrepRowsLoad =
  { readonly kind: 'loading' } | { readonly kind: 'failed' } | PrepRowsState;

interface Answer {
  /** The request it answers, with the attempt it came from. */
  readonly key: string;
  readonly load: PrepRowsLoad;
}

/**
 * The Prepare panel's rows for the Player of `side` against the
 * opponent's `games` (R-326): the games the opponent played with the
 * other colour, counted by opening, sent to the server, which matches
 * them with the Player's repertoires. Asked again only when the counts or
 * the side change (a poll that finds no new game asks nothing), or on
 * `retry` after a failure.
 */
export function usePrepRows(
  side: Side,
  games: readonly FoundGame[],
): { readonly load: PrepRowsLoad; readonly retry: () => void } {
  const request = useMemo(
    () => JSON.stringify({ side, games: countsOf(gamesAgainst(games, side)) }),
    [side, games],
  );
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const key = `${String(attempt)} ${request}`;
  useEffect(() => {
    let live = true;
    const input: unknown = JSON.parse(request);
    const settle = (load: PrepRowsLoad): void => {
      if (live) setAnswer({ key, load });
    };
    prepRowsAction(input).then(settle, () => {
      settle({ kind: 'failed' });
    });
    return () => {
      live = false;
    };
  }, [key, request]);
  return {
    load: answer?.key === key ? answer.load : { kind: 'loading' },
    retry: () => {
      setAttempt((n) => n + 1);
    },
  };
}
