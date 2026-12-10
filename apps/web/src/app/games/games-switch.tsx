import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import { ROUTES } from '../../lib/routes';

/**
 * A tab: the whole 44px target, its label underlined in the accent while
 * current (#484). Forced colours keep the underline as a border.
 */
const TAB =
  'flex min-h-touch items-center border-b-2 border-transparent px-1 font-semibold text-fg-muted hover:text-fg aria-[current=true]:border-accent aria-[current=true]:text-fg forced-colors:aria-[current=true]:border-[Highlight]';

/** The two parts of Games as tabs under its title: My games and Opponents (#434, #484). */
export function GamesSwitch({
  current,
}: {
  readonly current: 'mine' | 'opponents';
}): JSX.Element {
  const t = useTranslations('games');
  const items = [
    { id: 'mine', href: ROUTES.games, label: t('mine') },
    { id: 'opponents', href: ROUTES.opponents, label: t('opponents.title') },
  ] as const;
  return (
    <nav
      aria-label={t('switchLabel')}
      className="flex gap-6 border-b border-border"
    >
      {items.map((item) => (
        <Link
          key={item.id}
          href={item.href}
          aria-current={item.id === current ? 'true' : undefined}
          className={`${TAB} -mb-px`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
