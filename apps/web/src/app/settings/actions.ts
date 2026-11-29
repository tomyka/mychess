'use server';

import {
  deleteConfirmedAccount,
  setRepertoireNewPerDay,
  setTrainingSettings,
  updateProfile,
} from '@mychess/db';
import {
  repertoireNewPerDaySchema,
  TRAINING_ISSUES,
  trainingSettingsSchema,
  type AccountRefusal,
} from '@mychess/domain';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { ROUTES } from '../../lib/routes';
import { getMailer } from '../../server/auth';
import { getDb } from '../../server/db';
import { forgetLichessUnlinked } from '../../server/lichess-unlinked';
import { deletedMail } from '../../server/mail';
import { refusalAt } from '../../server/parse-refusal';
import {
  parseProfileInput,
  type ProfileRefusalKey,
} from '../../server/profile-input';
import { requireAccount, requireOnboarded } from '../../server/session';
import { signOutHere } from '../../server/sign-out';
import { REPERTOIRE_FIELD } from './training-fields';

/** What the profile form shows after a submit. */
export interface ProfileState {
  readonly refusal?: ProfileRefusalKey;
  readonly saved?: boolean;
}

/** Saves a new display name; the page is refreshed so it shows the name. */
export async function updateProfileAction(
  _previous: ProfileState,
  form: FormData,
): Promise<ProfileState> {
  const account = await requireOnboarded();
  const profile = parseProfileInput(form);
  if (!profile.ok) return { refusal: profile.refusal.reason };
  await updateProfile(getDb(), account.id, profile.value, new Date());
  refresh();
  return { saved: true };
}

/** The catalogue key of a training limit out of range. */
type TrainingIssue = (typeof TRAINING_ISSUES)[keyof typeof TRAINING_ISSUES];

/** What the training form shows after a submit. */
export interface TrainingSettingsState {
  readonly refusal?: TrainingIssue;
  /** The repertoire whose own number was refused (R-238). */
  readonly repertoireId?: string;
  readonly saved?: boolean;
}

/** A form field as typed: blank (or missing) is no number at all, not 0. */
const typed = (value: FormDataEntryValue | null): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

/** Each repertoire's own number as parsed, or the first one refused. */
type RepertoireNumbers =
  | { readonly ok: true; readonly value: Map<string, number | null> }
  | { readonly ok: false; readonly repertoireId: string };

/**
 * Each repertoire's field parsed with the domain's bounds (R-238): its
 * number, null when blank (the default applies), or the first refused id.
 * Which ids the player trains is the repository's to check.
 */
function repertoireNumbers(form: FormData): RepertoireNumbers {
  const value = new Map<string, number | null>();
  for (const [name, raw] of form.entries()) {
    if (!name.startsWith(REPERTOIRE_FIELD)) continue;
    const id = name.slice(REPERTOIRE_FIELD.length);
    const parsed = repertoireNewPerDaySchema.safeParse(raw);
    if (!parsed.success) return { ok: false, repertoireId: id };
    value.set(id, parsed.data);
  }
  return { ok: true, value };
}

/**
 * Saves the session account's training settings (R-62, R-146, R-205,
 * R-238): the session size and the default new moves a day, parsed with
 * the domain's bounds, whether the learn pass shows arrows, and each
 * repertoire's own number, all in one transaction. A refusal names the
 * first field out of range, the default's before any repertoire's, and
 * nothing is saved.
 */
export async function updateTrainingSettingsAction(
  _previous: TrainingSettingsState,
  form: FormData,
): Promise<TrainingSettingsState> {
  const account = await requireOnboarded();
  const settings = trainingSettingsSchema.safeParse({
    sessionSize: typed(form.get('sessionSize')),
    newPerDay: typed(form.get('newPerDay')),
    // A checkbox is sent only when ticked, and then as "on" (R-205).
    learnArrows: form.get('learnArrows') === 'on',
  });
  if (!settings.success)
    return {
      refusal: refusalAt(
        settings.error,
        TRAINING_ISSUES,
        TRAINING_ISSUES.sessionSize,
      ),
    };
  const numbers = repertoireNumbers(form);
  if (!numbers.ok)
    return {
      refusal: TRAINING_ISSUES.repertoireNewPerDay,
      repertoireId: numbers.repertoireId,
    };
  const now = new Date();
  await getDb().transaction(async (tx) => {
    await setTrainingSettings(tx, account.id, settings.data, now);
    await setRepertoireNewPerDay(tx, account.id, numbers.value, now);
  });
  refresh();
  return { saved: true };
}

/** What the delete section shows after a refused submit. */
export interface DeleteState {
  readonly refusal?: AccountRefusal['reason'];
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
 * display name, or by its email before onboarding (R-86). The domain
 * decides on the locked row, as it is deleted: whether the typed text
 * confirms, and whether the confirmation mail goes, in its language and
 * only to a proven address (R-87). Then signs this browser out: the
 * session row went with the account, the cookie goes here.
 */
export async function deleteAccountAction(
  _previous: DeleteState,
  form: FormData,
): Promise<DeleteState> {
  const account = await requireAccount();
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
  refresh();
}
