'use client';

import { useTranslations } from 'next-intl';
import { useId, type JSX } from 'react';
import { SECONDARY_BUTTON } from '../buttons';
import { useInstall } from '../use-install';
import { SECTION_TITLE, SETTINGS_CARD } from './styles';

/**
 * Install the app (R-7, #438): a button that opens the browser's install
 * prompt on demand, or on iOS Safari the Add to Home Screen steps. Nothing
 * when the app is installed or the browser has no install to offer, where
 * the browser's own menu remains the way.
 */
export function InstallApp(): JSX.Element | null {
  const t = useTranslations('settings.install');
  const titleId = useId();
  const { mode, prompt } = useInstall();
  if (mode === 'none') return null;
  return (
    <section aria-labelledby={titleId} className={SETTINGS_CARD}>
      <h2 id={titleId} className={SECTION_TITLE}>
        {t('title')}
      </h2>
      <p className="text-fg-muted">{mode === 'ios' ? t('ios') : t('intro')}</p>
      {mode === 'prompt' ? (
        <div>
          <button
            type="button"
            className={SECONDARY_BUTTON}
            onClick={() => {
              void prompt();
            }}
          >
            {t('button')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
