'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import {
  settingsPagePath,
  settingsScreenOfHash,
  tabIdOf,
} from '../../lib/routes';

/**
 * Takes an old one-page Settings link (`/settings#coaches`, `#training`) to
 * its screen (#485), keeping the tab it was opened from; the hash never
 * reaches the server, so this runs in the browser.
 */
export function OldSettingsHash(): null {
  const router = useRouter();
  const from = tabIdOf(useSearchParams().get('from'));
  useEffect(() => {
    const screen = settingsScreenOfHash(window.location.hash);
    if (screen !== null) router.replace(settingsPagePath(screen, from));
  }, [router, from]);
  return null;
}
