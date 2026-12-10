'use client';

import { PACE_IDS, type PaceId } from '@mychess/chess';
import type { InviteTeaser } from '@mychess/db';
import { useTranslations } from 'next-intl';
import { useActionState, useId, type JSX } from 'react';
import { PRIMARY_BUTTON } from '../buttons';
import { EntryTitle } from '../entry-frame';
import { NameField } from '../profile-fields';
import { StatusLine } from '../status-line';
import { submitByHand } from '../submit-by-hand';
import { completeOnboardingAction, type OnboardingState } from './actions';

export interface OnboardingFormProps {
  /** The name Google or Lichess gave, or empty (R-81). */
  readonly displayName: string;
  /**
   * The invite to go on to once onboarded (R-81), sent back as a hidden
   * field; the action checks it again, as it is client input.
   */
  readonly next?: string | null;
  /** The coach of the valid invite in `next` (R-235), or null. */
  readonly teaser?: InviteTeaser | null;
  /**
   * The pace suggested from the Lichess rating (R-306), or null: marked and
   * ticked, not applied; the player may choose another or none to change it.
   */
  readonly suggestedPace?: PaceId | null;
}

const INITIAL: OnboardingState = {};

/**
 * How much the player wants to train (R-301): the four paces, none required
 * and none ticked unless one is suggested from the player's Lichess rating
 * (R-306); skipped, the account keeps Steady.
 */
function PaceChoice({
  suggested,
}: {
  readonly suggested: PaceId | null;
}): JSX.Element {
  const t = useTranslations('onboarding.pace');
  const names = useTranslations('training.settings.pace');
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="font-semibold">{t('title')}</legend>
      <p className="text-sm text-fg-muted">
        {suggested === null ? t('hint') : t('suggestedHint')}
      </p>
      {PACE_IDS.map((id) => (
        <label
          key={id}
          className="flex min-h-touch items-center gap-3 rounded-control border border-border-strong px-3 py-2 has-checked:border-accent has-checked:bg-accent-soft"
        >
          <input
            type="radio"
            name="pace"
            value={id}
            defaultChecked={id === suggested}
            className="size-5 accent-accent"
          />
          <span className="flex flex-col">
            <span className="font-semibold">
              {names(`${id}.name`)}
              {id === suggested ? ` (${t('suggestedTag')})` : ''}
            </span>
            <span className="text-sm text-fg-muted">{names(`${id}.hint`)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * The one onboarding screen's card: a display name (R-81), and, from a
 * valid invite, whose invite comes next. The page puts it in the
 * EntryFrame.
 */
export function OnboardingForm({
  displayName,
  next = null,
  teaser = null,
  suggestedPace = null,
}: OnboardingFormProps): JSX.Element {
  const t = useTranslations('onboarding');
  const errors = useTranslations();
  const statusId = useId();
  const [state, action, pending] = useActionState(
    completeOnboardingAction,
    INITIAL,
  );
  return (
    <>
      <header className="flex flex-col gap-2">
        <EntryTitle>{t('title')}</EntryTitle>
        <p className="text-fg-muted">{t('intro')}</p>
      </header>
      <StatusLine
        id={statusId}
        text={state.refusal === undefined ? null : errors(state.refusal)}
        tone="error"
      />
      {/* noValidate: the server's refusal is shown, not the browser's. */}
      <form
        noValidate
        onSubmit={submitByHand(action)}
        className="flex flex-col gap-6"
      >
        <NameField
          label={t('displayName')}
          hint={t('displayNameHint')}
          initial={displayName}
          invalid={state.refusal !== undefined}
          statusId={statusId}
        />
        <PaceChoice suggested={suggestedPace} />
        {next === null ? null : (
          <input type="hidden" name="next" value={next} />
        )}
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON}>
          {t('submit')}
        </button>
      </form>
      {teaser === null ? null : (
        <p className="text-fg-muted">
          {t('nextInvite', { coach: teaser.coachDisplayName })}
        </p>
      )}
    </>
  );
}
