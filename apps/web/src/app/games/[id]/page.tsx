import { LICHESS_GAME_URL } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { ROUTES } from '../../../lib/routes';
import { myGame, type GameView } from '../../../server/imported-games';
import { requireOnboarded } from '../../../server/session';
import { PageHeader } from '../../shell/page-header';
import { CONTENT } from '../../surfaces';
import { useGameDate } from '../game-date';
import { Opening } from '../opening';
import { OutcomeBadge } from '../outcome-badge';
import { GameActions } from './game-actions';
import { GameViewer } from './game-viewer';

/**
 * One of the player's stored games (#434): the board to step through, its
 * moves, and what to change about it. A game that is not the session
 * player's, a malformed id included, is a 404.
 */
export default async function GamePage({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const { id } = await params;
  const game = await myGame(account, id);
  if (game === null) notFound();
  return (
    <main className={`${CONTENT} gap-6`}>
      <GameHeader game={game} />
      <GameViewer positions={game.positions} orientation={game.side} />
      <LichessLink game={game} />
      <GameActions id={game.id} side={game.side} />
    </main>
  );
}

/** A Lichess game's address, by the domain's rule; no other becomes a link. */
const LICHESS_GAME = new RegExp(LICHESS_GAME_URL);

/** The address of a game imported from Lichess, or null when it has none the rule allows. */
function lichessAddress(game: GameView): string | null {
  if (game.source !== 'lichess' || game.sourceGameId === null) return null;
  const address = `https://lichess.org/${game.sourceGameId}`;
  return LICHESS_GAME.test(address) ? address : null;
}

/**
 * "Open on Lichess" for a game imported from there, in a new tab. The id
 * comes from the stored row, so the domain's address rule is checked again
 * where it reaches the page, as the Opponents list does.
 */
function LichessLink({
  game,
}: {
  readonly game: GameView;
}): JSX.Element | null {
  const t = useTranslations();
  const address = lichessAddress(game);
  if (address === null) return null;
  return (
    <a
      href={address}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-touch items-center self-start text-accent underline"
    >
      {t('games.game.openOnLichess')}{' '}
      <span className="sr-only">{t('fide.newTab')}</span>
    </a>
  );
}

/** The players as the title; when, where, the opening and the outcome under it. */
function GameHeader({ game }: { readonly game: GameView }): JSX.Element {
  const t = useTranslations('games');
  const date = useGameDate(game.playedOn, t('row.unknownDate'));
  return (
    <PageHeader
      back={{ href: ROUTES.games, parent: t('mine') }}
      title={t('game.title', { white: game.white, black: game.black })}
    >
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-fg-muted">
        <span>
          {date} · {game.event}
        </span>
        <Opening eco={game.eco} opening={game.opening} as="span" />
        <OutcomeBadge
          outcome={game.outcome}
          label={t(`outcome.${game.outcome}`)}
        />
      </p>
    </PageHeader>
  );
}
