/** The browser's install prompt, held until a button is pressed. */
export interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
}

function isInstallPrompt(event: Event): event is InstallPrompt {
  return 'prompt' in event && typeof event.prompt === 'function';
}

// The browser sends `beforeinstallprompt` once per page load, early, and a
// page that was not listening then never sees it. So one store keeps it for
// the whole visit, whichever page's button asks later.
let offer: InstallPrompt | null = null;
let listening = false;
const watchers = new Set<() => void>();

function set(next: InstallPrompt | null): void {
  offer = next;
  for (const watcher of watchers) watcher();
}

function listen(): void {
  if (listening) return;
  listening = true;
  window.addEventListener('beforeinstallprompt', (event) => {
    // Stop the browser's own mini-infobar: the button is the offer.
    event.preventDefault();
    if (isInstallPrompt(event)) set(event);
  });
  window.addEventListener('appinstalled', () => {
    set(null);
  });
}

/** For useSyncExternalStore: starts listening on the first watcher. */
export function watchOffer(watcher: () => void): () => void {
  listen();
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

export function currentOffer(): InstallPrompt | null {
  return offer;
}

/** Shows the browser's prompt; it can be shown once, so the offer goes. */
export async function promptInstall(): Promise<void> {
  const held = offer;
  if (held === null) return;
  set(null);
  await held.prompt();
}
