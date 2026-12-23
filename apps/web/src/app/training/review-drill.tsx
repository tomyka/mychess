'use client';

import { reviewProgress, selfTestScore } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import type { TrainingData } from '../../lib/training-data';
import type { DrillProps } from './drill';
import { DrillShell, type DrillShellProps } from './drill-shell';
import { HintButton } from './hint-button';
import {
  canHint,
  isRepeat,
  playedMoves,
  replaying,
  replyText,
  sessionCounts,
  type ReviewDrillState,
} from './review-drill-state';
import {
  SelfTestActions,
  SelfTestDone,
  type VariationTitleOf,
} from './self-test-done';
import { useReviewDrill, type ReviewDrill as Drill } from './use-review-drill';

type StatusKey = 'correct' | 'lapse' | 'hinted' | 'again' | 'prompt' | 'leadIn';

/** What the panel says about the current answer, or the line replaying to it (R-308). */
function statusOf(state: ReviewDrillState): StatusKey {
  if (replaying(state)) return 'leadIn';
  if (state.session.phase === 'correct') return 'correct';
  if (state.session.phase === 'replay') return 'lapse';
  if (state.session.hinted) return 'hinted';
  return isRepeat(state) ? 'again' : 'prompt';
}

/** The opponent's reply before the asked move, while it is asked. */
const replyOf = (state: ReviewDrillState): string | null =>
  state.shown === null || state.session.phase !== 'ask'
    ? null
    : replyText(state.shown);

/** A variation's title, as the page's entries name it. */
const titleIn =
  (data: TrainingData): VariationTitleOf =>
  (repertoireId, variationId) =>
    data.entries.find((e) => e.id === repertoireId)?.variationTitles[
      variationId
    ] ?? null;

/** What the shell does differently for a mode: a review's break, or a self-test's End and score. */
type ModeParts = Pick<DrillShellProps, 'rest' | 'onEnd' | 'finish'>;

/**
 * A self-test's parts (R-321): End finishes it on this screen, there is no
 * break, and once over its done frame is its score.
 */
function selfTestParts(
  drill: Drill,
  { data, day }: Pick<DrillProps, 'data' | 'day'>,
  back: string,
): ModeParts {
  if (drill.done === null) return { onEnd: drill.end };
  const score = selfTestScore(drill.state.session, day.repertoires);
  return {
    onEnd: drill.end,
    finish: {
      panel: (
        <SelfTestDone
          score={score}
          variationTitle={titleIn(data)}
          prepSide={data.prep?.side}
        />
      ),
      actions: (
        <SelfTestActions
          missed={score.missed.length}
          back={back}
          onRetest={drill.retest}
        />
      ),
    },
  };
}

/**
 * A review's break (R-303), offered between two asks after every
 * `breakEvery` Reviews; practice keeps it too.
 */
const reviewParts = (drill: Drill, data: TrainingData): ModeParts => ({
  rest: {
    every: data.breakEvery,
    ready:
      drill.next === null &&
      drill.state.session.phase === 'ask' &&
      !drill.state.replying,
    // The item loaded behind the break: its line replays once the
    // player is back (R-308).
    resume: drill.replayAgain,
  },
});

/**
 * The review drill (docs/design/training-screen.md): the Due Reviews one at
 * a time, each in its repertoire, its line replayed to it as it loads
 * (R-308, a press on the board or any key skips), until the done summary.
 * Its live line says the opponent's reply and the answer's result; Hint
 * sits under it.
 */
export function ReviewDrill({
  data,
  day,
  sync,
  links,
  frame,
  clock,
}: DrillProps): JSX.Element {
  const t = useTranslations('training.review');
  const drill = useReviewDrill({ data, day }, sync, clock);
  const { state } = drill;
  const status = statusOf(state);
  const reply = replyOf(state);
  const parts =
    data.mode === 'test'
      ? selfTestParts(drill, { data, day }, links.back)
      : reviewParts(drill, data);
  return (
    <DrillShell
      drill={drill}
      links={links}
      frame={frame}
      progress={reviewProgress(state.session)}
      counts={sessionCounts(state)}
      {...parts}
      onBoardPress={drill.skip}
      forecastBudget={data.reviewBudget}
      status={{ key: status, text: t(status) }}
      said={reply === null ? null : <p>{t('replied', { move: reply })}</p>}
      tools={
        <HintButton
          label={t('hint')}
          available={canHint(state)}
          onHint={drill.hint}
        />
      }
      line={{
        // With their signs, as every numbered move (R-268).
        moves: playedMoves(state),
        rootKey: state.shown?.line.rootKey,
      }}
    />
  );
}
