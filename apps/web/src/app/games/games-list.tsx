import { openingVariation } from '@mychess/chess';
import { useFormatter, useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import {
  gamePath,
  gamesListPath,
  ROUTES,
  type GamesQuery,
} from '../../lib/routes';
import type { GameRow } from '../../server/imported-games';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../buttons';
import { CARD } from '../surfaces';
import { OutcomeBadge } from './outcome-badge';

/** A side's swatch, in the piece colours (tokens.css). */
const SIDE_SWATCH: Record<GameRow['side'], string> = {
  white:
    'size-4 shrink-0 rounded-pill border border-piece-outline bg-piece-white',
  black:
    'size-4 shrink-0 rounded-pill border border-piece-outline bg-piece-black',
};

/** A game's date (`YYYY-MM-DD`, a calendar day) as the page's language writes it. */
const DATE_FORMAT = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
} as const;

const OPPONENT_OF: Record<GameRow['side'], 'black' | 'white'> = {
  white: 'black',
  black: 'white',
};

/**
 * My games' rows, newest first, each opening its game; "Show more" while
 * the filters match more than are shown (#434).
 */
export function GamesList({
  games,
  total,
  query,
}: {
  readonly games: readonly GameRow[];
  readonly total: number;
  readonly query: GamesQuery;
}): JSX.Element {
  if (games.length === 0) return <NoGames filtered={isFiltered(query)} />;
  return <Rows games={games} total={total} query={query} />;
}

const isFiltered = (query: GamesQuery): boolean =>
  query.side !== null || query.outcome !== null;

function Rows({
  games,
  total,
  query,
}: {
  readonly games: readonly GameRow[];
  readonly total: number;
  readonly query: GamesQuery;
}): JSX.Element {
  const t = useTranslations('games');
  return (
    <div className="flex flex-col gap-3">
      <ul className={`${CARD} flex flex-col divide-y divide-border`}>
        {games.map((game) => (
          <GameItem key={game.id} game={game} />
        ))}
      </ul>
      <p role="status" className="text-sm text-fg-muted">
        {t('shown', { shown: games.length, total })}
      </p>
      {games.length < total ? (
        <Link
          href={gamesListPath({ ...query, page: query.page + 1 })}
          className={`${SECONDARY_BUTTON} self-start`}
        >
          {t('more')}
        </Link>
      ) : null}
    </div>
  );
}

/** Nothing to list: the section's explanation and Add games, or that no game matches the filters. */
function NoGames({ filtered }: { readonly filtered: boolean }): JSX.Element {
  const t = useTranslations('games');
  if (filtered) {
    return <p className="text-fg-muted">{t('noneMatch')}</p>;
  }
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-fg-muted">{t('empty')}</p>
      <Link href={ROUTES.gamesImport} className={PRIMARY_BUTTON}>
        {t('add')}
      </Link>
    </div>
  );
}

/**
 * A stored game: when and where; the opponent with how it went for the
 * player; the player's side; the opening. The whole row opens the game.
 */
function GameItem({ game }: { readonly game: GameRow }): JSX.Element {
  const t = useTranslations('games');
  const format = useFormatter();
  const date =
    game.playedOn === null
      ? t('row.unknownDate')
      : format.dateTime(new Date(`${game.playedOn}T00:00:00Z`), DATE_FORMAT);
  return (
    <li>
      <Link
        href={gamePath(game.id)}
        className="flex min-h-touch flex-col gap-1 px-4 py-3"
      >
        <span className="text-sm text-fg-muted">
          {date} · {game.event}
        </span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold">
            {t('row.vs', { name: game[OPPONENT_OF[game.side]] })}
          </span>
          <OutcomeBadge
            outcome={game.outcome}
            label={t(`outcome.${game.outcome}`)}
          />
        </span>
        <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Opening eco={game.eco} opening={game.opening} />
          <span className="flex items-center gap-2 text-sm">
            <span aria-hidden="true" className={SIDE_SWATCH[game.side]} />
            {game.side === 'white' ? t('row.asWhite') : t('row.asBlack')}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** A game's opening: the ECO code and the name, as the Opponents list writes it. */
function Opening({
  eco,
  opening,
}: {
  readonly eco: string | null;
  readonly opening: string | null;
}): JSX.Element | null {
  const text = [eco, openingVariation(opening) ?? opening]
    .filter((part) => part !== null)
    .join(' ');
  return text === '' ? null : <span className="text-sm">{text}</span>;
}
