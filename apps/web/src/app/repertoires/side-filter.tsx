import { SIDES, type Side } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import { repertoiresListPath } from '../../lib/routes';

/** The sunken track, 44px high: full width on a phone, its own width from sm (Task 0). */
export const TRACK = 'flex rounded-control bg-sunken sm:self-start';

/**
 * A segment is the whole 44px target; its 4px transparent border, with the
 * fill clipped to the padding box, insets the chosen one's surface pill in
 * the track. The chosen one's 1px border-strong edge (inset-ring, 3:1 on
 * sunken) carries the choice, not the near-white fill alone. In forced
 * colors, where fills and rings are dropped, the chosen one's border
 * turns Highlight.
 */
export const SEGMENT =
  'flex min-h-touch flex-1 items-center justify-center rounded-control border-4 border-transparent bg-clip-padding px-3 text-sm font-semibold text-fg-muted sm:min-w-28 sm:flex-none aria-[current=true]:bg-surface aria-[current=true]:text-fg aria-[current=true]:inset-ring aria-[current=true]:inset-ring-border-strong forced-colors:border-[Canvas] forced-colors:aria-[current=true]:border-[Highlight]';

/** The filter's choices: All (null), then each side. */
const CHOICES: readonly (Side | null)[] = [null, ...SIDES];

/**
 * All / White / Black on My repertoires (R-242): links, so the server
 * filters, and the choice lives in the URL only (R-248).
 */
export function SideFilter({
  side,
}: {
  readonly side: Side | null;
}): JSX.Element {
  const t = useTranslations('repertoires.list');
  return (
    <nav aria-label={t('filter')} className={TRACK}>
      {CHOICES.map((choice) => (
        <Link
          key={choice ?? 'all'}
          href={repertoiresListPath(choice)}
          aria-current={choice === side ? 'true' : undefined}
          className={SEGMENT}
        >
          {choice === null ? t('all') : t(choice)}
        </Link>
      ))}
    </nav>
  );
}
