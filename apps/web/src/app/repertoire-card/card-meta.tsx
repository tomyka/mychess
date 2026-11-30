import { vilniusDay } from '@mychess/domain';
import {
  useFormatter,
  useTranslations,
  type DateTimeFormatOptions,
} from 'next-intl';
import { Fragment, type JSX } from 'react';
import { CLOCK, shortDateFormat } from '../../lib/date-format';
import type {
  AssignedCardFacts,
  RepertoireCardData,
} from '../../server/repertoire-cards';
import { useDeadline } from '../use-deadline';

/** The pill after a card's name: Assigned or Own copy. */
type CardTag = 'assigned' | 'fork' | null;

/** Its own facts: an own repertoire's. */
type OwnFacts = Exclude<RepertoireCardData['facts'], AssignedCardFacts>;

/** The list's translator, which every meta part is worded by. */
type ListT = ReturnType<typeof useTranslations<'repertoires.list'>>;

/**
 * How "changed" shows a time (docs/design/repertoire-screen.md): today as a
 * 24-hour time, this year as day and month, older with the year.
 */
const changedFormat = (updatedAt: Date, now: Date): DateTimeFormatOptions =>
  vilniusDay(updatedAt) === vilniusDay(now)
    ? CLOCK
    : shortDateFormat(updatedAt, now);

/** An own card's facts after its size: its change, a fork's coach, assignees. */
const ownParts = (t: ListT, changed: string, facts: OwnFacts): string[] => [
  t('changed', { date: changed }),
  ...(facts.forkCoachName === null
    ? []
    : [t('forkOf', { coach: facts.forkCoachName })]),
  ...(facts.assignedTo > 0
    ? [t('assignedTo', { count: facts.assignedTo })]
    : []),
];

/** An assignment's coach and deadline (R-51), before its size. */
const assignedParts = (
  t: ListT,
  date: (day: string) => string,
  facts: AssignedCardFacts,
): string[] => [
  facts.coachName,
  facts.deadline === null
    ? t('noDeadline')
    : t('due', { date: date(facts.deadline) }),
];

/**
 * A card's meta line, whatever its kind: its side, then an own card's size,
 * change, fork coach and assignees, or an assignment's coach, deadline and
 * size.
 */
export function CardMeta({
  card,
  now,
  id,
}: {
  readonly card: RepertoireCardData;
  readonly now: Date;
  readonly id: string;
}): JSX.Element {
  const t = useTranslations('repertoires.list');
  const format = useFormatter();
  const date = useDeadline((day) => shortDateFormat(day, now));
  const { facts } = card;
  const size = t('meta', { chapters: card.chapters, moves: card.moves });
  const parts =
    facts.kind === 'assigned'
      ? [...assignedParts(t, date, facts), size]
      : [
          size,
          ...ownParts(
            t,
            format.dateTime(
              facts.updatedAt,
              changedFormat(facts.updatedAt, now),
            ),
            facts,
          ),
        ];
  return <MetaLine id={id} parts={[t(card.side), ...parts]} />;
}

const TAG_STYLE = {
  assigned: 'bg-accent-subtle text-accent',
  fork: 'bg-sunken text-fg-muted',
} as const;

const TAG_KEY = { assigned: 'tagAssigned', fork: 'tagFork' } as const;

/** A card's tag: Assigned for an assignment, Own copy for a fork, else none. */
export const tagOf = ({ facts }: RepertoireCardData): CardTag => {
  if (facts.kind === 'assigned') return 'assigned';
  return facts.forkCoachName === null ? null : 'fork';
};

/**
 * The pill after the name: Assigned or Own copy; none on an own card. The
 * same size as the badges beside it (assignment-badges.tsx).
 */
export function Tag({ tag }: { readonly tag: CardTag }): JSX.Element | null {
  const t = useTranslations('repertoires.list');
  if (tag === null) return null;
  return (
    <span
      className={`rounded-pill border border-transparent px-2 py-0.5 text-sm font-semibold ${TAG_STYLE[tag]}`}
    >
      {t(TAG_KEY[tag])}
    </span>
  );
}

/** The meta line, its parts separated by a middle dot. */
function MetaLine({
  id,
  parts,
}: {
  readonly id: string;
  readonly parts: readonly string[];
}): JSX.Element {
  const t = useTranslations('repertoires.list');
  return (
    <span id={id} className="text-sm text-fg-muted">
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index === 0 ? null : t('separator')}
          <span>{part}</span>
        </Fragment>
      ))}
    </span>
  );
}
