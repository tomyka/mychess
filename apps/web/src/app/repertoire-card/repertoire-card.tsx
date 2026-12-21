import { totalMoves, type TodayAction } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, type JSX } from 'react';
import {
  assignedRepertoirePath,
  repertoireRoute,
  trainingPath,
} from '../../lib/routes';
import type {
  CardTraining,
  RepertoireCardData,
} from '../../server/repertoire-cards';
import { AssignmentBadges } from '../assignment-badges';
import { BoardThumbnail } from '../board/board-thumbnail';
import { COMPACT_TONAL } from '../buttons';
import { DeadlineLate } from '../deadline-late';
import { StateProgress } from '../state-progress';
import { CARD } from '../surfaces';
import { CardMeta, Tag, tagOf } from './card-meta';

/**
 * One surface per section holds the rows, divided by hairlines (R-311):
 * Today's list and each My repertoires group.
 */
export const ROW_LIST = `${CARD} flex flex-col divide-y divide-border px-4`;

/**
 * The row: the 40px board and its words, then the progress under them,
 * then the button at the right edge: beside the progress on a phone, so the
 * name keeps the row's width, and centred on the row from sm; relative so
 * the name link can cover it.
 */
const ROW =
  'relative grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 py-3';

/**
 * The name is the row's link; its ::after covers the row, so the row
 * opens the repertoire (R-243), and the focus ring goes round the whole
 * row. One line, ended by an ellipsis; the full name is in its title and
 * accessible name.
 */
const NAME_LINK =
  "max-w-full min-w-0 truncate text-base font-semibold after:absolute after:inset-0 after:rounded-control after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus";

/**
 * The one button, above the stretched link: compact and tonal, as it
 * belongs to the content, at the row's right edge.
 */
const ACTION = `${COMPACT_TONAL} relative z-10 col-start-3 row-start-2 self-end sm:row-span-2 sm:row-start-1 sm:self-center`;

/**
 * The card's one button (R-243, R-273): Review N, with the count its action
 * carries, or Learn 1 variation, whose learn session the server gives the
 * repertoire's variation in progress, else its next; none otherwise. The
 * domain decides the action (todayAction): it is null for a paused
 * assignment, and teaching material has no training at all.
 */
function CardAction({
  id,
  action,
  describedBy,
}: {
  readonly id: string;
  readonly action: TodayAction;
  readonly describedBy: string;
}): JSX.Element | null {
  const t = useTranslations('repertoireCard');
  if (action === null) return null;
  const label =
    action.kind === 'review'
      ? t('review', { count: action.count })
      : t('learnVariation');
  return (
    <Link
      href={trainingPath(action.kind, id)}
      aria-describedby={describedBy}
      className={ACTION}
    >
      {label}
    </Link>
  );
}

const hrefOf = (card: RepertoireCardData): string =>
  card.facts.kind === 'assigned'
    ? assignedRepertoirePath(card.id)
    : repertoireRoute(card.id);

/** Whether the row shows a progress: trained, with own moves. */
const hasProgress = (training: CardTraining | null): training is CardTraining =>
  training !== null && totalMoves(training.standing.counts) > 0;

/**
 * The name line: the name, its tag and an assignment's badges, which go
 * under a name too long to leave them room. Divs, not spans: an
 * assignment's badges are a list.
 */
function NameLine({
  card,
  nameId,
  describedBy,
}: {
  readonly card: RepertoireCardData;
  readonly nameId: string;
  readonly describedBy: string;
}): JSX.Element {
  const { facts } = card;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <Link
        id={nameId}
        href={hrefOf(card)}
        title={card.name}
        aria-describedby={describedBy}
        className={NAME_LINK}
      >
        {card.name}
      </Link>
      <Tag tag={tagOf(card)} />
      {facts.kind === 'assigned' ? (
        <AssignmentBadges flags={facts.badges} />
      ) : null}
    </div>
  );
}

/**
 * An assignment's late deadline estimate and its raise (R-317), across the
 * row under the rest; nothing when in time, learned or without a deadline.
 */
function LateLine({
  card,
}: {
  readonly card: RepertoireCardData;
}): JSX.Element | null {
  const { facts } = card;
  if (facts.kind !== 'assigned' || facts.late === null) return null;
  return (
    <div className="col-span-3 min-w-0 sm:col-span-2 sm:col-start-2">
      <DeadlineLate repertoireId={card.id} late={facts.late} />
    </div>
  );
}

/**
 * One repertoire on My repertoires or Today (R-241 to R-244, R-311) as a
 * flat row: a 40px board of its split position, then the name line, the
 * meta line, its progress where the account trains it, and its one button.
 * The name link, described by the meta and the progress counts, covers the
 * row.
 */
export function RepertoireCard({
  card,
  now,
}: {
  readonly card: RepertoireCardData;
  readonly now: Date;
}): JSX.Element {
  const nameId = useId();
  const metaId = useId();
  const standingId = useId();
  const { training } = card;
  const progress = hasProgress(training);
  return (
    <li className={ROW}>
      <BoardThumbnail
        positionKey={card.splitKey}
        orientation={card.side}
        className="w-10"
      />
      <div className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-1">
        <NameLine
          card={card}
          nameId={nameId}
          describedBy={progress ? `${metaId} ${standingId}` : metaId}
        />
        <CardMeta id={metaId} card={card} now={now} />
      </div>
      {progress ? (
        <div className="col-start-2 row-start-2 min-w-0">
          <StateProgress
            id={standingId}
            standing={training.standing}
            masteredShare={training.masteredShare}
          />
        </div>
      ) : null}
      {training === null ? null : (
        <CardAction
          id={card.id}
          action={training.action}
          describedBy={nameId}
        />
      )}
      <LateLine card={card} />
    </li>
  );
}
