'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, useRef, useState, type JSX } from 'react';
import { addGamesPath } from '../../lib/routes';
import {
  COMPACT_PRIMARY,
  PRIMARY_BUTTON,
  QUIET_ACTION,
  SECONDARY_BUTTON,
} from '../buttons';
import { Sheet } from '../sheet';
import { ImportLichess, type LichessSyncTime } from './import-lichess';

/** The Lichess part of the sheet: whether an account is linked, and its last sync. */
export interface LichessSource {
  readonly linked: boolean;
  readonly synced: LichessSyncTime;
}

/** A way in: the whole row is the link. */
const SOURCE = `${SECONDARY_BUTTON} w-full justify-start`;

/**
 * Add games (#484): one button that opens one sheet with every way to add
 * games: a PGN file and pasted PGN (each on Add games, its field focused),
 * then the Lichess sync with its last sync time, or a way to link Lichess.
 * `look` is the header's compact button or the empty state's full one.
 */
export function AddGamesSheet({
  lichess,
  look,
}: {
  readonly lichess: LichessSource;
  readonly look: 'compact' | 'full';
}): JSX.Element {
  const t = useTranslations('games');
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const close = (): void => {
    setOpen(false);
  };
  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
        className={look === 'compact' ? COMPACT_PRIMARY : PRIMARY_BUTTON}
      >
        {t('add')}
      </button>
      <Sheet
        open={open}
        onClose={close}
        titleId={titleId}
        returnFocusRef={opener}
      >
        <div className="flex flex-col gap-4">
          <h2 id={titleId} className="text-xl font-semibold">
            {t('addSheet.title')}
          </h2>
          <Link href={addGamesPath('file')} className={SOURCE}>
            {t('addSheet.file')}
          </Link>
          <Link href={addGamesPath('paste')} className={SOURCE}>
            {t('addSheet.paste')}
          </Link>
          <ImportLichess linked={lichess.linked} synced={lichess.synced} />
          <button
            type="button"
            onClick={close}
            className={`${QUIET_ACTION} self-end`}
          >
            {t('addSheet.close')}
          </button>
        </div>
      </Sheet>
    </>
  );
}
