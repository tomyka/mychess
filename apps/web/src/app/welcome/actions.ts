'use server';

import { isPaceId, settingsOf } from '@mychess/chess';
import { completeOnboarding, saveTrainingSettings } from '@mychess/db';
import { accountStage, DEFAULT_TRAINING_SETTINGS } from '@mychess/domain';
import { redirect } from 'next/navigation';
import { onboardingRefusalPath } from '../../lib/onboarding-redirect';
import { returnPath } from '../../lib/return-path';
import { ROUTES } from '../../lib/routes';
import { getDb } from '../../server/db';
import {
  parseProfileInput,
  type ProfileRefusalKey,
} from '../../server/profile-input';
import { requireAccount } from '../../server/session';

/** What the onboarding form shows after a submit that did not go home. */
export interface OnboardingState {
  readonly refusal?: ProfileRefusalKey;
}

/**
 * Saves the name from onboarding (R-81), then goes home, or
 * on to the invite in the form's `next`. An account that has been through
 * onboarding already goes there untouched: settings is where its name
 * changes. `next` is client input, so it is checked again here.
 * The domain decides again on the locked row: a submit that lost a race
 * goes on without writing, and an account closed meanwhile goes to
 * sign-in (R-80).
 */
export async function completeOnboardingAction(
  _previous: OnboardingState,
  form: FormData,
): Promise<OnboardingState> {
  const account = await requireAccount();
  const next = returnPath(form.get('next'));
  if (accountStage(account) === 'onboarded') redirect(next ?? ROUTES.home);
  const profile = parseProfileInput(form);
  if (!profile.ok) return { refusal: profile.refusal.reason };
  const now = new Date();
  const done = await completeOnboarding(
    getDb(),
    account.id,
    profile.value,
    now,
  );
  if (!done.ok) redirect(onboardingRefusalPath(done.refusal, next));
  await savePace(account.id, form.get('pace'), now);
  redirect(next ?? ROUTES.home);
}

/**
 * The pace picked on the onboarding screen (R-301), when one was: its
 * numbers become the account's. None, or anything that is not a pace,
 * keeps the defaults, which are Steady.
 */
async function savePace(
  accountId: string,
  pace: FormDataEntryValue | null,
  now: Date,
): Promise<void> {
  if (typeof pace !== 'string' || !isPaceId(pace)) return;
  await saveTrainingSettings(
    getDb(),
    accountId,
    {
      ...DEFAULT_TRAINING_SETTINGS,
      ...settingsOf(pace),
      ownVariationsPerDay: new Map(),
    },
    now,
  );
}
