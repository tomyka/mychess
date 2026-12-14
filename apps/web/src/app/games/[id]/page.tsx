import { chesscomGameAddress, lichessGameAddress } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { ROUTES } from '../../../lib/routes';
import { myGameAnalysis } from '../../../server/game-analysis';
import { myGame, type GameView } from '../../../server/imported-games';
import { requireOnboarded } from '../../../server/session';
import { ENGINE_FILES } from '../../engine/stockfish-engine';
import { PageHeader } from '../../shell/page-header';
import { CONTENT } from '../../surfaces';
import { useGameDate } from '../game-date';
import { Opening } from '../opening';
import { OutcomeBadge } from '../outcome-badge';
import { GameActions } from './game-actions';
import { GameViewer } from './game-viewer';

/**
 * One of the player's stored games (#434): the board to step through, its
 * moves, its saved analysis if any (R-289), and what to change about it.
 * A game that is not the session player's, a malformed id included, is a
 * 404. The analysis is read for the game the server loaded, never for
 * anything from the browser.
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
  const saved = await myGameAnalysis(account, game);
  return (
    <main className={`${CONTENT} gap-6`}>
      {saved === null && <EngineWarmUp />}
      <GameHeader game={game} />
      <GameViewer
        id={game.id}
        positions={game.positions}
        orientation={game.side}
        saved={saved}
      />
      <SourceLink game={game} />
      <GameActions id={game.id} side={game.side} played={game.played} />
    </main>
  );
}

/**
 * Lets the browser fetch the engine before the engine is switched on, for a game with no
 * saved analysis (#473): the files only, no worker starts. React places
 * the links in the head.
 */
function EngineWarmUp(): JSX.Element {
  return (
    <>
      <link rel="prefetch" href={ENGINE_FILES.worker} />
      <link rel="prefetch" href={ENGINE_FILES.wasm} />
    </>
  );
}

/**
 * The address of a game imported from Lichess or Chess.com (#436), or null
 * when it has none the domain's rule allows: the id comes from the stored
 * row, so no other becomes a link.
 */
function sourceAddress(game: GameView): string | null {
  if (game.sourceGameId === null) return null;
  if (game.source === 'lichess') return lichessGameAddress(game.sourceGameId);
  if (game.source === 'chesscom') return chesscomGameAddress(game.sourceGameId);
  return null;
}

/** "Open on Lichess" or "Open on Chess.com" for a game imported from there, in a new tab. */
function SourceLink({ game }: { readonly game: GameView }): JSX.Element | null {
  const t = useTranslations();
  const address = sourceAddress(game);
  if (address === null) return null;
  return (
    <a
      href={address}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-touch items-center self-start text-accent underline"
    >
      {game.source === 'chesscom'
        ? t('games.game.openOnChesscom')
        : t('games.game.openOnLichess')}{' '}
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
