// Where the fake Chess.com server of the E2E listens (#436): one fixed
// loopback port, so playwright.config.ts can point the app's
// CHESSCOM_API_URL at it and the specs can reach its control endpoint.
// Neither value is a secret; the fake serves only what a test sets.

/** The fake's port, unless the environment moves it (two runs at once). */
export const FAKE_CHESSCOM_PORT = Number(
  process.env['FAKE_CHESSCOM_PORT'] ?? '3192',
);

/** The fake's origin: the app's CHESSCOM_API_URL and the specs' control base. */
export const FAKE_CHESSCOM_URL = `http://127.0.0.1:${String(FAKE_CHESSCOM_PORT)}`;
