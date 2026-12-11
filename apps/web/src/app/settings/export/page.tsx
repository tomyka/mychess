import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import {
  readSettingsQuery,
  tabIdOf,
  type SearchParams,
} from '../../../lib/routes';
import { hasFreshSession, requireOnboarded } from '../../../server/session';
import { SECONDARY_BUTTON } from '../../buttons';
import { EXPORT_PATH, ExportNotFresh } from '../../delete-account-form';
import { SettingsScreen } from '../screen';

/**
 * The export: a plain download link (R-40), or, for a session signed in
 * more than a day ago, a note to sign in again first (R-95).
 */
function Export({ fresh }: { readonly fresh: boolean }): JSX.Element {
  const t = useTranslations('settings.export');
  return (
    <>
      <p className="text-fg-muted">{t('intro')}</p>
      {fresh ? (
        <div>
          <a href={EXPORT_PATH} download className={SECONDARY_BUTTON}>
            {t('download')}
          </a>
        </div>
      ) : (
        <ExportNotFresh />
      )}
    </>
  );
}

/** Settings' Export my data screen (#485). */
export default async function ExportPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  await requireOnboarded();
  const from = tabIdOf(readSettingsQuery(await searchParams).from);
  return (
    <SettingsScreen name="export" from={from}>
      <Export fresh={await hasFreshSession()} />
    </SettingsScreen>
  );
}
