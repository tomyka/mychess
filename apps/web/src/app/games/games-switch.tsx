import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import { ROUTES } from '../../lib/routes';
import { SEGMENT, TRACK } from '../repertoires/side-filter';

/** The two parts of Games: My games and Opponents (#434). */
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
    <nav aria-label={t('switchLabel')} className={TRACK}>
      {items.map((item) => (
        <Link
          key={item.id}
          href={item.href}
          aria-current={item.id === current ? 'true' : undefined}
          className={SEGMENT}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
