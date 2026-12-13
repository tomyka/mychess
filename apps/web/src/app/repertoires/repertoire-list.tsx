import type { Side } from '@mychess/chess';
import { openingGroups, type OpeningGroup } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import { useId, type JSX } from 'react';
import type { RepertoireCardData } from '../../server/repertoire-cards';
import { RepertoireCard, ROW_LIST } from '../repertoire-card/repertoire-card';
import { SideFilter } from './side-filter';

const EMPTY_KEY = { white: 'emptyWhite', black: 'emptyBlack' } as const;

/** Whether a card has its button today (R-246); teaching material never. */
const needsYou = (card: RepertoireCardData): boolean =>
  card.training !== null && card.training.action !== null;

/** One opening's rows under its name, in one surface (R-257, R-311). */
function OpeningGroupList({
  group,
  now,
}: {
  readonly group: OpeningGroup<RepertoireCardData>;
  readonly now: Date;
}): JSX.Element {
  const t = useTranslations('repertoires.list');
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <h3 id={titleId} className="text-sm font-semibold text-fg-muted">
        {group.opening ?? t('otherOpening')}
      </h3>
      <ul className={ROW_LIST}>
        {group.items.map((card) => (
          <RepertoireCard key={card.id} card={card} now={now} />
        ))}
      </ul>
    </section>
  );
}

/** One section of cards by opening (R-257, R-259); none when empty (R-250). */
function Section({
  title,
  cards,
  now,
}: {
  readonly title: string;
  readonly cards: readonly RepertoireCardData[];
  readonly now: Date;
}): JSX.Element | null {
  const titleId = useId();
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <h2 id={titleId} className="text-lg font-semibold">
        {title}
      </h2>
      {openingGroups(cards).map((group) => (
        <OpeningGroupList key={group.opening ?? ''} group={group} now={now} />
      ))}
    </section>
  );
}

/**
 * My repertoires (R-242): the side filter, then "Needs you today" and "Up
 * to date", each grouped by opening (R-257 to R-259) and in the cards'
 * order within a group (R-207, R-145), teaching material last (R-247);
 * one line when there is no repertoire at all. One column at every
 * width, capped at 720px (R-311, which reverses R-249).
 */
export function RepertoireList({
  cards,
  side,
  now,
}: {
  readonly cards: readonly RepertoireCardData[];
  readonly side: Side | null;
  readonly now: Date;
}): JSX.Element {
  const t = useTranslations('repertoires.list');
  if (cards.length === 0) return <p className="text-fg-muted">{t('empty')}</p>;
  const shown =
    side === null ? cards : cards.filter((card) => card.side === side);
  return (
    <div className="flex w-full max-w-[720px] flex-col gap-4">
      <SideFilter side={side} />
      {shown.length === 0 && side !== null ? (
        <p className="text-fg-muted">{t(EMPTY_KEY[side])}</p>
      ) : null}
      <Section title={t('needsYou')} cards={shown.filter(needsYou)} now={now} />
      <Section
        title={t('upToDate')}
        cards={shown.filter((card) => !needsYou(card))}
        now={now}
      />
    </div>
  );
}
