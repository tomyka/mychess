'use client';

import { useFormatter, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type JSX } from 'react';
import type { MessageKey } from '../../i18n/message-key';
import { SETTINGS_SCREENS } from '../../lib/routes';
import type { ChesscomImportOutcome } from '../../server/chesscom-games';
import type { LichessImportOutcome } from '../../server/lichess-games';
import { SECONDARY_BUTTON } from '../buttons';
import { StatusLine } from '../status-line';
import { ImportSummary } from './import/import-summary';
import { importFromChesscomAction } from './import-chesscom-actions';
import { importFromLichessAction } from './import-lichess-actions';

/** An account games are synced from (#435, #436). */
export type AccountSource = 'lichess' | 'chesscom';

type Outcome = LichessImportOutcome | ChesscomImportOutcome;
type Refused = Extract<Outcome, { ok: false }>['refusal'];
type Imported = Extract<Outcome, { ok: true }>['summary'];

/** The refusal reasons, each a message in the catalogue. */
type RefusalKey = Extract<MessageKey, Refused['reason']>;

/** Each source's messages, where it is linked, and its import. */
const SOURCES = {
  lichess: {
    messages: 'games.importLichess',
    settings: SETTINGS_SCREENS.signIn,
    run: importFromLichessAction,
  },
  chesscom: {
    messages: 'games.importChesscom',
    settings: SETTINGS_SCREENS.chesscom,
    run: importFromChesscomAction,
  },
} as const satisfies Record<
  AccountSource,
  { messages: string; settings: string; run: () => Promise<Outcome> }
>;

type Namespace = (typeof SOURCES)[AccountSource]['messages'];

/**
 * The notes under a summary: the limit was hit, games were left out, a
 * Chess.com month too large to read was passed over (only Chess.com
 * skips months, #502).
 */
function Notes({
  summary,
  messages,
}: {
  readonly summary: Imported;
  readonly messages: Namespace;
}): JSX.Element | null {
  const t = useTranslations(messages);
  const chesscom = useTranslations('games.importChesscom');
  const { atLimit, ignored, skippedMonths } = summary;
  if (!atLimit && ignored === 0 && skippedMonths === 0) return null;
  return (
    <div className="flex flex-col gap-1 text-fg-muted">
      {atLimit ? <p>{t('noteLimit', { count: summary.fetched })}</p> : null}
      {ignored > 0 ? <p>{t('noteIgnored', { count: ignored })}</p> : null}
      {skippedMonths > 0 ? (
        <p>{chesscom('noteSkippedMonths', { count: skippedMonths })}</p>
      ) : null}
    </div>
  );
}

/** What the last press came to: its summary and notes, or the refusal's message. */
function Result({
  outcome,
  messages,
}: {
  readonly outcome: Outcome | null;
  readonly messages: Namespace;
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
      <Notes summary={outcome.summary} messages={messages} />
    </div>
  );
}

/** When the account last synced, as the time since (#484). */
export interface AccountSyncTime {
  /** The last successful sync (ISO), null before the first. */
  readonly syncedAt: string | null;
  /** The server's now (ISO), so the server and the browser say the same. */
  readonly now: string;
}

/** "Last synced 2 hours ago", or that it never was. */
function SyncedLine({
  synced,
  messages,
}: {
  readonly synced: AccountSyncTime;
  readonly messages: Namespace;
}): JSX.Element {
  const t = useTranslations(messages);
  const format = useFormatter();
  return (
    <p className="text-sm text-fg-muted">
      {synced.syncedAt === null
        ? t('neverSynced')
        : t('lastSynced', {
            time: format.relativeTime(
              new Date(synced.syncedAt),
              new Date(synced.now),
            ),
          })}
    </p>
  );
}

/**
 * Sync from Lichess (#435) or Chess.com (#436), in the Add games sheet
 * (#484): a button with the last sync's time when the account is linked, a
 * way to link one when it is not. A press imports the linked account's new
 * games, shows what it came to, and refreshes the list (and the time).
 */
export function ImportAccount({
  source,
  linked,
  synced,
}: {
  readonly source: AccountSource;
  readonly linked: boolean;
  readonly synced: AccountSyncTime;
}): JSX.Element {
  const { messages, settings, run } = SOURCES[source];
  const t = useTranslations(messages);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  if (!linked) {
    return (
      <Link href={settings} className="self-start text-accent underline">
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
            const result = await run();
            setOutcome(result);
            if (result.ok) router.refresh();
          });
        }}
        className={`${SECONDARY_BUTTON} w-full justify-start`}
      >
        {pending ? t('pending') : t('button')}
      </button>
      <SyncedLine synced={synced} messages={messages} />
      <p className="text-sm text-fg-muted">{t('hint')}</p>
      <Result outcome={outcome} messages={messages} />
    </section>
  );
}
