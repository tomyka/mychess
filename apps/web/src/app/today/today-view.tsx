import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import type { TodayPage } from '../../server/today-page';
import { ForkOffers } from '../fork-offers';
import { CARD, CONTENT } from '../surfaces';
import { heroState } from './hero-state';
import { LinkedNotice } from './linked-notice';
import { PaceHintCard } from './pace-hint-card';
import { TodayCards } from './today-cards';
import { TodayHero } from './today-hero';

/**
 * Today (#381 part 2): after accepting an invite the linked notice
 * (R-234), then the greeting, the hero, the list of every trained
 * repertoire and the copies left to keep. One column on a phone (hero,
 * list, offers); from md two columns, the hero and offers on the left, the
 * list on the right. The first row is the hero's height (the list spans
 * both rows, so its height goes to the second), keeping the offers right
 * under the hero. The h1 is for screen readers; the hero's count is the
 * visual headline.
 */
export function TodayView({
  displayName,
  summary,
  paceHint,
  cards,
  offers,
  linked,
  now,
}: TodayPage & {
  /** When the page was read, for the cards' dates. */
  readonly now: Date;
}): JSX.Element {
  const t = useTranslations();
  const state = heroState({
    due: summary.due,
    learn: summary.learn,
    cards: cards.length,
  });
  return (
    <main className={`${CONTENT} gap-4`}>
      <h1 className="sr-only">{t('today.title')}</h1>
      {linked === null ? null : <LinkedNotice linked={linked} />}
      <p className="text-fg-muted">
        {t('app.greeting', { name: displayName })}
      </p>
      {/* One column at every width, capped at 720px, as My repertoires
          (R-311): the hero is wide enough for its forecast beside the count. */}
      <div className="flex w-full max-w-[720px] flex-col gap-4">
        <TodayHero state={state} summary={summary} />
        {paceHint === null ? null : <PaceHintCard hint={paceHint} />}
        {cards.length === 0 ? null : <TodayCards cards={cards} now={now} />}
        {offers.length === 0 ? null : (
          <div className={`${CARD} p-5`}>
            <ForkOffers offers={offers} />
          </div>
        )}
      </div>
    </main>
  );
}
