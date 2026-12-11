import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { ROUTES } from '../../lib/routes';
import { CardSkeletons } from '../card-skeletons';
import { PageHeader } from '../shell/page-header';

/**
 * A Settings page while it loads, in the open screen's pane (#485): the
 * header, then one card about a screen's height.
 */
export default function SettingsLoading(): JSX.Element {
  const t = useTranslations();
  return (
    <main aria-busy="true" className="flex flex-col gap-6">
      <PageHeader
        back={{ href: ROUTES.home, parent: t('nav.today') }}
        title={t('settings.title')}
      />
      <CardSkeletons sizes={['h-[26rem]']} />
    </main>
  );
}
