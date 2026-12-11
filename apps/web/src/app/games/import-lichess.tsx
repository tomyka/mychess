'use client';

import { useFormatter, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type JSX } from 'react';
import type { MessageKey } from '../../i18n/message-key';
import { SETTINGS_SCREENS } from '../../lib/routes';
import type { LichessImportOutcome } from '../../server/lichess-games';
import { SECONDARY_BUTTON } from '../buttons';
import { StatusLine } from '../status-line';
import { ImportSummary } from './import/import-summary';
import { importFromLichessAction } from './import-lichess-actions';

type Refused = Extract<LichessImportOutcome, { ok: false }>['refusal'];
type Imported = Extract<LichessImportOutcome, { ok: true }>['summary'];

/** The refusal reasons, each a message in the catalogue. */
type RefusalKey = Extract<MessageKey, Refused['reason']>;

/** The notes under a summary: the limit was hit, games were left out. */
function Notes({
  summary,
}: {
  readonly summary: Imported;
}): JSX.Element | null {
  const t = useTranslations('games.importLichess');
  if (!summary.atLimit && summary.ignored === 0) return null;
  return (
    <div className="flex flex-col gap-1 text-fg-muted">
      {summary.atLimit ? (
        <p>{t('noteLimit', { count: summary.fetched })}</p>
      ) : null}
      {summary.ignored > 0 ? (
        <p>{t('noteIgnored', { count: summary.ignored })}</p>
      ) : null}
    </div>
  );
}

/** What the last press came to: its summary and notes, or the refusal's message. */
function Result({
  outcome,
}: {
  readonly outcome: LichessImportOutcome | null;
}): JSX.Element | null {
  const t = useTranslations();
  if (outcome === null) return null;
  if (!outcome.ok) {
    const key: RefusalKey = outcome.refusal.reason;
    return <StatusLine text={t(key)} tone="error" />;
  }
  return (
    <div className="flex flex-col gap-3">
      <ImportSummary summary={outcome.summary} />
      <Notes summary={outcome.summary} />
    </div>
  );
}

/** When the account last synced from Lichess, as the time since (#484). */
export interface LichessSyncTime {
  /** The last successful sync (ISO), null before the first. */
  readonly syncedAt: string | null;
  /** The server's now (ISO), so the server and the browser say the same. */
  readonly now: string;
}

/** "Last synced 2 hours ago", or that it never was. */
function SyncedLine({ syncedAt, now }: LichessSyncTime): JSX.Element {
  const t = useTranslations('games.importLichess');
  const format = useFormatter();
  return (
    <p className="text-sm text-fg-muted">
      {syncedAt === null
        ? t('neverSynced')
        : t('lastSynced', {
            time: format.relativeTime(new Date(syncedAt), new Date(now)),
          })}
    </p>
  );
}

/**
 * Sync from Lichess (#435), in the Add games sheet (#484): a button with
 * the last sync's time when a Lichess account is linked, a way to link one
 * when it is not. A press imports the linked account's new games, shows
 * what it came to, and refreshes the list (and the time).
 */
export function ImportLichess({
  linked,
  synced,
}: {
  readonly linked: boolean;
  readonly synced: LichessSyncTime;
}): JSX.Element {
  const t = useTranslations('games.importLichess');
  const router = useRouter();
  const [pending, start] = useTransition();
  const [outcome, setOutcome] = useState<LichessImportOutcome | null>(null);
  if (!linked) {
    return (
      <Link
        href={SETTINGS_SCREENS.signIn}
        className="self-start text-accent underline"
      >
        {t('connect')}
      </Link>
    );
  }
  return (
    <section className="flex flex-col items-start gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          start(async () => {
            const result = await importFromLichessAction();
            setOutcome(result);
            if (result.ok) router.refresh();
          });
        }}
        className={`${SECONDARY_BUTTON} w-full justify-start`}
      >
        {pending ? t('pending') : t('button')}
      </button>
      <SyncedLine syncedAt={synced.syncedAt} now={synced.now} />
      <p className="text-sm text-fg-muted">{t('hint')}</p>
      <Result outcome={outcome} />
    </section>
  );
}
