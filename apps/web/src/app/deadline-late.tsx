import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import type { LateDeadline } from '../lib/repertoire-training';
import { COMPACT_TONAL } from './buttons';
import { raiseForDeadlineAction } from './deadline-raise-actions';
import { PendingButton } from './pending-button';

/** The raise's button and, when even it is late, the estimate it gives. */
function Raise({
  repertoireId,
  raise,
}: {
  readonly repertoireId: string;
  readonly raise: NonNullable<LateDeadline['raise']>;
}): JSX.Element {
  const t = useTranslations('training.deadline');
  return (
    <>
      <form action={raiseForDeadlineAction.bind(null, repertoireId)}>
        <PendingButton className={COMPACT_TONAL}>
          {t('raise', { count: raise.perDay })}
        </PendingButton>
      </form>
      {raise.daysLate > 0 ? (
        <p className="text-fg-muted">
          {t('stillLate', { count: raise.perDay, days: raise.daysLate })}
        </p>
      ) : null}
    </>
  );
}

/**
 * An assignment the player would finish learning after its deadline at
 * their pace (R-317): how late, or that it never finishes at review only,
 * and one tap that raises its own variations a day just enough, at most 5;
 * the server works out the number again when it is tapped. Above a card's
 * stretched link, so the tap is the button's.
 */
export function DeadlineLate({
  repertoireId,
  late,
}: {
  readonly repertoireId: string;
  readonly late: LateDeadline;
}): JSX.Element {
  const t = useTranslations('training.deadline');
  return (
    <div className="relative z-10 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <p>
        {late.kind === 'never'
          ? t('never')
          : t('late', { days: late.daysLate })}
      </p>
      {late.raise === null ? null : (
        <Raise repertoireId={repertoireId} raise={late.raise} />
      )}
    </div>
  );
}
