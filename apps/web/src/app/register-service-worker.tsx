'use client';

import { useEffect } from 'react';

/** Where the service worker is served from (public/sw.js). */
export const SERVICE_WORKER_PATH = '/sw.js';

/**
 * Registers the service worker that makes the app installable (R-7, #438).
 * Renders nothing; a browser without service workers, or a refused
 * registration, just leaves the app a website.
 */
export function RegisterServiceWorker(): null {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register(SERVICE_WORKER_PATH).catch(() => {
      // Not installable then; nothing else depends on it.
    });
  }, []);
  return null;
}
