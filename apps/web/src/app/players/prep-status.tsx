'use client';

import type { Side } from '@mychess/chess';
import { useFormatter, useTranslations } from 'next-intl';
import type { JSX } from 'react';
import type { PrepFlag, PrepRow } from '../../server/prep';
import type { PrepBadge } from './prep-ticks';

/** Each badge's colours: green for covered, amber for a gap, muted otherwise. */
const BADGE: Readonly<Record<PrepBadge, string>> = {
  covered: 'bg-success-subtle text-success',
  gap: 'bg-due-subtle text-due',
  notMet: 'bg-sunken text-fg-muted',
  unmatched: 'bg-sunken text-fg-muted',
};

/** How the Player's repertoire meets an opening, as a pill (R-328). */
export function Badge({ badge }: { readonly badge: PrepBadge }): JSX.Element {
  const t = useTranslations('fide.prep.badge');
  return (
    <span
      className={`shrink-0 rounded-pill px-2 text-xs font-semibold ${BADGE[badge]}`}
    >
      {t(badge)}
    </span>
  );
}

/** The flag of a family where the Player has no line. */
function Flag({
  flag,
  side,
}: {
  readonly flag: PrepFlag;
  readonly side: Side;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  return (
    <span className="self-start rounded-pill border border-due px-2 text-xs font-medium text-due">
      {flag.kind === 'after'
        ? t('noLineAfter', { line: flag.line })
        : t(`noRepertoire.${side}`)}
    </span>
  );
}

/**
 * What the Player's repertoire says of an opening (R-326): the lines that
 * meet it, a flag, that it never arises, or that the table does not hold
 * it.
 */
export function PrepDetails({
  row,
  side,
}: {
  readonly row: PrepRow;
  readonly side: Side;
}): JSX.Element {
  const t = useTranslations('fide.prep');
  const format = useFormatter();
  return (
    <>
      {row.lines.length === 0 ? null : (
        <span className="text-sm">
          {t('lines', {
            count: row.lines.length,
            names: format.list(row.lines, { type: 'unit' }),
          })}
        </span>
      )}
      {row.flag === null ? null : <Flag flag={row.flag} side={side} />}
      {row.notMet ? <span className="text-sm">{t('notMet')}</span> : null}
      {row.unmatched ? (
        <span className="text-sm">{t('notInTable')}</span>
      ) : null}
    </>
  );
}
