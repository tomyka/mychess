'use client';

import type { RepertoireGraph } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, useState, type JSX } from 'react';
import type { RepertoireGap } from '../../lib/repertoire-gaps';
import { gamePath } from '../../lib/routes';
import { COMPACT_TONAL, QUIET_ACTION } from '../buttons';
import { TEXT_LINK } from '../settings/styles';
import { gapRows, type GapRow } from './gap-rows';

/** How many gaps show before "Show all" (R-323). */
export const GAPS_SHOWN = 10;

export interface GapsSectionProps {
  readonly graph: RepertoireGraph;
  /** The gaps from the player's own games, ranked, as the page loaded them. */
  readonly gaps: readonly RepertoireGap[];
  /**
   * "Add a line" on each gap, on the player's own repertoires only; absent
   * on an assigned one, which lists them read-only (R-21).
   */
  readonly onAdd?: ((gap: RepertoireGap) => void) | undefined;
}

/** One gap: the line to it, the opponent move, its games, the latest game, and Add a line. */
function GapItem({
  row,
  onAdd,
}: {
  readonly row: GapRow;
  readonly onAdd: GapsSectionProps['onAdd'];
}): JSX.Element {
  const t = useTranslations('repertoires.gaps');
  const { gap } = row;
  return (
    <li className="flex flex-col gap-1 border-t border-border pt-2 first:border-t-0 first:pt-0">
      <p className="break-words">
        <span className="text-fg-muted">{row.line}</span>{' '}
        <span className="font-semibold">{row.move}</span>
      </p>
      <div className="flex flex-wrap items-center gap-x-3 text-sm">
        <span className="text-fg-muted">
          {t('games', { count: gap.games })}
        </span>
        <Link href={gamePath(gap.lastGameId)} className={TEXT_LINK}>
          {t('latestGame')}
        </Link>
        {onAdd === undefined ? null : (
          <button
            type="button"
            className={COMPACT_TONAL}
            onClick={() => {
              onAdd(gap);
            }}
          >
            {t('addLine')}
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * "Gaps from your games" (R-323): opponent moves from the player's own
 * games that leave the repertoire where it holds other replies, most games
 * first, the top ten then "Show all". Nothing when there are none. The
 * player's own data (R-283): only their own pages show it.
 */
export function GapsSection({
  graph,
  gaps,
  onAdd,
}: GapsSectionProps): JSX.Element | null {
  const t = useTranslations('repertoires.gaps');
  const titleId = useId();
  const [all, setAll] = useState(false);
  const rows = gapRows(graph, gaps);
  if (rows.length === 0) return null;
  const shown = all ? rows : rows.slice(0, GAPS_SHOWN);
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2 rounded-card border border-border p-3"
    >
      <h2 id={titleId} className="font-bold">
        {t('title')}
      </h2>
      <p className="text-sm text-fg-muted">{t('intro')}</p>
      <ul className="flex flex-col gap-2">
        {shown.map((row) => (
          <GapItem
            key={`${row.gap.fromKey}|${row.gap.san}`}
            row={row}
            onAdd={onAdd}
          />
        ))}
      </ul>
      {shown.length < rows.length ? (
        <button
          type="button"
          className={`${QUIET_ACTION} self-start`}
          onClick={() => {
            setAll(true);
          }}
        >
          {t('showAll', { count: rows.length })}
        </button>
      ) : null}
    </section>
  );
}
