'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useActionState, useId, useState, type JSX } from 'react';
import { CLOCK } from '../../lib/date-format';
import type { ChesscomLinkView } from '../../server/chesscom-link';
import { PRIMARY_BUTTON, SECONDARY_BUTTON, QUIET_ACTION } from '../buttons';
import { FIELD } from '../fields';
import { StatusLine } from '../status-line';
import { submitByHand } from '../submit-by-hand';
import {
  checkChesscomCodeAction,
  requestChesscomCodeAction,
  unlinkChesscomAction,
  type ChesscomLinkState,
} from './chesscom-actions';
import { SETTINGS_FIELD } from './styles';

const INITIAL: ChesscomLinkState = {};

/** The refusal of the last submit, or an empty line. */
function Refusal({
  state,
}: {
  readonly state: ChesscomLinkState;
}): JSX.Element {
  const t = useTranslations();
  return (
    <StatusLine
      text={state.refusal === undefined ? null : t(state.refusal)}
      tone="error"
    />
  );
}

/** The linked account, with the way to unlink it. */
function Linked({ username }: { readonly username: string }): JSX.Element {
  const t = useTranslations('settings.chesscom');
  return (
    <div className="flex flex-col gap-3">
      <p className="font-medium">{t('linkedAs', { username })}</p>
      <p className="text-sm text-fg-muted">{t('removeCode')}</p>
      <form action={unlinkChesscomAction}>
        <button type="submit" className={SECONDARY_BUTTON}>
          {t('unlink')}
        </button>
      </form>
    </div>
  );
}

/** The username field and the button that asks for a code. */
function UsernameForm({ initial }: { readonly initial: string }): JSX.Element {
  const t = useTranslations('settings.chesscom');
  const inputId = useId();
  const [state, action, pending] = useActionState(
    requestChesscomCodeAction,
    INITIAL,
  );
  return (
    <div className="flex flex-col gap-4">
      <Refusal state={state} />
      <form
        noValidate
        onSubmit={submitByHand(action)}
        className="flex flex-col gap-4"
      >
        <div className={`${SETTINGS_FIELD} flex flex-col gap-2`}>
          <label htmlFor={inputId} className="font-medium">
            {t('username')}
          </label>
          <input
            id={inputId}
            type="text"
            name="username"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={initial}
            aria-invalid={state.refusal === undefined ? undefined : true}
            className={FIELD}
          />
        </div>
        <button
          type="submit"
          disabled={pending}
          className={`${PRIMARY_BUTTON} self-start`}
        >
          {t('getCode')}
        </button>
      </form>
    </div>
  );
}

/** The code, large enough to read, and a button that copies it. */
function CodeBox({ code }: { readonly code: string }): JSX.Element {
  const t = useTranslations('settings.chesscom');
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <code
        aria-label={t('codeTitle')}
        className="rounded-control bg-sunken px-3 py-2 font-mono text-lg"
      >
        {code}
      </code>
      <button
        type="button"
        className={SECONDARY_BUTTON}
        onClick={() => {
          void navigator.clipboard.writeText(code).then(() => {
            setCopied(true);
          });
        }}
      >
        {copied ? t('copied') : t('copy')}
      </button>
    </div>
  );
}

/** What to do with the code, and until when it works. */
function Steps({ expiresAt }: { readonly expiresAt: string }): JSX.Element {
  const t = useTranslations('settings.chesscom');
  const format = useFormatter();
  const time = format.dateTime(new Date(expiresAt), CLOCK);
  return (
    <>
      <ol className="flex list-decimal flex-col gap-1 pl-5">
        <li>{t('step1')}</li>
        <li>{t('step2')}</li>
        <li>{t('step3')}</li>
      </ol>
      <p className="text-sm text-fg-muted">{t('expires', { time })}</p>
    </>
  );
}

/** The pending code: the instructions, Check, and a way to start again. */
function Pending({
  pending,
  onStartOver,
}: {
  readonly pending: NonNullable<ChesscomLinkView['pending']>;
  readonly onStartOver: () => void;
}): JSX.Element {
  const t = useTranslations('settings.chesscom');
  const [state, check, checking] = useActionState(
    checkChesscomCodeAction,
    INITIAL,
  );
  return (
    <div className="flex flex-col gap-4">
      <p className="font-medium">{pending.username}</p>
      <CodeBox code={pending.code} />
      <Steps expiresAt={pending.expiresAt} />
      <Refusal state={state} />
      <div className="flex flex-wrap items-center gap-3">
        <form action={check}>
          <button type="submit" disabled={checking} className={PRIMARY_BUTTON}>
            {checking ? t('checking') : t('check')}
          </button>
        </form>
        <button type="button" className={QUIET_ACTION} onClick={onStartOver}>
          {t('startOver')}
        </button>
      </div>
    </div>
  );
}

/**
 * Settings' Chess.com screen (#436, R-314): type the username, get a code,
 * put it in the Location of the public Chess.com profile and press Check;
 * once linked, the username with a way to unlink. Never a sign-in.
 */
export function ChesscomLink({
  view,
}: {
  readonly view: ChesscomLinkView;
}): JSX.Element {
  const t = useTranslations('settings.chesscom');
  // The code the player chose to start over from; a new code shows again.
  const [leftCode, setLeftCode] = useState<string | null>(null);
  const { linked, pending } = view;
  const body =
    linked !== null ? (
      <Linked username={linked.username} />
    ) : pending !== null && pending.code !== leftCode ? (
      <Pending
        pending={pending}
        onStartOver={() => {
          setLeftCode(pending.code);
        }}
      />
    ) : (
      <UsernameForm initial={pending?.username ?? ''} />
    );
  return (
    <div className="flex flex-col gap-4">
      <p className="text-fg-muted">{t('intro')}</p>
      {body}
    </div>
  );
}
