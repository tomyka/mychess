'use client';

import { LICHESS_GAME_URL } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import type { JSX, ReactNode } from 'react';
import type { SearchSnapshot } from '../../server/fide-search';
import { useGameDate } from '../games/game-date';
import { Opening } from '../games/opening';
import { OutcomeBadge } from '../games/outcome-badge';
import { SpeedIcon } from '../speed-icon';

type FoundGame = SearchSnapshot['games'][number];

/**
 * Only a Lichess game address, by the domain's rule, becomes a link. The
 * index keeps no other, so this is a second check at the point where the
 * address reaches the page.
 */
const LICHESS_GAME = new RegExp(LICHESS_GAME_URL);

/** Where the credit of the games' source and licence links (#348). */
const CREDIT_LINKS = {
  broadcasts: 'https://lichess.org/broadcast',
  licence: 'https://creativecommons.org/licenses/by-sa/4.0/',
} as const;

/** A game's Lichess link: a 44 px target, centred beside the opening. */
const GAME_LINK = 'inline-flex min-h-touch items-center text-accent underline';

/**
 * Level 4 of the drill-down (R-328): the chosen variation's games, newest
 * first, then the credit of their source and licence (#348).
 */
export function VariationGames({
  games,
}: {
  readonly games: readonly FoundGame[];
}): JSX.Element {
  return (
    <>
      <ul className="flex flex-col divide-y divide-border border-y border-border">
        {games.map((game) => (
          <GameItem key={game.url} game={game} />
        ))}
      </ul>
      <Credit />
    </>
  );
}

/** The games' source and licence (#348): Lichess broadcasts, CC BY-SA 4.0. */
function Credit(): JSX.Element {
  const t = useTranslations('fide');
  return (
    <p className="text-sm text-fg-muted">
      {t.rich('credit', {
        broadcasts: (chunks) => (
          <ExternalLink href={CREDIT_LINKS.broadcasts}>{chunks}</ExternalLink>
        ),
        licence: (chunks) => (
          <ExternalLink href={CREDIT_LINKS.licence}>{chunks}</ExternalLink>
        ),
      })}
    </p>
  );
}

function ExternalLink({
  href,
  children,
}: {
  readonly href: string;
  readonly children: ReactNode;
}): JSX.Element {
  const t = useTranslations('fide');
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent"
    >
      {/* Only the text is underlined, not the space before the hint. */}
      <span className="underline">{children}</span>{' '}
      <span className="sr-only">{t('newTab')}</span>
    </a>
  );
}

/**
 * A found game, compact on a phone (#347): when and where; its speed icon
 * (R-313), the opponent and the result; the opening with the Lichess link
 * beside it. The colour is the level 1 choice, so no game repeats it (F1).
 */
function GameItem({ game }: { readonly game: FoundGame }): JSX.Element {
  const t = useTranslations('fide');
  const { opponent } = game;
  const date = useGameDate(game.date, t('dateUnknown'));
  return (
    <li className="flex flex-col gap-1 py-2">
      <p className="text-sm text-fg-muted">
        {date} · {game.event}
      </p>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <SpeedIcon speed={game.speed} />
        <span className="font-semibold">
          {opponent.fideId === null
            ? t('opponent', { name: opponent.name })
            : t('opponentWithId', {
                name: opponent.name,
                id: String(opponent.fideId),
              })}
        </span>
        <OutcomeBadge outcome={game.outcome} label={t(game.outcome)} />
      </p>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <Opening eco={game.eco} opening={game.opening} as="p" />
        {LICHESS_GAME.test(game.url) ? (
          <a
            href={game.url}
            target="_blank"
            rel="noopener noreferrer"
            className={GAME_LINK}
          >
            {t('openOnLichess')} <span className="sr-only">{t('newTab')}</span>
          </a>
        ) : null}
      </div>
    </li>
  );
}
