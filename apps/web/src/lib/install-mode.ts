/** What the Install card offers (#438). */
export type InstallMode = 'none' | 'prompt' | 'ios';

export interface InstallEnv {
  /** The app already runs as an installed app. */
  readonly standalone: boolean;
  /** The browser is Safari on an iPhone or iPad: no install prompt API. */
  readonly iosSafari: boolean;
  /** The browser has offered its install prompt (`beforeinstallprompt`). */
  readonly offered: boolean;
}

/**
 * Installed: nothing. Offered a prompt: the button. iOS Safari, which never
 * offers one: the "Add to Home Screen" hint. Any other browser: nothing,
 * its own menu is the way.
 */
export function installMode(env: InstallEnv): InstallMode {
  if (env.standalone) return 'none';
  if (env.offered) return 'prompt';
  return env.iosSafari ? 'ios' : 'none';
}

const IOS_DEVICE = /iPhone|iPad|iPod/;
// Chrome, Firefox and Edge on iOS carry these tokens and cannot add to the
// home screen from their own menu the way Safari does.
const IOS_OTHER_BROWSER = /CriOS|FxiOS|EdgiOS|OPiOS/;

/** Whether a user agent string is Safari on iOS. */
export function isIosSafari(userAgent: string): boolean {
  return IOS_DEVICE.test(userAgent) && !IOS_OTHER_BROWSER.test(userAgent);
}
