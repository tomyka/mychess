import {
  canPractise,
  canSelfTest,
  percentLearned,
  type Standing,
} from '@mychess/chess';
import { assignmentBadges, deadlineNearness } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import {
  practicePath,
  ROUTES,
  selfTestPath,
  trainingPath,
} from '../../lib/routes';
import { AssignmentBadges } from '../assignment-badges';
import { COMPACT_PRIMARY, COMPACT_TONAL } from '../buttons';
import { TEXT_LINK } from '../settings/styles';
import { StandingLine } from '../standing-line';
import { useShortDeadline } from '../use-deadline';
import type {
  RepertoireTraining,
  TrainNow,
} from '../../lib/repertoire-training';
import type { ScreenState } from './screen-state';

/** What of the view decides whether there is a row: its mode and variations. */
type SummaryState = Pick<ScreenState, 'mode' | 'graph'>;

/** What the assigned view's status strip says (spec, Header). */
export interface SummaryAssignment {
  readonly coachName: string;
  /** The effective deadline, `YYYY-MM-DD`, or null (R-16). */
  readonly deadline: string | null;
  /** The page's day, `YYYY-MM-DD` in Vilnius, read on the server. */
  readonly today: string;
  /** Decided by the domain as of the page load (R-51). */
  readonly overdue: boolean;
  readonly paused: boolean;
}

/** Whether there is a share learned to show: a standing with own moves. */
const hasProgress = (standing: Standing | undefined): standing is Standing =>
  standing !== undefined && percentLearned(standing.counts) !== null;

/** Whether Review or the daily-limit line has anything to show. */
const hasTrainLinks = (training: TrainNow | undefined): boolean =>
  training !== undefined && (training.counts.due > 0 || training.limitReached);

/** One wording of the daily-limit line: its sentence and its link's words. */
interface LimitWords {
  readonly sentence:
    'training.repertoire.limitReached' | 'repertoires.summary.limitDone';
  readonly link:
    'training.repertoire.limitSettings' | 'repertoires.summary.limitChange';
}

/** The daily-limit line in `words`, with the link to the setting; shown where `visibility` says. */
function LimitLine({
  words,
  count,
  visibility,
}: {
  readonly words: LimitWords;
  readonly count: number;
  readonly visibility: string;
}): JSX.Element {
  const t = useTranslations();
  return (
    <p className={`text-sm text-fg-muted ${visibility}`}>
      {t(words.sentence, { count })}{' '}
      <Link href={ROUTES.trainingSettings} className={TEXT_LINK}>
        {t(words.link)}
      </Link>
    </p>
  );
}

/**
 * That today's variations are used (decision 11, R-269), leading to the
 * setting: the full sentence on a phone, one short line on a desktop
 * (R-256) in Learn variation's words for a variation refused today. The one
 * line that says it: the variation rows do not repeat it. One of the two is
 * `display: none` at each width.
 */
function LimitReached({ count }: { readonly count: number }): JSX.Element {
  return (
    <>
      <LimitLine
        words={{
          sentence: 'training.repertoire.limitReached',
          link: 'training.repertoire.limitSettings',
        }}
        count={count}
        visibility="lg:hidden"
      />
      <LimitLine
        words={{
          sentence: 'repertoires.summary.limitDone',
          link: 'repertoires.summary.limitChange',
        }}
        count={count}
        visibility="hidden lg:block"
      />
    </>
  );
}

/**
 * Review N for the whole repertoire (R-142) while moves are due, the
 * page's one filled button (R-264, R-275), then Practice over the whole
 * repertoire while it has tracked moves (R-320), and Test yourself while
 * it has own moves, tracked or not (R-321), both tonal; learning starts
 * from a variation (Learn variation, R-272). Once today's variations are
 * used while moves are left, a line says so and leads to the setting
 * (decision 11). On a phone these are items of the summary's one wrapping
 * row (`contents`); on a desktop a row of their own under the learned bar
 * (R-266).
 */
function TrainLinks({
  training,
  offers,
}: {
  readonly training: TrainNow;
  readonly offers: Offers;
}): JSX.Element {
  const t = useTranslations('repertoires.summary');
  const { repertoireId, counts, limitReached } = training;
  return (
    <div className="contents lg:flex lg:flex-wrap lg:items-center lg:gap-2">
      {counts.due > 0 ? (
        <Link
          href={trainingPath('review', repertoireId)}
          className={COMPACT_PRIMARY}
        >
          {t('review', { count: counts.due })}
        </Link>
      ) : null}
      {offers.practise ? (
        <Link href={practicePath(repertoireId)} className={COMPACT_TONAL}>
          {t('practice')}
        </Link>
      ) : null}
      {offers.selfTest ? (
        <Link href={selfTestPath(repertoireId)} className={COMPACT_TONAL}>
          {t('selfTest')}
        </Link>
      ) : null}
      {limitReached ? <LimitReached count={training.variationsPerDay} /> : null}
    </div>
  );
}

/**
 * "deadline Nov 30 · in 4 days" or "deadline today"; nothing without a deadline or
 * once overdue, where the Overdue pill says it instead (spec, Header).
 */
function useDueText(assignment: SummaryAssignment): string | null {
  const t = useTranslations('repertoires.summary');
  const date = useShortDeadline(assignment.today);
  const { deadline, today, overdue } = assignment;
  if (deadline === null || overdue) return null;
  // The days to it as the domain counts them; this strip draws no
  // urgency colour, so `near` is not used.
  const { days } = deadlineNearness(deadline, today);
  return days === 0
    ? t('deadlineToday')
    : t('deadlineIn', { date: date(deadline), days });
}

/**
 * The summary's second line: who assigned it · its deadline, then the
 * Overdue and Paused pills. No urgency colour before the deadline (spec,
 * Assigned status strip).
 */
function StatusStrip({
  assignment,
}: {
  readonly assignment: SummaryAssignment;
}): JSX.Element {
  const t = useTranslations('repertoires.summary');
  const due = useDueText(assignment);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      {/* One inline run, so " · " is spaced as in the text; the flex gap
          is only before the pills. */}
      <span>
        <span className="font-semibold">{assignment.coachName}</span>
        {due === null ? null : (
          <>
            <span aria-hidden="true" className="text-fg-muted">
              {t('separator')}
            </span>
            <span className="text-fg-muted">{due}</span>
          </>
        )}
      </span>
      <AssignmentBadges
        flags={assignmentBadges({
          audience: 'player',
          opened: true,
          overdue: assignment.overdue,
          paused: assignment.paused,
        })}
      />
    </div>
  );
}

/**
 * The share learned in the list card's words, with its bar on a desktop
 * only (R-256) and no due part (Review says it), then Review or the
 * daily-limit line: on one wrapping row on a phone; on a desktop the bar across the panel with
 * the words on its row, and the links on the row under it (R-266).
 */
function SummaryRow({
  standing,
  masteredShare,
  links,
  offers,
}: RowParts): JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 lg:flex-col lg:items-stretch lg:gap-2">
      {standing === undefined ? null : (
        <StandingLine
          standing={standing}
          due={0}
          bar="lg"
          masteredShare={masteredShare}
        />
      )}
      {links === undefined ? null : (
        <TrainLinks training={links} offers={offers} />
      )}
    </div>
  );
}

/** The sessions the links offer at any time, whatever is due. */
interface Offers {
  /** Practice: the repertoire has tracked moves (R-320). */
  readonly practise: boolean;
  /** Test yourself: the repertoire has own moves, tracked or not (R-321). */
  readonly selfTest: boolean;
}

const NO_OFFERS: Offers = { practise: false, selfTest: false };

/** The parts of no row: the builder and an empty repertoire. */
const NO_ROW: RowParts = {
  standing: undefined,
  masteredShare: null,
  links: undefined,
  offers: NO_OFFERS,
};

/** What the row shows: the share learned and the train links, each if any. */
interface RowParts {
  readonly standing: Standing | undefined;
  /** The repertoire's mastered share (R-322); null when it has none. */
  readonly masteredShare: number | null;
  readonly links: TrainNow | undefined;
  readonly offers: Offers;
}

/**
 * Practice and Test yourself are offered while the player may train the
 * repertoire now (R-320, R-321): always, not only when moves are due;
 * Practice with a tracked move, Test yourself with any own move.
 */
const offersOf = (
  trainable: TrainNow | undefined,
  standing: Standing | undefined,
): Offers =>
  trainable === undefined || standing === undefined
    ? NO_OFFERS
    : {
        practise: canPractise(standing.counts),
        selfTest: canSelfTest(standing.counts),
      };

/**
 * The row's parts. Builder mode and an empty repertoire have no row (spec,
 * Summary row); a paused assignment keeps its share learned (R-222) and its
 * loader gives it nothing to train (R-46).
 */
function rowParts(
  training: RepertoireTraining | undefined,
  state: SummaryState,
): RowParts {
  if (
    training === undefined ||
    state.mode === 'build' ||
    state.graph.variations.length === 0
  )
    return NO_ROW;
  const { standing, masteredShare } = training;
  const trainable = training.trainable ?? undefined;
  const offers = offersOf(trainable, standing);
  const offered = offers.practise || offers.selfTest;
  return {
    standing: hasProgress(standing) ? standing : undefined,
    masteredShare,
    links: offered || hasTrainLinks(trainable) ? trainable : undefined,
    offers,
  };
}

/** "3 gaps from your games" (R-323); nothing without one. */
function GapCount({ count }: { readonly count: number }): JSX.Element | null {
  const t = useTranslations('repertoires.gaps');
  if (count === 0) return null;
  return <p className="text-sm text-fg-muted">{t('count', { count })}</p>;
}

/**
 * The summary row, first in the panel (spec, Summary row): the share
 * learned, then Review for a player who trains it, on one
 * wrapping row; while browsing, how many gaps the player's own games show
 * (R-323); on an assignment, the status strip as a last line. Side
 * and variations are not repeated: the board and "Ch 1/6" say them. Nothing
 * when there is nothing to say, so the panel has no empty gap.
 */
export function SummaryLine({
  training,
  assignment,
  state,
  gaps = 0,
}: {
  /** The viewer's training as its page loaded; absent where they do not train it. */
  readonly training?: RepertoireTraining | undefined;
  readonly assignment?: SummaryAssignment | undefined;
  /** The view's mode and graph: the builder and an empty repertoire have no row. */
  readonly state: SummaryState;
  /** How many gaps from the viewer's own games it lists (R-323); none by default. */
  readonly gaps?: number;
}): JSX.Element | null {
  const parts = rowParts(training, state);
  const row = parts.standing !== undefined || parts.links !== undefined;
  const gapCount = state.mode === 'build' ? 0 : gaps;
  if (!row && assignment === undefined && gapCount === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      {row ? <SummaryRow {...parts} /> : null}
      <GapCount count={gapCount} />
      {assignment === undefined ? null : (
        <StatusStrip assignment={assignment} />
      )}
    </div>
  );
}
