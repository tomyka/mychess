import { needsYouToday, type Side } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useId, type JSX } from 'react';
import type { RepertoireCardData } from '../../server/repertoire-cards';
import { RepertoireCard } from '../repertoire-card/repertoire-card';
import { SideFilter } from './side-filter';

const EMPTY_KEY = { white: 'emptyWhite', black: 'emptyBlack' } as const;

/** Whether a card has its button today (R-246); teaching material never. */
const needsYou = (card: RepertoireCardData): boolean =>
  card.training !== null && needsYouToday(card.training);

/** One section of cards, two columns from md (R-249); none when empty (R-250). */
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
      <ul className="grid gap-3 md:grid-cols-2">
        {cards.map((card) => (
          <RepertoireCard key={card.id} card={card} now={now} />
        ))}
      </ul>
    </section>
  );
}

/**
 * My repertoires (R-242): the side filter, then "Needs you today" and "Up
 * to date", each in the cards' order (R-207, R-145), teaching material
 * last (R-247); one line when there is no repertoire at all.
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
    <div className="flex flex-col gap-4">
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
