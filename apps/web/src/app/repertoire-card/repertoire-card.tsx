import type { TodayAction } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, type JSX } from 'react';
import {
  assignedRepertoirePath,
  repertoireRoute,
  trainingPath,
} from '../../lib/routes';
import type { RepertoireCardData } from '../../server/repertoire-cards';
import { AssignmentBadges } from '../assignment-badges';
import { BoardThumbnail } from '../board/board-thumbnail';
import { TONAL_BUTTON } from '../buttons';
import { StandingLine } from '../standing-line';
import { CARD } from '../surfaces';
import { CardMeta, Tag, tagOf } from './card-meta';

/** The card: the board, then its words; relative so the name link can cover it. */
const CARD_ITEM = `${CARD} relative flex items-start gap-3 p-3`;

/**
 * The name is the card's link; its ::after covers the card, so the card
 * opens the repertoire (R-243), and the focus ring goes round the whole
 * card. Two lines at most; the full name is in its title and accessible
 * name.
 */
const NAME_LINK =
  "line-clamp-2 text-base font-semibold break-words after:absolute after:inset-0 after:rounded-card after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus";

/** The one button, above the stretched link; tonal, as it belongs to the content (Task 0). */
const ACTION = `${TONAL_BUTTON} relative z-10 self-start`;

/**
 * The card's one button (R-243): Review N, with the count its action
 * carries, or Learn N new, with the new moves of the chapter it learns
 * (`toLearn`); none otherwise. The domain decides the action
 * (todayAction): it is null for a paused assignment, and teaching material
 * has no training at all.
 */
function CardAction({
  id,
  action,
  toLearn,
  describedBy,
}: {
  readonly id: string;
  readonly action: TodayAction;
  readonly toLearn: number;
  readonly describedBy: string;
}): JSX.Element | null {
  const t = useTranslations('repertoireCard');
  if (action === null) return null;
  const label =
    action.kind === 'review'
      ? t('review', { count: action.count })
      : t('learnNew', { count: toLearn });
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

/**
 * One repertoire on My repertoires or Today (R-241 to R-244): a small board
 * of its split position, then the name line (the name, its tag and an
 * assignment's badges), the meta line, its standing where the account
 * trains it, and its one button. The name link, described by the meta and
 * standing, covers the card.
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
  const { training, facts } = card;
  return (
    <li className={CARD_ITEM}>
      <BoardThumbnail
        positionKey={card.splitKey}
        orientation={card.side}
        className="w-[72px] shrink-0 md:w-[88px]"
      />
      {/* Divs, not spans: an assignment's badges are a list. */}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            id={nameId}
            href={hrefOf(card)}
            title={card.name}
            aria-describedby={
              training === null ? metaId : `${metaId} ${standingId}`
            }
            className={NAME_LINK}
          >
            {card.name}
          </Link>
          <Tag tag={tagOf(card)} />
          {facts.kind === 'assigned' ? (
            <AssignmentBadges flags={facts.badges} />
          ) : null}
        </div>
        <CardMeta id={metaId} card={card} now={now} />
        {training === null ? null : (
          <>
            <span id={standingId}>
              <StandingLine standing={training.standing} due={training.due} />
            </span>
            <CardAction
              id={card.id}
              action={training.action}
              toLearn={training.toLearn}
              describedBy={nameId}
            />
          </>
        )}
      </div>
    </li>
  );
}
