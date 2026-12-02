'use client';

import type { InviteTeaser } from '@mychess/db';
import { EntryTitle } from '../entry-frame';
import { MAGIC_LINK_MINUTES, type Provider } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState, type JSX, type SubmitEvent } from 'react';
import { authClient } from '../../lib/auth-client';
import { offeredProviders } from '../../lib/providers';
import { onboardingPath, signInPath } from '../../lib/return-path';
import { ROUTES } from '../../lib/routes';
import {
  clientErrorKey,
  signInErrorKey,
  type SignInErrorKey,
} from '../../lib/sign-in-errors';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../buttons';
import { StatusLine, type StatusLineProps } from '../status-line';
import { clearQueuedResults } from '../training/result-queue';

export interface SignInFormProps {
  /** The `?error=` code a failed sign-in was sent back with. */
  readonly error?: string | undefined;
  /** The account was just deleted (`?deleted=1`). */
  readonly deleted: boolean;
  /** Google is offered only when the server has its credentials. */
  readonly googleEnabled: boolean;
  /** Where to go back to after signing in: an invite page, or none. */
  readonly next?: string | null;
  /** The coach and group of the valid invite in `next` (R-235), or null. */
  readonly teaser?: InviteTeaser | null;
}

interface StatusMessage {
  readonly key: SignInErrorKey | 'signIn.sent' | 'signIn.deleted';
  readonly tone: StatusLineProps['tone'];
}

/** Runs a sign-in request and shows the message it ends with. */
type Run = (action: () => Promise<StatusMessage | null>) => void;

/** Where Better Auth sends the browser after a sign-in. */
interface CallbackUrls {
  readonly callbackURL: string;
  readonly newUserCallbackURL: string;
  readonly errorCallbackURL: string;
}

// Home, or the invite the person was on its way to (R-81); a new account
// goes through onboarding first; a failure comes back here with `?error=`.
// Each carries the return path on.
const callbackUrls = (next: string | null): CallbackUrls => ({
  callbackURL: next ?? ROUTES.home,
  newUserCallbackURL: onboardingPath(next),
  errorCallbackURL: signInPath(next),
});

const SENT: StatusMessage = { key: 'signIn.sent', tone: 'success' };
const GENERIC: StatusMessage = { key: 'signIn.error.generic', tone: 'error' };

const failed = (key: SignInErrorKey): StatusMessage => ({ key, tone: 'error' });

function initialMessage(
  error: string | undefined,
  deleted: boolean,
): StatusMessage | null {
  if (error !== undefined) return failed(signInErrorKey(error));
  return deleted ? { key: 'signIn.deleted', tone: 'info' } : null;
}

/** Mails a magic link; the message to show for the outcome. */
async function requestMagicLink(
  email: string,
  urls: CallbackUrls,
): Promise<StatusMessage> {
  try {
    const { error } = await authClient.signIn.magicLink({
      email,
      ...urls,
    });
    return error === null ? SENT : failed(clientErrorKey(error));
  } catch {
    return GENERIC;
  }
}

/** Starts a provider sign-in; on success the browser leaves this page. */
async function startProvider(
  provider: Provider,
  urls: CallbackUrls,
): Promise<StatusMessage | null> {
  try {
    const { error } = await authClient.signIn.social({ provider, ...urls });
    return error === null ? null : GENERIC;
  } catch {
    return GENERIC;
  }
}

/** The email field and the button that mails a magic link. */
function EmailForm({
  busy,
  run,
  urls,
}: {
  readonly busy: boolean;
  readonly run: Run;
  readonly urls: CallbackUrls;
}): JSX.Element {
  const t = useTranslations('signIn');
  const emailId = useId();
  const [email, setEmail] = useState('');
  // noValidate: the server's refusal is shown, not the browser's.
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    run(() => requestMagicLink(email, urls));
  };
  return (
    <form noValidate className="flex flex-col gap-3" onSubmit={submit}>
      <label htmlFor={emailId} className="font-medium">
        {t('email')}
      </label>
      <input
        id={emailId}
        type="email"
        name="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
        }}
        className="min-h-touch rounded-control border border-border-strong bg-surface px-3 text-base text-fg"
      />
      <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
        {t('submit')}
      </button>
    </form>
  );
}

/** "or", then a button per provider the server offers. */
function ProviderButtons({
  busy,
  run,
  urls,
  googleEnabled,
}: {
  readonly busy: boolean;
  readonly run: Run;
  readonly urls: CallbackUrls;
  readonly googleEnabled: boolean;
}): JSX.Element {
  const t = useTranslations('signIn');
  const providers = offeredProviders(googleEnabled);
  return (
    <>
      <div className="flex items-center gap-3 text-sm text-fg-muted">
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
        {t('or')}
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
      </div>
      <div className="flex flex-col gap-3">
        {providers.map((provider) => (
          <button
            key={provider}
            type="button"
            disabled={busy}
            className={SECONDARY_BUTTON}
            onClick={() => {
              run(() => startProvider(provider, urls));
            }}
          >
            {t(provider)}
          </button>
        ))}
      </div>
    </>
  );
}

/**
 * The invite line under what MyChess is: from a valid invite, who invited
 * (R-235); from an invite that names no one, the generic invite line (a
 * return path is only ever an invite: returnPath, R-81); else nothing.
 */
function InviteLine({
  next,
  teaser,
}: {
  readonly next: string | null;
  readonly teaser: InviteTeaser | null;
}): JSX.Element | null {
  const t = useTranslations('signIn');
  if (teaser !== null) {
    const coach = teaser.coachDisplayName;
    return (
      <p className="font-medium">
        {teaser.groupName === null
          ? t('invitedPersonal', { coach })
          : t('invitedToGroup', { coach, group: teaser.groupName })}
      </p>
    );
  }
  if (next !== null) return <p className="font-medium">{t('forInvite')}</p>;
  return null;
}

/**
 * The sign-in screen's card: a magic link by email, or Google or Lichess.
 * The page puts it in the EntryFrame. After a deletion it also removes the
 * training results queued in this browser.
 */
export function SignInForm({
  error,
  deleted,
  googleEnabled,
  next = null,
  teaser = null,
}: SignInFormProps): JSX.Element {
  const t = useTranslations();
  const urls = callbackUrls(next);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(() => initialMessage(error, deleted));
  useEffect(() => {
    // A deleted account's unsent training results must not stay behind.
    if (deleted) clearQueuedResults(() => window.localStorage);
  }, [deleted]);
  const run: Run = (action) => {
    setBusy(true);
    setMessage(null);
    void action().then((next) => {
      setMessage(next);
      setBusy(false);
    });
  };
  return (
    <>
      <header className="flex flex-col gap-2">
        <EntryTitle>{t('signIn.title')}</EntryTitle>
        <p>{t('signIn.description')}</p>
        <InviteLine next={next} teaser={teaser} />
        <p className="text-fg-muted">{t('signIn.intro')}</p>
      </header>
      <StatusLine
        text={
          message === null
            ? null
            : t(message.key, { minutes: MAGIC_LINK_MINUTES })
        }
        tone={message?.tone ?? 'info'}
      />
      <EmailForm busy={busy} run={run} urls={urls} />
      <ProviderButtons
        busy={busy}
        run={run}
        urls={urls}
        googleEnabled={googleEnabled}
      />
    </>
  );
}
