'use client';

import {
  canDelete,
  deleteConfirmation,
  type DeletableAccount,
} from '@mychess/domain';
import { useTranslations } from 'next-intl';
import {
  useActionState,
  useId,
  useState,
  type JSX,
  type ReactNode,
  type RefObject,
} from 'react';
import { DANGER_BUTTON } from './buttons';
import { FIELD } from './fields';
import { deleteAccountAction, type DeleteState } from './settings/actions';
import { StatusLine } from './status-line';
import { submitByHand } from './submit-by-hand';

export const EXPORT_PATH = '/api/account/export';

const INITIAL: DeleteState = {};

const ITEMS = ['account', 'providers', 'repertoires', 'sessions'] as const;

// The value set apart from the sentence around it.
const strong = (chunks: ReactNode) => <strong>{chunks}</strong>;

/**
 * In place of the export for a session signed in more than a day ago: the
 * route refuses it, so ask for a fresh sign-in first (R-95).
 */
export function ExportNotFresh(): JSX.Element {
  const t = useTranslations('settings.export');
  return (
    <p role="note" className="rounded-control bg-sunken px-4 py-3 text-fg">
      {t('notFresh')}
    </p>
  );
}

/** The export offered before deleting (R-82), to a fresh session (R-95). */
function ExportFirst(): JSX.Element {
  const t = useTranslations('settings.delete');
  return (
    <p>
      {t.rich('exportFirst', {
        link: (chunks) => (
          <a href={EXPORT_PATH} download className="text-accent underline">
            {chunks}
          </a>
        ),
      })}
    </p>
  );
}

/** What deleting removes (R-82). */
function WhatGoes(): JSX.Element {
  const t = useTranslations('settings.delete');
  return (
    <>
      <p>{t('whatGoes')}</p>
      <ul className="list-disc ps-6">
        {ITEMS.map((item) => (
          <li key={item}>{t(`items.${item}`)}</li>
        ))}
      </ul>
      <p className="font-medium">{t('irreversible')}</p>
    </>
  );
}

/**
 * What to type: the display name (R-82), or the email address for an
 * account that has not been through onboarding (R-86).
 */
function ConfirmLabel({
  account,
  htmlFor,
}: {
  readonly account: DeletableAccount;
  readonly htmlFor: string;
}): JSX.Element {
  const t = useTranslations('settings.delete');
  return (
    <label htmlFor={htmlFor} className="font-medium">
      {deleteConfirmation(account) === 'email'
        ? t.rich('typeEmail', { email: account.email, strong })
        : t.rich('typeName', { name: account.displayName, strong })}
    </label>
  );
}

/**
 * In place of the form for a session signed in more than a day ago: the
 * server refuses the deletion (R-285), so say so before anything is typed
 * (#465). One note covers the export too (R-95).
 */
function SignInFirst(): JSX.Element {
  const t = useTranslations('settings.delete');
  return (
    <div className="flex flex-col gap-4">
      <WhatGoes />
      <p role="note" className="rounded-control bg-sunken px-4 py-3 text-fg">
        {t('notFresh')}
      </p>
    </div>
  );
}

/**
 * Deleting the account (R-40, R-82, R-86): confirmed by typing the display
 * name, or the email before onboarding. The button waits for the same
 * domain check the server makes again. `fresh` is whether the session was
 * signed in within the last day: only then may it delete (R-285) or
 * download its data first (R-95); otherwise the form is replaced by the
 * ask to sign in again. No heading or card: its holder gives them, and
 * DeleteAccountControl's sheet focuses the confirmation field through
 * `fieldRef` (#403).
 */
export function DeleteAccountForm({
  account,
  fresh,
  fieldRef,
}: {
  readonly account: DeletableAccount;
  readonly fresh: boolean;
  /** The confirmation field, for the holder to focus. */
  readonly fieldRef?: RefObject<HTMLInputElement | null>;
}): JSX.Element {
  if (!fresh) return <SignInFirst />;
  return <ConfirmForm account={account} fieldRef={fieldRef} />;
}

/** The export, what goes, and the typed confirmation with its button. */
function ConfirmForm({
  account,
  fieldRef,
}: {
  readonly account: DeletableAccount;
  readonly fieldRef: RefObject<HTMLInputElement | null> | undefined;
}): JSX.Element {
  const t = useTranslations();
  const fieldId = useId();
  const statusId = useId();
  const [typed, setTyped] = useState('');
  const [state, action, pending] = useActionState(deleteAccountAction, INITIAL);
  const refused = state.refusal !== undefined;
  const byEmail = deleteConfirmation(account) === 'email';
  return (
    <div className="flex flex-col gap-4">
      <WhatGoes />
      <ExportFirst />
      <StatusLine
        id={statusId}
        text={state.refusal === undefined ? null : t(state.refusal)}
        tone="error"
      />
      <form
        noValidate
        onSubmit={submitByHand(action)}
        className="flex flex-col gap-3"
      >
        <ConfirmLabel account={account} htmlFor={fieldId} />
        <input
          ref={fieldRef}
          id={fieldId}
          type={byEmail ? 'email' : 'text'}
          name="confirmation"
          autoComplete="off"
          autoCapitalize={byEmail ? 'none' : undefined}
          spellCheck={false}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
          aria-invalid={refused ? true : undefined}
          aria-describedby={refused ? statusId : undefined}
          className={FIELD}
        />
        <button
          type="submit"
          disabled={pending || !canDelete(account, typed).ok}
          className={DANGER_BUTTON}
        >
          {t('settings.delete.confirm')}
        </button>
      </form>
    </div>
  );
}
