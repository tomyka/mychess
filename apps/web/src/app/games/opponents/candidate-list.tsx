'use client';

import type { FidePlayerHit } from '@mychess/integrations';
import { useTranslations } from 'next-intl';
import { useId, type JSX } from 'react';
import { TONAL_BUTTON } from '../../buttons';
import { CARD } from '../../surfaces';
import { submitByHand } from '../../submit-by-hand';

/** One candidate: who they are, and a button that searches their FIDE ID. */
function Candidate({
  player,
  pending,
  onPick,
}: {
  readonly player: FidePlayerHit;
  readonly pending: boolean;
  readonly onPick: (form: FormData) => void;
}): JSX.Element {
  const t = useTranslations('fide');
  const id = String(player.id);
  const facts =
    player.standardRating === null
      ? t('unrated', { id, federation: player.federation })
      : t('rated', {
          id,
          federation: player.federation,
          rating: player.standardRating,
        });
  return (
    <li>
      {/* method post: the ID never goes in the URL, as for a typed ID. */}
      <form
        method="post"
        onSubmit={submitByHand(onPick)}
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <input type="hidden" name="fideId" value={id} />
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold">
            {player.title === null ? '' : `${player.title} `}
            {player.name}
          </span>
          <span className="text-sm text-fg-muted">{facts}</span>
        </span>
        <button type="submit" disabled={pending} className={TONAL_BUTTON}>
          {t('pick')}
        </button>
      </form>
    </li>
  );
}

/**
 * The FIDE players a typed name matched (R-305), best match first, each with
 * a button that searches their games by FIDE ID. Several players can share
 * a name, so the federation, title and rating are shown to tell them apart;
 * none matching says how to go on.
 */
export function CandidateList({
  name,
  players,
  pending,
  onPick,
}: {
  readonly name: string;
  readonly players: readonly FidePlayerHit[];
  readonly pending: boolean;
  /** Searches the games of the picked player: the form carries `fideId`. */
  readonly onPick: (form: FormData) => void;
}): JSX.Element {
  const t = useTranslations('fide');
  const titleId = useId();
  if (players.length === 0)
    return (
      <p className={`${CARD} p-6 text-fg-muted`}>
        {t('noCandidates', { name })}
      </p>
    );
  return (
    <section
      aria-labelledby={titleId}
      className={`${CARD} flex flex-col gap-3 p-6`}
    >
      <h2 id={titleId} className="text-lg font-bold">
        {t('candidatesTitle', { name })}
      </h2>
      <ul className="flex flex-col gap-4">
        {players.map((player) => (
          <Candidate
            key={player.id}
            player={player}
            pending={pending}
            onPick={onPick}
          />
        ))}
      </ul>
    </section>
  );
}
