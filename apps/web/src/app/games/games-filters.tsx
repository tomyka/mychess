import { SIDES, type Side } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import { gamesListPath, type GamesQuery } from '../../lib/routes';
import { SEGMENT, TRACK } from '../repertoires/side-filter';

type Outcome = GamesQuery['outcome'];

const SIDE_CHOICES: readonly (Side | null)[] = [null, ...SIDES];
const OUTCOME_CHOICES: readonly Outcome[] = [null, 'win', 'draw', 'loss'];

/**
 * My games' filters (#434): the side, then the result, as links so the
 * server filters and the choice lives in the URL. Each link keeps the other
 * filter and starts again at the first page.
 */
export function GamesFilters({
  query,
}: {
  readonly query: GamesQuery;
}): JSX.Element {
  const t = useTranslations('games.filters');
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      <nav aria-label={t('side')} className={TRACK}>
        {SIDE_CHOICES.map((side) => (
          <Link
            key={side ?? 'all'}
            href={gamesListPath({ ...query, side, page: 1 })}
            aria-current={side === query.side ? 'true' : undefined}
            className={SEGMENT}
          >
            {side === null ? t('all') : t(side)}
          </Link>
        ))}
      </nav>
      <nav aria-label={t('result')} className={TRACK}>
        {OUTCOME_CHOICES.map((outcome) => (
          <Link
            key={outcome ?? 'all'}
            href={gamesListPath({ ...query, outcome, page: 1 })}
            aria-current={outcome === query.outcome ? 'true' : undefined}
            className={SEGMENT}
          >
            {outcome === null ? t('all') : t(outcome)}
          </Link>
        ))}
      </nav>
    </div>
  );
}
