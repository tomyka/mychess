'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, type JSX } from 'react';
import { ROUTES } from '../../../lib/routes';
import type {
  AddGamesSummary,
  GameNotStored,
} from '../../../server/imported-games';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../buttons';
import { SECTION, SECTION_TITLE } from '../../settings/styles';

/**
 * One game left out: its number, its players when its tags were read, and
 * why, the limit named if any.
 */
function NotStoredItem({
  item,
}: {
  readonly item: GameNotStored;
}): JSX.Element {
  const t = useTranslations();
  const { game, players, reason, limit } = item;
  const why = t(reason, limit === undefined ? {} : { limit });
  return (
    <li className="break-words">
      {players === null
        ? t('games.import.notStoredNumbered', { game, reason: why })
        : t('games.import.notStoredNamed', { game, ...players, reason: why })}
    </li>
  );
}

/** The games the upload did not store, in game order. */
function NotStoredList({
  items,
}: {
  readonly items: readonly GameNotStored[];
}): JSX.Element {
  const t = useTranslations('games.import');
  const titleId = useId();
  return (
    <div className="flex flex-col gap-2">
      <h3 id={titleId} className="text-base font-semibold">
        {t('notStoredTitle')}
      </h3>
      <ul
        aria-labelledby={titleId}
        className="flex flex-col gap-1 rounded-card bg-error-subtle p-3 text-error"
      >
        {items.map((item) => (
          <NotStoredItem key={item.game} item={item} />
        ))}
      </ul>
    </div>
  );
}

export interface ImportSummaryProps {
  readonly summary: AddGamesSummary;
  /**
   * "Add more": back to an empty form. Without it the summary shows no
   * buttons, as where it sits already is My games.
   */
  readonly onMore?: () => void;
}

/**
 * What an upload came to: how many games were added and how many were
 * already stored, the games it could not store and why, and the room left.
 */
export function ImportSummary({
  summary,
  onMore,
}: ImportSummaryProps): JSX.Element {
  const t = useTranslations('games.import');
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={SECTION}>
      <h2 id={titleId} className={SECTION_TITLE}>
        {t('summaryTitle')}
      </h2>
      <div role="status" className="flex flex-col gap-1">
        <p>{t('added', { count: summary.added })}</p>
        <p>{t('duplicates', { count: summary.duplicates })}</p>
      </div>
      {summary.notStored.length === 0 ? null : (
        <NotStoredList items={summary.notStored} />
      )}
      <p className="text-fg-muted">
        {t('slotsLeft', { count: summary.slotsLeft })}
      </p>
      {onMore === undefined ? null : <Actions onMore={onMore} />}
    </section>
  );
}

/** Where to go on: to My games, or back to an empty form. */
function Actions({ onMore }: { readonly onMore: () => void }): JSX.Element {
  const t = useTranslations('games.import');
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Link href={ROUTES.games} className={PRIMARY_BUTTON}>
        {t('view')}
      </Link>
      <button type="button" onClick={onMore} className={SECONDARY_BUTTON}>
        {t('more')}
      </button>
    </div>
  );
}
