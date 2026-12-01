'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition, type JSX } from 'react';
import { SECONDARY_BUTTON } from '../../buttons';
import { ConfirmedAction } from '../../confirmed-action';
import { deleteGameAction, flipGameSideAction } from './actions';

const OTHER_SIDE = { white: 'black', black: 'white' } as const;

/**
 * What the player may do with a stored game: say which side they had (the
 * import may have guessed wrong), and delete it after a confirm (#434).
 */
export function GameActions({
  id,
  side,
}: {
  readonly id: string;
  readonly side: 'white' | 'black';
}): JSX.Element {
  const t = useTranslations('games');
  const router = useRouter();
  const [pending, start] = useTransition();
  const sideName = (of: 'white' | 'black'): string =>
    of === 'white' ? t('row.asWhite') : t('row.asBlack');
  return (
    <section className="flex flex-col items-start gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p>{t('game.side', { side: sideName(side) })}</p>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            start(async () => {
              await flipGameSideAction(id);
              router.refresh();
            });
          }}
          className={SECONDARY_BUTTON}
        >
          {t('game.flipTo', { side: sideName(OTHER_SIDE[side]) })}
        </button>
      </div>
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
