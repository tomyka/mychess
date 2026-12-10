import { otherSide } from '@mychess/chess';
import type { PlayerOutcome } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import { gamePath, gamesListPath, type GamesQuery } from '../../lib/routes';
import type { GameRow } from '../../server/imported-games';
import { SECONDARY_BUTTON } from '../buttons';
import { CARD } from '../surfaces';
import { AddGamesSheet, type LichessSource } from './add-games-sheet';
import { useGameDate } from './game-date';
import { hasQuery } from './games-query-form';
import { Opening } from './opening';
import { SIDE_SWATCH } from './side-swatch';

/**
 * The result as a stripe on the row's start edge (#484): green won, red
 * lost, grey drew, dashed when unfinished. The word beside it says the
 * same without colour.
 */
const STRIPE: Record<PlayerOutcome, string> = {
  win: 'border-l-4 border-l-success',
  draw: 'border-l-4 border-l-border-strong',
  loss: 'border-l-4 border-l-error',
  unknown: 'border-l-4 border-dashed border-l-border-strong',
};

/** The result word, in the stripe's colour. */
const RESULT_WORD: Record<PlayerOutcome, string> = {
  win: 'font-semibold text-success',
  draw: 'font-semibold text-fg-muted',
  loss: 'font-semibold text-error',
  unknown: 'font-semibold text-fg-muted',
};

/**
 * My games' rows, newest first, each opening its game (#434): two lines on
 * a phone, a table from md (#484); "Show more" while the query matches more
 * than are shown.
 */
export function GamesList({
  games,
  total,
  query,
  lichess,
}: {
  readonly games: readonly GameRow[];
  readonly total: number;
  readonly query: GamesQuery;
  readonly lichess: LichessSource;
}): JSX.Element {
  const t = useTranslations('games');
  if (games.length === 0) {
    return <NoGames filtered={hasQuery(query)} lichess={lichess} />;
  }
  return (
    <div className="flex flex-col gap-3">
      <ul
        className={`${CARD} flex flex-col divide-y divide-border overflow-hidden md:hidden`}
      >
        {games.map((game) => (
          <GameItem key={game.id} game={game} />
        ))}
      </ul>
      <GameTable games={games} />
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

/** Nothing to list: the section's explanation and Add games, or that no game matches. */
function NoGames({
  filtered,
  lichess,
}: {
  readonly filtered: boolean;
  readonly lichess: LichessSource;
}): JSX.Element {
  const t = useTranslations('games');
  if (filtered) {
    return <p className="text-fg-muted">{t('noneMatch')}</p>;
  }
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-fg-muted">{t('empty')}</p>
      <AddGamesSheet lichess={lichess} look="full" />
    </div>
  );
}

/** What a row shows, worded: the opponent, the date and the result. */
function useRowText(game: GameRow): {
  readonly opponent: string;
  readonly date: string;
  readonly result: string;
  readonly side: string;
} {
  const t = useTranslations('games');
  return {
    opponent: game[otherSide(game.side)],
    date: useGameDate(game.playedOn, t('row.unknownDate')),
    result: t(`outcome.${game.outcome}`),
    side: game.side === 'white' ? t('row.asWhite') : t('row.asBlack'),
  };
}

/**
 * A game on a phone (#484), the whole row its link: the opponent and the
 * date, then the result, the opening and the player's side, with the
 * result's stripe on the start edge.
 */
function GameItem({ game }: { readonly game: GameRow }): JSX.Element {
  const t = useTranslations('games');
  const text = useRowText(game);
  return (
    <li>
      <Link
        href={gamePath(game.id)}
        className={`${STRIPE[game.outcome]} flex min-h-touch flex-col gap-1 py-3 pr-4 pl-3`}
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 font-semibold break-words">
            {t('row.vs', { name: text.opponent })}
          </span>
          <span className="shrink-0 text-sm text-fg-muted">{text.date}</span>
        </span>
        <span className="flex items-center justify-between gap-3 text-sm">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <span className={RESULT_WORD[game.outcome]}>{text.result}</span>
            <Opening eco={game.eco} opening={game.opening} as="span" />
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span aria-hidden="true" className={SIDE_SWATCH[game.side]} />
            {text.side}
          </span>
        </span>
      </Link>
    </li>
  );
}

const HEAD = 'px-3 py-2 text-left text-sm font-medium text-fg-muted';
const CELL = 'px-3 py-2';

/** The games as a table from md (#484); the opponent's link covers its row. */
function GameTable({
  games,
}: {
  readonly games: readonly GameRow[];
}): JSX.Element {
  const t = useTranslations('games.table');
  return (
    <div className={`${CARD} hidden overflow-hidden md:block`}>
      <table className="w-full border-collapse">
        <caption className="sr-only">{t('caption')}</caption>
        <thead className="border-b border-border">
          <tr>
            <th scope="col" className={HEAD}>
              {t('result')}
            </th>
            <th scope="col" className={HEAD}>
              {t('date')}
            </th>
            <th scope="col" className={HEAD}>
              {t('opponent')}
            </th>
            <th scope="col" className={HEAD}>
              {t('opening')}
            </th>
            <th scope="col" className={HEAD}>
              {t('side')}
            </th>
            <th scope="col" className={HEAD}>
              {t('event')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {games.map((game) => (
            <GameTableRow key={game.id} game={game} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One game as a table row; the whole row opens it. */
function GameTableRow({ game }: { readonly game: GameRow }): JSX.Element {
  const text = useRowText(game);
  return (
    <tr className="relative hover:bg-sunken">
      <td className={`${STRIPE[game.outcome]} ${CELL} text-sm`}>
        <span className={RESULT_WORD[game.outcome]}>{text.result}</span>
      </td>
      <td className={`${CELL} text-sm whitespace-nowrap`}>{text.date}</td>
      <td className={`${CELL} font-semibold`}>
        <Link
          href={gamePath(game.id)}
          className="outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:ring-inset"
        >
          {text.opponent}
        </Link>
      </td>
      <td className={CELL}>
        <Opening eco={game.eco} opening={game.opening} as="span" />
      </td>
      <td className={`${CELL} text-sm`}>
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className={SIDE_SWATCH[game.side]} />
          {text.side}
        </span>
      </td>
      <td className={`${CELL} text-sm text-fg-muted`}>{game.event}</td>
    </tr>
  );
}
