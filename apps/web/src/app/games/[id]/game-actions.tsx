'use client';

import type { GamePlayed } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition, type JSX } from 'react';
import { SECONDARY_BUTTON } from '../../buttons';
import { ConfirmedAction } from '../../confirmed-action';
import {
  deleteGameAction,
  flipGameSideAction,
  switchGamePlayedAction,
} from './actions';

const OTHER_SIDE = { white: 'black', black: 'white' } as const;
const PLAYED_FACT = { online: 'playedOnline', otb: 'playedOtb' } as const;
const MARK_OTHER = { online: 'markOtb', otb: 'markOnline' } as const;

/** A fact about the game and the button that switches it, then refreshes the page. */
function SwitchRow({
  fact,
  label,
  run,
}: {
  readonly fact: string;
  readonly label: string;
  readonly run: () => Promise<void>;
}): JSX.Element {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p>{fact}</p>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          start(async () => {
            await run();
            router.refresh();
          });
        }}
        className={SECONDARY_BUTTON}
      >
        {label}
      </button>
    </div>
  );
}

/**
 * What the player may do with a stored game: say which side they had (the
 * import may have guessed wrong), say whether it was played online or over
 * the board (#486), and delete it after a confirm (#434).
 */
export function GameActions({
  id,
  side,
  played,
}: {
  readonly id: string;
  readonly side: 'white' | 'black';
  readonly played: GamePlayed;
}): JSX.Element {
  const t = useTranslations('games');
  const sideName = (of: 'white' | 'black'): string =>
    of === 'white' ? t('row.asWhite') : t('row.asBlack');
  return (
    <section className="flex flex-col items-start gap-4">
      <SwitchRow
        fact={t('game.side', { side: sideName(side) })}
        label={t('game.flipTo', { side: sideName(OTHER_SIDE[side]) })}
        run={() => flipGameSideAction(id)}
      />
      <SwitchRow
        fact={t(`game.${PLAYED_FACT[played]}`)}
        label={t(`game.${MARK_OTHER[played]}`)}
        run={() => switchGamePlayedAction(id)}
      />
      <ConfirmedAction
        action={() => deleteGameAction(id)}
        fields={{}}
        label={t('game.delete')}
        question={t('game.confirmDelete')}
        confirm={t('game.confirm')}
        cancel={t('game.cancel')}
        look="danger"
      />
    </section>
  );
}
