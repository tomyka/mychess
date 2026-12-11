'use server';

import {
  deleteConfirmedAccount,
  saveTrainingSettings,
  trainingSettings,
  updateProfile,
} from '@mychess/db';
import {
  parseTrainingSettings,
  type AccountRefusal,
  type TrainingSettingsRefusal,
} from '@mychess/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ROUTES } from '../../lib/routes';
import { getMailer } from '../../server/auth';
import { getDb } from '../../server/db';
import { forgetLichessUnlinked } from '../../server/lichess-unlinked';
import { deletedMail } from '../../server/mail';
import {
  parseProfileInput,
  type ProfileRefusalKey,
} from '../../server/profile-input';
import {
  hasFreshSession,
  requireAccount,
  requireOnboarded,
} from '../../server/session';
import { signOutHere } from '../../server/sign-out';
import { repertoireFields } from './training-fields';

/** What the profile form shows after a submit. */
export interface ProfileState {
  readonly refusal?: ProfileRefusalKey;
  readonly saved?: boolean;
}

/**
 * Re-renders from the root layout down after a save (#485). Settings' list
 * sits in its layout beside each screen and shows the saved values, so
 * refresh() alone left it stale on a client navigation back to it.
 */
function showEverywhere(): void {
  revalidatePath(ROUTES.home, 'layout');
}

/** Saves a new display name; Settings' list and the shell then show it. */
export async function updateProfileAction(
  _previous: ProfileState,
  form: FormData,
): Promise<ProfileState> {
  const account = await requireOnboarded();
  const profile = parseProfileInput(form);
  if (!profile.ok) return { refusal: profile.refusal.reason };
  await updateProfile(getDb(), account.id, profile.value, new Date());
  showEverywhere();
  return { saved: true };
}

/** What the training form shows after a submit. */
export interface TrainingSettingsState {
  readonly refusal?: TrainingSettingsRefusal['reason'];
  /** The repertoire whose own variations a day was refused (R-238, R-269). */
  readonly repertoireId?: string;
  readonly saved?: boolean;
}

/**
 * Saves the session account's training settings (R-62, R-205, R-238,
 * R-269): the form as the domain reads it (parseTrainingSettings, which
 * names the first field refused), saved in one transaction. A refusal
 * saves nothing.
 */
export async function updateTrainingSettingsAction(
  _previous: TrainingSettingsState,
  form: FormData,
): Promise<TrainingSettingsState> {
  const account = await requireOnboarded();
  return saveParsed(account.id, {
    reviewBudget: form.get('reviewBudget'),
    breakEvery: form.get('breakEvery'),
    learningHold: form.get('learningHold'),
    variationsPerDay: form.get('variationsPerDay'),
    // A checkbox is sent only when ticked, and then as "on" (R-205).
    learnArrows: form.get('learnArrows') === 'on',
    ownVariationsPerDay: repertoireFields(form),
  });
}

/**
 * Saves the session account's own number for each repertoire on the Per
 * repertoire screen (R-238, R-269, #485): the stored settings with the
 * form's repertoire fields, parsed by the same rule as the Training screen,
 * so the other settings stay as stored.
 */
export async function updateRepertoireLimitsAction(
  _previous: TrainingSettingsState,
  form: FormData,
): Promise<TrainingSettingsState> {
  const account = await requireOnboarded();
  const { settings } = await trainingSettings(getDb(), account.id);
  return saveParsed(account.id, {
    reviewBudget: settings.reviewBudget,
    breakEvery: settings.breakEvery,
    learningHold: settings.learningHold,
    variationsPerDay: settings.variationsPerDay,
    learnArrows: settings.learnArrows,
    ownVariationsPerDay: repertoireFields(form),
  });
}

/** Parses the settings and saves them in one transaction; a refusal saves nothing. */
async function saveParsed(
  accountId: string,
  input: Parameters<typeof parseTrainingSettings>[0],
): Promise<TrainingSettingsState> {
  const parsed = parseTrainingSettings(input);
  if (!parsed.ok) {
    const { reason, ...named } = parsed.refusal;
    return { refusal: reason, ...named };
  }
  await saveTrainingSettings(getDb(), accountId, parsed.value, new Date());
  showEverywhere();
  return { saved: true };
}

/** The ask to sign in again before deleting (R-285). */
const NOT_FRESH = 'settings.delete.notFresh';

/** What the delete section shows after a refused submit. */
export interface DeleteState {
  readonly refusal?: AccountRefusal['reason'] | typeof NOT_FRESH;
}

// The account is already gone, so a failed confirmation mail must not undo
// the redirect. The log keeps only the error's kind: a transport's error
// object or message can carry the address (no personal data in logs).
async function mailDeleted(message: ReturnType<typeof deletedMail>) {
  try {
    await getMailer().send(message);
  } catch (error) {
    console.error(
      'account deletion: confirmation mail not sent',
      error instanceof Error ? error.name : typeof error,
    );
  }
}

/**
 * Deletes the account for good once it is confirmed (R-40, R-82): by its
 * display name, or by its email before onboarding (R-86), from a session
 * signed in within the last day (R-285), so a stolen old session cannot.
 * The domain decides on the locked row, as it is deleted: whether the
 * typed text confirms, and whether the confirmation mail goes, only to a
 * proven address (R-87). Then signs this browser out: the session row
 * went with the account, the cookie goes here.
 */
export async function deleteAccountAction(
  _previous: DeleteState,
  form: FormData,
): Promise<DeleteState> {
  const account = await requireAccount();
  if (!(await hasFreshSession())) return { refusal: NOT_FRESH };
  const typed = form.get('confirmation');
  const deletion = await deleteConfirmedAccount(getDb(), {
    id: account.id,
    typed: typeof typed === 'string' ? typed : '',
    now: new Date(),
  });
  if (!deletion.ok) return { refusal: deletion.refusal.reason };
  const mail = deletion.value.confirmationMail;
  if (mail !== null) await mailDeleted(deletedMail(mail.to));
  await signOutHere();
  redirect(`${ROUTES.signIn}?deleted=1`);
}

/** Dismisses the note that Lichess was disconnected for security (R-90). */
export async function dismissLichessUnlinkedAction(): Promise<void> {
  await requireAccount();
  await forgetLichessUnlinked();
  showEverywhere();
}
