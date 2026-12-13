import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import { ROUTES, type GamesQuery } from '../../lib/routes';

/** The search and the filters set, worded, in the order the controls show them. */
function useActiveLabels(query: GamesQuery): string[] {
  const t = useTranslations('games.filters');
  const speed = useTranslations('games.speed');
  return [
    query.q === null ? null : t('searched', { q: query.q }),
    query.side === null ? null : t(query.side),
    query.outcome === null ? null : t(query.outcome),
    query.played === null ? null : t(query.played),
    query.speed === null ? null : speed(query.speed),
    query.opening,
  ].filter((label) => label !== null);
}

/**
 * Under My games' controls (#484): how many games are shown of how many
 * match, what the search and filters are, and Clear filters when any is set.
 */
export function GamesStatus({
  query,
  shown,
  total,
}: {
  readonly query: GamesQuery;
  readonly shown: number;
  readonly total: number;
}): JSX.Element {
  const t = useTranslations('games');
  const labels = useActiveLabels(query);
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
      <p role="status" className="text-fg-muted">
        {[t('shown', { shown, total }), ...labels].join(' · ')}
      </p>
      {labels.length === 0 ? null : (
        <Link href={ROUTES.games} className="text-accent underline">
          {t('filters.clear')}
        </Link>
      )}
    </div>
  );
}
