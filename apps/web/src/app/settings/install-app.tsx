'use client';

import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { SECONDARY_BUTTON } from '../buttons';
import { useInstall } from '../use-install';

/**
 * Install the app (R-7, #438): a button that opens the browser's install
 * prompt on demand, or on iOS Safari the Add to Home Screen steps; the
 * content of its own Settings screen (#485). Where the app is installed or
 * the browser has no install to offer, one line says so: the browser's own
 * menu remains the way.
 */
export function InstallApp(): JSX.Element {
  const t = useTranslations('settings.install');
  const { mode, prompt } = useInstall();
  if (mode === 'none') return <p className="text-fg-muted">{t('none')}</p>;
  return (
    <>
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
    </>
  );
}
