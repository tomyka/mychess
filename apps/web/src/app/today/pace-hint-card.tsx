import type { PaceHint } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { COMPACT_PRIMARY, QUIET_ACTION } from '../buttons';
import { CARD } from '../surfaces';
import {
  acceptPaceHintAction,
  dismissPaceHintAction,
} from './pace-hint-actions';

/**
 * Today's suggestion to move a pace up or down (R-307): why, and two ways
 * on. Taking the pace and setting it aside are both a tap; nothing changes
 * by itself. The settings page is where the numbers are edited.
 */
export function PaceHintCard({
  hint,
}: {
  readonly hint: PaceHint;
}): JSX.Element {
  const t = useTranslations('training.today.paceHint');
  const names = useTranslations('training.settings.pace');
  return (
    <section
      aria-labelledby="pace-hint-title"
      className={`${CARD} flex flex-col gap-3 p-5`}
    >
      <h2 id="pace-hint-title" className="font-semibold">
        {t(hint.direction)}
      </h2>
      <p className="text-fg-muted">{t(hint.reason)}</p>
      <div className="flex flex-wrap items-center gap-3">
        <form action={acceptPaceHintAction}>
          <button type="submit" className={COMPACT_PRIMARY}>
            {t('accept', { pace: names(`${hint.to}.name`) })}
          </button>
        </form>
        <form action={dismissPaceHintAction}>
          <button type="submit" className={`${QUIET_ACTION} min-h-touch px-2`}>
            {t('dismiss')}
          </button>
        </form>
      </div>
    </section>
  );
}
