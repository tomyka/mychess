import { ping } from '@mychess/db';
import { getDb } from '../../../server/db';
import { logText } from '../../../server/log-text';

// Liveness for deploy smoke tests and uptime checks: the app answers, and so
// does its database. Machine-readable status values, not user-visible text.
const NO_STORE = { 'cache-control': 'no-store' };

/**
 * Pings through the process's one pool: a pool per request would let a
 * burst of checks open connections faster than they close. A missing
 * DATABASE_URL throws from getDb, outside the 503: it is a broken
 * deployment, not a database that is down.
 */
export async function GET(): Promise<Response> {
  const db = getDb();
  try {
    await ping(db);
    return Response.json(
      { status: 'ok', database: 'up' },
      { headers: NO_STORE },
    );
  } catch (error) {
    console.error('health: database unreachable', logText(error));
    return Response.json(
      { status: 'unavailable', database: 'down' },
      { status: 503, headers: NO_STORE },
    );
  }
}
