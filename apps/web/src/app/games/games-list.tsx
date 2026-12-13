import { otherSide } from '@mychess/chess';
import type { PlayerOutcome } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import { gamePath, gamesListPath, type GamesQuery } from '../../lib/routes';
import type { GameRow } from '../../server/imported-games';
import { SECONDARY_BUTTON } from '../buttons';
import { CARD } from '../surfaces';
import { useGameDate } from './game-date';
import { hasQuery } from './games-query-form';
import { Opening } from './opening';
import { SIDE_SWATCH } from './side-swatch';
import { SpeedIcon } from '../speed-icon';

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
}: {
  readonly games: readonly GameRow[];
  readonly total: number;
  readonly query: GamesQuery;
}): JSX.Element {
  const t = useTranslations('games');
  if (games.length === 0) {
    return (
      <p className="text-fg-muted">
        {hasQuery(query) ? t('noneMatch') : t('empty')}
      </p>
    );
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

/** What a row shows, worded: the opponent, the date, the result and the side. */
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

/** The player's side as its disc alone, named by the side (R-312). */
function SideDisc({
  game,
  name,
}: {
  readonly game: GameRow;
  readonly name: string;
}): JSX.Element {
  return (
    <span role="img" aria-label={name} className={SIDE_SWATCH[game.side]} />
  );
}

/**
 * A game on a phone (#484), the whole row its link: the speed (R-312), the
 * opponent and the date, then the result, the opening and the player's side
 * disc, with the result's stripe on the start edge. The opponent and the
 * opening keep to one line each.
 */
function GameItem({ game }: { readonly game: GameRow }): JSX.Element {
  const t = useTranslations('games');
  const text = useRowText(game);
  return (
    <li>
      <Link
        href={gamePath(game.id)}
        className={`${STRIPE[game.outcome]} flex min-h-touch flex-col gap-1 py-3 pr-4 pl-3`}
        data-outcome={game.outcome}
      >
        <span className="flex items-center gap-2">
          <SpeedIcon speed={game.speed} />
          <span className="min-w-0 flex-1 truncate font-semibold">
            {t('row.vs', { name: text.opponent })}
          </span>
          <span className="shrink-0 text-sm text-fg-muted">{text.date}</span>
        </span>
        <span className="flex items-center gap-2 text-sm">
          <span className={`${RESULT_WORD[game.outcome]} shrink-0`}>
            {text.result}
          </span>
          <span className="min-w-0 flex-1 truncate">
            <Opening eco={game.eco} opening={game.opening} as="span" />
          </span>
          <SideDisc game={game} name={text.side} />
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
            <th scope="col" className={`${HEAD} w-0`}>
              <span className="sr-only">{t('speed')}</span>
            </th>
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

/**
 * One game as a table row; the whole row opens it. The result's stripe is
 * on the row's start edge, at the speed icon.
 */
function GameTableRow({ game }: { readonly game: GameRow }): JSX.Element {
  const text = useRowText(game);
  return (
    <tr className="relative hover:bg-sunken">
      <td
        className={`${STRIPE[game.outcome]} ${CELL} w-0`}
        data-outcome={game.outcome}
      >
        <SpeedIcon speed={game.speed} />
      </td>
      <td className={`${CELL} text-sm`}>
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
      <td className={CELL}>
        <span className="flex items-center">
          <SideDisc game={game} name={text.side} />
        </span>
      </td>
      <td className={`${CELL} text-sm text-fg-muted`}>{game.event}</td>
    </tr>
  );
}
