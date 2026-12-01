import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { ROUTES } from '../../../lib/routes';
import { requireOnboarded } from '../../../server/session';
import { PageHeader } from '../../shell/page-header';
import { CONTENT } from '../../surfaces';
import { ImportForm } from './import-form';

function Header(): JSX.Element {
  const t = useTranslations();
  return (
    <PageHeader
      back={{ href: ROUTES.games, parent: t('nav.games') }}
      title={t('games.import.title')}
    >
      <p className="text-fg-muted">{t('games.import.intro')}</p>
    </PageHeader>
  );
}

/**
 * Add games to My games (#434) from a PGN file or pasted text. The names the
 * side is matched against are read on the server, in the action.
 */
export default async function AddGamesPage(): Promise<JSX.Element> {
  await requireOnboarded();
  return (
    <main className={`${CONTENT} gap-8`}>
      <Header />
      <ImportForm />
    </main>
  );
}
