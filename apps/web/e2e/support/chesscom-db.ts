// What the Chess.com journey (games-chesscom.spec.ts, #436) reads and
// removes straight in the E2E database: a crashed run's link, the
// once-a-minute counters, the import cursor, and, at the end, everything the
// account owns. Only the test's own fresh @mychess.test accounts are
// touched, found by their email; every value is a bound parameter.
import pg from 'pg';
import { requireFreshEmail } from './journey';

/** The database the app under test uses (playwright.config.ts, same default). */
const DATABASE_URL =
  process.env['DATABASE_URL'] ??
  'postgres://mychess:mychess@127.0.0.1:5432/mychess';

/** Runs one statement with its values bound, on a connection of its own. */
async function query(
  text: string,
  values: readonly unknown[],
): Promise<pg.QueryResult> {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return await client.query(text, [...values]);
  } finally {
    await client.end();
  }
}

/**
 * Frees Chess.com account `username` (lower case) from a crashed run's test
 * account, which would hold it (one MyChess account each).
 */
export async function freeChesscomAccount(username: string): Promise<void> {
  await query(
    `delete from provider_accounts
      where provider_id = 'chesscom' and provider_account_id = $1
        and account_id in (select id from accounts where email ~ '^e2e-[0-9a-f]{8}-[0-9a-f]{3}@mychess\\.test$')`,
    [username],
  );
}

/**
 * Lets the account import and check again at once: removes its
 * once-a-minute counters (`chesscom-import:<id>`, `chesscom-check:<id>`).
 */
export async function clearChesscomLimits(email: string): Promise<void> {
  await query(
    `delete from request_counters
      where key in (
        select 'chesscom-import:' || id from accounts where email = $1
        union all
        select 'chesscom-check:' || id from accounts where email = $1)`,
    [requireFreshEmail(email)],
  );
}

/** The time of the account's Chess.com import cursor, in ms; null if none. */
export async function chesscomCursor(email: string): Promise<number | null> {
  const { rows } = await query(
    `select (extract(epoch from s.last_game_at) * 1000)::bigint as ms
       from game_sync s join accounts a on a.id = s.player_account_id
      where a.email = $1 and s.source = 'chesscom'`,
    [requireFreshEmail(email)],
  );
  const row: unknown = rows[0];
  if (row === undefined) return null;
  const ms: unknown =
    typeof row === 'object' && row !== null && 'ms' in row ? row.ms : null;
  return Number(ms);
}

/**
 * Removes the test's account with all it owns: its link, games and cursor
 * go with it (cascading); its counters and pending code go by hand.
 */
export async function removeChesscomTestAccount(email: string): Promise<void> {
  await clearChesscomLimits(email);
  await query(
    `delete from verifications
      where identifier = 'chesscom-link:' || (select id from accounts where email = $1)`,
    [requireFreshEmail(email)],
  );
  await query('delete from accounts where email = $1', [
    requireFreshEmail(email),
  ]);
}
