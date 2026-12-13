import { useTranslations } from 'next-intl';
import { useId, type JSX } from 'react';
import type { RepertoireCardData } from '../../server/repertoire-cards';
import { RepertoireCard, ROW_LIST } from '../repertoire-card/repertoire-card';

/**
 * Today's list of every repertoire the player trains, own and assigned
 * (R-221), each as the row My repertoires shows (R-244), in the order the
 * cards come: due ones first (R-207), then the learn order (R-145). Its own
 * heading, with no filter or sections (R-251); the rows sit in one surface,
 * divided by hairlines (R-311).
 */
export function TodayCards({
  cards,
  now,
}: {
  readonly cards: readonly RepertoireCardData[];
  readonly now: Date;
}): JSX.Element {
  const t = useTranslations('today');
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <h2 id={titleId} className="font-display text-xl font-bold">
        {t('repertoires')}
      </h2>
      <ul className={ROW_LIST}>
        {cards.map((card) => (
          <RepertoireCard key={card.id} card={card} now={now} />
        ))}
      </ul>
    </section>
  );
}
