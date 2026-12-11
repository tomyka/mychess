import { deletableAccount } from '@mychess/domain';
import type { JSX } from 'react';
import {
  readSettingsQuery,
  tabIdOf,
  type SearchParams,
} from '../../../lib/routes';
import { hasFreshSession, requireOnboarded } from '../../../server/session';
import { DeleteAccountForm } from '../../delete-account-form';
import { SettingsScreen } from '../screen';

/**
 * Settings' Delete account screen (#485): what goes, the export first, and
 * the confirmation (R-82, R-86, R-95), on its own screen.
 */
export default async function DeleteAccountPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const from = tabIdOf(readSettingsQuery(await searchParams).from);
  return (
    <SettingsScreen name="delete" from={from}>
      <DeleteAccountForm
        account={deletableAccount(account)}
        canExport={await hasFreshSession()}
      />
    </SettingsScreen>
  );
}
