'use client';

import {
  nextDue,
  startState,
  type StartState,
  type TrackedMove,
  type TrainingDay,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useMemo, type JSX } from 'react';
import {
  assignedRepertoirePath,
  playersAfterPrepPath,
  repertoireRoute,
  ROUTES,
  trainingPath,
} from '../../lib/routes';
import { dayOf } from '../../lib/training-day';
import type { TrainingData } from '../../lib/training-data';
import type { FrameParts, TrainingLinks } from './drill';
import { EmptyPanel, type ScopedRepertoire } from './empty-panel';
import { LearnDrill } from './learn-drill';
import { ReviewDrill } from './review-drill';
import { sessionHeader } from './session-header';
import { SyncBanner } from './sync-banner';
import { TrainingFrame } from './training-frame';
import { useQueuedTracked, useResultSync } from './use-result-sync';

export interface TrainingScreenProps {
  readonly data: TrainingData;
  /** The session account: its result queue is kept under its id. */
  readonly accountId: string;
  /** The repertoire the page is scoped to (R-142), or null for all of them. */
  readonly repertoireId: string | null;
}

/**
 * Where a session at this scope leads out to: the repertoire's own page
 * (an assigned one has its own path, decision 11), or home; a prep check
 * back to the search it started from on Players (R-326).
 */
const linksFor = (
  scoped: ScopedRepertoire | null,
  prep: boolean,
): TrainingLinks => {
  if (prep)
    return {
      back: playersAfterPrepPath,
      learn: trainingPath('learn'),
      review: trainingPath('review'),
    };
  if (scoped === null)
    return {
      back: ROUTES.home,
      learn: trainingPath('learn'),
      review: trainingPath('review'),
    };
  return {
    back:
      scoped.kind === 'own'
        ? repertoireRoute(scoped.id)
        : assignedRepertoirePath(scoped.id),
    learn: trainingPath('learn', scoped.id),
    review: trainingPath('review', scoped.id),
  };
};

/**
 * The snapshot a learn session plans from, caught up with the moves the
 * browser learned but still queues (#330 decision 2), so they are not taught
 * again. A review keeps the snapshot: a queued move's Review in the browser
 * is only a placeholder, not the server's FSRS state, and it is not due for
 * a day anyway.
 */
const caughtUp = (
  data: TrainingData,
  queued: readonly TrackedMove[] | null,
): TrainingData =>
  data.mode !== 'learn' || queued === null || queued.length === 0
    ? data
    : { ...data, queued };

/**
 * What training opens on: chess's start state, or for a prep check
 * (R-326) its moves, nothing to check when the server found none.
 */
const startOf = (day: TrainingDay, data: TrainingData): StartState => {
  if (data.prep === undefined) return startState(day, data.mode, data.now);
  return data.prep.items.length > 0 ? { kind: 'drill' } : { kind: 'noMoves' };
};

/**
 * The training page (docs/design/training-screen.md): an empty state when
 * there is nothing to drill, else the mode's drill. It owns the result
 * queue, so the banner shows what waits from any drill, and catches the
 * snapshot up with the learned moves it still queues.
 */
export function TrainingScreen({
  data: snapshot,
  accountId,
  repertoireId,
}: TrainingScreenProps): JSX.Element {
  const t = useTranslations('training');
  const sync = useResultSync(accountId);
  const queued = useQueuedTracked(accountId);
  const data = useMemo(() => caughtUp(snapshot, queued), [snapshot, queued]);
  const day = useMemo(() => dayOf(data), [data]);
  // Decided from the snapshot, and again once the queue is read; never
  // from the drill's progress: a drill that empties its queue shows its
  // done summary, not an empty state.
  const start = useMemo(() => startOf(day, data), [day, data]);
  const scoped = data.entries.find((e) => e.id === repertoireId) ?? null;
  const links = linksFor(scoped, data.prep !== undefined);
  // The session's name, and the item asked under it (R-224).
  const header = (parts: FrameParts) =>
    sessionHeader({ data, scopedId: repertoireId }, parts.item, t);
  const frame = (parts: FrameParts): JSX.Element => (
    <TrainingFrame
      {...parts}
      {...header(parts)}
      backHref={links.back}
      side={data.prep?.side ?? scoped?.side ?? 'white'}
      banner={
        // A self-test sends nothing (R-321): it has no sync to report.
        data.mode === 'test' ? null : (
          <SyncBanner
            unsynced={sync.unsynced}
            onRetry={() => {
              sync.retry();
            }}
          />
        )
      }
    />
  );
  if (start.kind !== 'drill')
    return frame({
      panel: (
        <EmptyPanel
          state={start}
          nextDue={nextDue(day, data.now)}
          links={links}
          scoped={scoped}
        />
      ),
    });
  // Practice and a self-test are the review drill in their modes (R-320,
  // R-321).
  const Drill = data.mode === 'learn' ? LearnDrill : ReviewDrill;
  return (
    <Drill
      // A drill starts again from the caught-up day: its state is set once.
      key={data === snapshot ? 'snapshot' : 'caught-up'}
      data={data}
      day={day}
      sync={sync}
      links={links}
      frame={frame}
    />
  );
}
