// What the Lichess import journey (games-lichess.spec.ts, #435) sets and
// removes straight in the E2E database: the account's Lichess link, the
// once-a-minute counter, and, at the end, everything the account owns. Only
// the test's own fresh @mychess.test accounts are touched, found by their
// email; every value is a bound parameter.
import { randomUUID } from 'node:crypto';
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

/** Links Lichess account `username` (lower case) to the account of `email`. */
export async function linkLichess(
  email: string,
  username: string,
): Promise<void> {
  // A crashed run's link (one per Lichess id): only a test account's goes.
  await query(
    `delete from provider_accounts
      where provider_id = 'lichess' and provider_account_id = $1
        and account_id in (select id from accounts where email ~ '^e2e-[0-9a-f]{8}-[0-9a-f]{3}@mychess\\.test$')`,
    [username],
  );
  await query(
    `insert into provider_accounts
       (id, provider_account_id, provider_id, account_id, created_at, updated_at)
     select $1, $2, 'lichess', a.id, now(), now()
       from accounts a where a.email = $3`,
    [randomUUID(), username, requireFreshEmail(email)],
  );
}

/**
 * Lets the account import again at once: removes its once-a-minute counter
 * (`request_counters`, key `lichess-import:<account id>`).
 */
export async function clearImportLimit(email: string): Promise<void> {
  await query(
    `delete from request_counters
      where key = 'lichess-import:' || (select id from accounts where email = $1)`,
    [requireFreshEmail(email)],
  );
}

/** The creation time of the account's import cursor, in ms; null if none. */
export async function importCursor(email: string): Promise<number | null> {
  const { rows } = await query(
    `select (extract(epoch from s.last_game_at) * 1000)::bigint as ms
       from game_sync s join accounts a on a.id = s.player_account_id
      where a.email = $1 and s.source = 'lichess'`,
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
 * go with it (cascading), and its import counter.
 */
export async function removeLichessTestAccount(email: string): Promise<void> {
  await clearImportLimit(email);
  await query('delete from accounts where email = $1', [
    requireFreshEmail(email),
  ]);
}
