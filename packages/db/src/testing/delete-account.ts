/**
 * Deletes an account in a fixture or the persona seed, through the
 * person's own delete (`deleteConfirmedAccount`, R-40): the confirmation
 * is typed for them, so the domain decides it as it would for the person.
 */
import { deleteConfirmation, type Account } from '@mychess/domain';
import { deleteConfirmedAccount } from '../account-delete';
import { findAccountById } from '../accounts';
import type { Db } from '../client';

/** What the person would type to confirm (R-82, R-86); nothing for no account. */
const typedFor = (account: Account | undefined): string => {
  if (account === undefined) return '';
  return deleteConfirmation(account) === 'email'
    ? account.email
    : account.displayName;
};

/** Hard-deletes account `id` (R-49 auto-forks included); no account is no-op. */
export async function deleteAccount(
  db: Db,
  id: string,
  now: Date = new Date(),
): Promise<void> {
  const typed = typedFor(await findAccountById(db, id));
  const deleted = await deleteConfirmedAccount(db, { id, typed, now });
  if (!deleted.ok) {
    throw new Error(
      `fixture delete of ${id} refused: ${deleted.refusal.reason}`,
    );
  }
}
