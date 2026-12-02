import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { z } from 'zod';
import * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;

/** A transaction on a Db, as `db.transaction` hands it to its callback. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** What every repository function runs on: the database, or a transaction. */
export type Executor = Db | Tx;

/**
 * The transaction option of a read that must see one snapshot across its
 * statements, or of a write whose checks must not race its statements.
 */
export const REPEATABLE_READ = { isolationLevel: 'repeatable read' } as const;

export interface DbHandle {
  readonly db: Db;
  // A property of function type, not a method shorthand: the implementation
  // is an arrow function with no `this`, and a method signature here would
  // trip `@typescript-eslint/unbound-method` at every destructuring call site.
  readonly close: () => Promise<void>;
}

/** A Postgres error's SQLSTATE code, such as 57P01 for a terminated session. */
const sqlStateSchema = z.object({ code: z.string() });

/**
 * What the log says of a pool error, as apps/web's logText does (security
 * L1 of #316, L4 of #446): its kind and SQLSTATE code, never its message,
 * which may hold the values of the query it broke.
 */
function poolErrorText(error: Error): string {
  const sqlState = sqlStateSchema.safeParse(error);
  return sqlState.success ? `${error.name} ${sqlState.data.code}` : error.name;
}

/**
 * A hardened pool and the Db over it. Not part of the package's entry point:
 * `createDb` is how runtime code connects, and the test database module
 * (src/testing) uses this to reach raw SQL with the same settings.
 */
export function connect(url: string): {
  readonly db: Db;
  readonly pool: pg.Pool;
} {
  const pool = new pg.Pool({
    connectionString: url,
    // A connection attempt that cannot complete fails instead of hanging a request.
    connectionTimeoutMillis: 5_000,
  });
  // An idle client whose server went away emits 'error' on the pool; without a
  // listener that is an uncaught exception and the whole process dies.
  pool.on('error', (error) => {
    console.error('database pool: idle client error', poolErrorText(error));
  });
  // A checked-out client whose server ends the session (such as an idle
  // transaction timeout, security M2a) emits 'error' with no pool listener
  // on it; the query that next uses it fails instead, and the pool drops
  // the unqueryable client on release.
  pool.on('connect', (client) => {
    client.on('error', (error) => {
      console.error('database pool: client error', poolErrorText(error));
    });
  });
  return { db: drizzle({ client: pool, schema }), pool };
}

export function createDb(url: string): DbHandle {
  const { db, pool } = connect(url);
  return { db, close: () => pool.end() };
}

/** Resolves if the database answers a trivial query; rejects otherwise. */
export async function ping(db: Db): Promise<void> {
  await db.execute(sql`select 1`);
}
