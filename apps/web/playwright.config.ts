import { defineConfig, devices } from '@playwright/test';
import { BROADCAST_FIXTURE_DIR } from './e2e/support/broadcast-fixture';
import {
  E2E_CRON_SECRET,
  E2E_LICHESS_TOKEN,
} from './e2e/support/community-env';
import {
  FAKE_CHESSCOM_PORT,
  FAKE_CHESSCOM_URL,
} from './e2e/support/fake-chesscom-env';
import {
  FAKE_LICHESS_PORT,
  FAKE_LICHESS_URL,
} from './e2e/support/fake-lichess-env';
import { MAILPIT_URL } from './e2e/support/mailpit-url';

// apps/web's E2E suite (test:e2e): a production build served by `next start`
// on its own port, driven in desktop Chromium and, for the journeys tagged
// @mobile, a phone profile. Both profiles run on Chromium, so CI installs
// only that browser. With
// E2E_BASE_URL set, the suite drives an app already running there and starts
// no server of its own: CI's e2e job runs it against the release image
// (infra/ci/e2e-stack.sh), with DATABASE_URL and MAILPIT_URL pointing at that
// stack's services. E2E_PORT moves the local server off 3100 (and
// E2E_OUTPUT_DIR its traces), so two agents can run the suite at once.
const PORT = Number(process.env['E2E_PORT'] ?? '3100');
const EXTERNAL_URL = process.env['E2E_BASE_URL'];
const BASE_URL = EXTERNAL_URL ?? `http://127.0.0.1:${String(PORT)}`;
const CI = process.env['CI'] === 'true';

/** A variable from the environment, or its local default. */
const fromEnv = (name: string, fallback: string): string =>
  process.env[name] ?? fallback;

// The app's environment (src/server/env.ts). CI's e2e job sets every one;
// locally the defaults are infra/compose.yaml's Postgres and Mailpit, so
// `pnpm test:e2e` works after `docker compose -f infra/compose.yaml up -d`
// and the migrate step (docs/operations.md). The secret only signs throwaway
// local sessions.
const APP_ENV = {
  DATABASE_URL: fromEnv(
    'DATABASE_URL',
    'postgres://mychess:mychess@127.0.0.1:5432/mychess',
  ),
  MYCHESS_ENV: fromEnv('MYCHESS_ENV', 'local'),
  BETTER_AUTH_SECRET: fromEnv(
    'BETTER_AUTH_SECRET',
    'local-e2e-only-secret-signs-throwaway-sessions',
  ),
  BETTER_AUTH_URL: BASE_URL,
  MAIL_TRANSPORT: fromEnv('MAIL_TRANSPORT', 'mailpit'),
  MAIL_FROM: fromEnv('MAIL_FROM', 'MyChess <noreply@mychess.test>'),
  // The tests read the same Mailpit (e2e/support/mailpit-url.ts): the
  // environment's, else .env.local's, else compose's.
  MAILPIT_URL,
  LICHESS_CLIENT_ID: fromEnv('LICHESS_CLIENT_ID', 'mychess-local'),
  // The FIDE search reads the committed fixture dumps, never
  // database.lichess.org (#316, e2e/support/broadcast-fixture.ts). The app
  // takes the directory only with the test sign-in on, which needs its
  // secret; like BETTER_AUTH_SECRET above, it guards throwaway sessions.
  MYCHESS_TEST_SIGNIN: fromEnv('MYCHESS_TEST_SIGNIN', 'true'),
  TEST_SIGNIN_SECRET: fromEnv(
    'TEST_SIGNIN_SECRET',
    'local-e2e-only-test-sign-in-secret-0123456789',
  ),
  FIDE_DUMP_FIXTURE_DIR: fromEnv(
    'FIDE_DUMP_FIXTURE_DIR',
    BROADCAST_FIXTURE_DIR,
  ),
  // The community broadcasts are on (#349), their Lichess API answered from
  // the same fixture directory; the journeys run the nightly route
  // (e2e/support/community-env.ts: neither value is a secret).
  LICHESS_TOKEN: E2E_LICHESS_TOKEN,
  CRON_SECRET: E2E_CRON_SECRET,
  // The Lichess games import (#435) asks a fake on this machine, started
  // below, never lichess.org (e2e/support/fake-lichess-server.ts).
  LICHESS_API_URL: FAKE_LICHESS_URL,
  // The Chess.com link and import (#436) ask a fake on this machine too,
  // never api.chess.com (e2e/support/fake-chesscom-server.ts).
  CHESSCOM_API_URL: FAKE_CHESSCOM_URL,
};

const WEB_SERVER = {
  command: `pnpm build && pnpm start --hostname 127.0.0.1 --port ${String(PORT)}`,
  url: BASE_URL,
  // Merged over the runner's own environment; these win over a developer's
  // apps/web/.env.local, which Next.js reads only for unset variables.
  env: APP_ENV,
  // Locally a server already on the port is reused (e.g. a manual
  // `next start`); CI always builds and starts its own.
  reuseExistingServer: !CI,
  timeout: 300_000,
};

// The fake Lichess games server the import journeys read (#435). Node 24
// strips the file's types. Not started when an external app is driven: that
// app's own LICHESS_API_URL decides. CI's stack runs the fake as a sidecar
// (infra/compose/e2e.yml, #445); elsewhere the Lichess journey skips itself
// when no fake answers.
const FAKE_LICHESS_SERVER = {
  command: 'node e2e/support/fake-lichess-server.ts',
  url: `${FAKE_LICHESS_URL}/__requests`,
  env: { FAKE_LICHESS_PORT: String(FAKE_LICHESS_PORT) },
  reuseExistingServer: !CI,
  timeout: 30_000,
};

// The fake Chess.com the link and import journey reads (#436), started and
// skipped the same way as the fake Lichess.
const FAKE_CHESSCOM_SERVER = {
  command: 'node e2e/support/fake-chesscom-server.ts',
  url: `${FAKE_CHESSCOM_URL}/__requests`,
  env: { FAKE_CHESSCOM_PORT: String(FAKE_CHESSCOM_PORT) },
  reuseExistingServer: !CI,
  timeout: 30_000,
};

export default defineConfig({
  testDir: 'e2e',
  outputDir: fromEnv('E2E_OUTPUT_DIR', 'test-results'),
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  // One at a time: the tests share one Mailpit inbox and one database.
  workers: 1,
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    // A missing element fails in seconds, not after the whole test timeout
    // and its retry: in #307 two stale titles ran the job past its limit.
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  // Desktop runs every journey; the phone profile only the journeys tagged
  // @mobile, whose phone path differs (tap input, the phone layout), R-213.
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'pixel-7', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
  ...(EXTERNAL_URL === undefined
    ? { webServer: [WEB_SERVER, FAKE_LICHESS_SERVER, FAKE_CHESSCOM_SERVER] }
    : {}),
});
