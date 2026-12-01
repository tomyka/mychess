// Where the fake Lichess games server of the E2E listens (#435): one fixed
// loopback port, so playwright.config.ts can point the app's LICHESS_API_URL
// at it and the specs can reach its control endpoint. Neither value is a
// secret; the fake serves only what a test sets.

/** The fake's port, unless the environment moves it (two runs at once). */
export const FAKE_LICHESS_PORT = Number(
  process.env['FAKE_LICHESS_PORT'] ?? '3191',
);

/** The fake's origin: the app's LICHESS_API_URL and the specs' control base. */
export const FAKE_LICHESS_URL = `http://127.0.0.1:${String(FAKE_LICHESS_PORT)}`;
