'use client';

import { useTranslations } from 'next-intl';
import { useId, useRef, useState, type JSX } from 'react';
import { PRIMARY_BUTTON, QUIET_ACTION } from '../buttons';
import { Sheet } from '../sheet';
import { useInstall } from '../use-install';

/**
 * "Install" in the phone's top row (#438): the browser's install prompt on
 * a press, or on iOS Safari a sheet with the Add to Home Screen steps.
 * Phones only (the browser's address bar offers install on a desktop), and
 * only where installing is possible and the app is not installed yet.
 */
export function InstallButton(): JSX.Element | null {
  const t = useTranslations('settings.install');
  const { mode, prompt } = useInstall();
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const opener = useRef<HTMLButtonElement>(null);
  if (mode === 'none') return null;
  return (
    <div className="md:hidden">
      <button
        ref={opener}
        type="button"
        className={`${QUIET_ACTION} px-3 text-sm font-semibold`}
        onClick={() => {
          if (mode === 'prompt') void prompt();
          else setOpen(true);
        }}
      >
        {t('short')}
      </button>
      <Sheet
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        titleId={titleId}
        returnFocusRef={opener}
      >
        <div className="flex flex-col gap-4">
          <h2 id={titleId} className="text-lg font-semibold">
            {t('title')}
          </h2>
          <p className="text-fg-muted">{t('ios')}</p>
          <button
            type="button"
            className={PRIMARY_BUTTON}
            onClick={() => {
              setOpen(false);
            }}
          >
            {t('close')}
          </button>
        </div>
      </Sheet>
    </div>
  );
}
