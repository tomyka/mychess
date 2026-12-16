/**
 * The Content-Security-Policy (#509, #512): every load and fetch from this
 * site only, so an injected script could neither load more code nor send
 * anything to another site.
 *
 * A page allows only the scripts that carry its request's nonce, and the
 * scripts those load ('strict-dynamic'): Next puts the nonce on its own
 * scripts, so an injected inline script does not run. Every page renders
 * per request (the root layout reads the theme cookie), so each has one.
 *
 * Styles may be inline: React renders `style` attributes, and a nonce in
 * style-src would turn 'unsafe-inline' off. Images also come from data:
 * URLs (the board's pieces and squares are inline SVG). 'wasm-unsafe-eval'
 * lets the engine compile its WebAssembly (ADR 0011); `next dev` alone also
 * needs 'unsafe-eval' for React's development build.
 *
 * form-action 'self' leaves the Google and Lichess sign-in alone: Better
 * Auth's client starts it with fetch and then navigates by script, which no
 * form submission governs.
 */

/** What every response's policy holds, a page's or not. */
const COMMON = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];

const devEval = (dev: boolean): string => (dev ? " 'unsafe-eval'" : '');

/** A page's policy: its scripts are those carrying `nonce`, and what they load. */
export const pagePolicy = (nonce: string, dev: boolean): string =>
  [
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${devEval(dev)}`,
    ...COMMON,
  ].join('; ');

/**
 * The policy of a response that is not a page: a worker's script (the
 * engine, the service worker) runs under its own response's policy, so it
 * may run this site's scripts and compile WebAssembly; a route handler's
 * answer is data. Neither has a nonce to give.
 */
export const scriptPolicy = (dev: boolean): string =>
  [`script-src 'self' 'wasm-unsafe-eval'${devEval(dev)}`, ...COMMON].join('; ');

/** The paths that are not pages: route handlers, the engine's files, the service worker. */
const NOT_A_PAGE = /^\/(?:api\/|engine\/|sw\.js$)/;

/** Whether `pathname` answers with a page, which gets a nonce. */
export const isPage = (pathname: string): boolean => !NOT_A_PAGE.test(pathname);

/** A fresh nonce: 16 random bytes, base64. */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
