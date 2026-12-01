'use client';

import { useTranslations } from 'next-intl';
import {
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
  type JSX,
} from 'react';
import { installMode, isIosSafari } from '../../lib/install-mode';
import { SECONDARY_BUTTON } from '../buttons';
import { SECTION_TITLE, SETTINGS_CARD } from './styles';

/** The browser's install prompt, held until the button is pressed. */
interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
}

function isInstallPrompt(event: Event): event is InstallPrompt {
  return 'prompt' in event && typeof event.prompt === 'function';
}

// What the browser is does not change while the page is open.
const never = (): (() => void) => () => undefined;

// iOS Safari says so with `navigator.standalone`, others with the media query.
function readStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in navigator && navigator.standalone === true)
  );
}

function readIosSafari(): boolean {
  return isIosSafari(navigator.userAgent);
}

/**
 * The browser's install prompt as it is offered, and a way to forget it:
 * a prompt can be shown once, and `appinstalled` ends the offer.
 */
function useOffered(): {
  readonly offered: InstallPrompt | null;
  readonly clear: () => void;
} {
  const [offered, setOffered] = useState<InstallPrompt | null>(null);
  useEffect(() => {
    const onOffer = (event: Event): void => {
      // Stop the browser's own mini-infobar: the button is the offer.
      event.preventDefault();
      if (isInstallPrompt(event)) setOffered(event);
    };
    const onInstalled = (): void => {
      setOffered(null);
    };
    window.addEventListener('beforeinstallprompt', onOffer);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onOffer);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);
  return {
    offered,
    clear: () => {
      setOffered(null);
    },
  };
}

/**
 * Install the app (R-7, #438): a button that opens the browser's install
 * prompt on demand, or on iOS Safari the Add to Home Screen steps. Nothing
 * when the app is installed or the browser has no install to offer, where
 * the browser's own menu remains the way.
 */
export function InstallApp(): JSX.Element | null {
  const t = useTranslations('settings.install');
  const titleId = useId();
  // Until the page is on the client, assume installed: render nothing.
  const standalone = useSyncExternalStore(never, readStandalone, () => true);
  const iosSafari = useSyncExternalStore(never, readIosSafari, () => false);
  const { offered, clear } = useOffered();
  const mode = installMode({
    standalone,
    iosSafari,
    offered: offered !== null,
  });
  if (mode === 'none') return null;
  return (
    <section aria-labelledby={titleId} className={SETTINGS_CARD}>
      <h2 id={titleId} className={SECTION_TITLE}>
        {t('title')}
      </h2>
      <p className="text-fg-muted">{mode === 'ios' ? t('ios') : t('intro')}</p>
      {offered === null ? null : (
        <div>
          <button
            type="button"
            className={SECONDARY_BUTTON}
            onClick={() => {
              void offered.prompt().finally(clear);
            }}
          >
            {t('button')}
          </button>
        </div>
      )}
    </section>
  );
}
