import { createDb, type Db } from '@mychess/db';
import { useTestDatabase } from '@mychess/db/testing';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../../src/app/api/health/route';

const { db: testDb } = useTestDatabase();

// Nothing listens on port 1: the connection is refused at once.
const unreachable = createDb('postgres://mychess:mychess@127.0.0.1:1/mychess');

const server = vi.hoisted(() => {
  const state: { db: Db | undefined; calls: number } = {
    db: undefined,
    calls: 0,
  };
  return state;
});

// The process's one pool (src/server/db.ts): the route opens none of its
// own, so a burst of checks cannot exhaust the database's connections.
vi.mock('../../src/server/db', () => ({
  getDb: () => {
    server.calls += 1;
    if (server.db === undefined) throw new Error('no db for this test');
    return server.db;
  },
}));

afterEach(() => {
  vi.restoreAllMocks();
  server.db = undefined;
  server.calls = 0;
});

afterAll(async () => {
  await unreachable.close();
});

describe('GET /api/health', () => {
  it('answers ok through the shared pool when the database is reachable', async () => {
    server.db = testDb;

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ status: 'ok', database: 'up' });
    expect(server.calls).toBe(1);
  });

  it('answers 503 when the database cannot be reached, logging no error object', async () => {
    server.db = unreachable.db;
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    const response = await GET();

    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      status: 'unavailable',
      database: 'down',
    });
    expect(logged).toHaveBeenCalledExactlyOnceWith(
      'health: database unreachable',
      expect.any(String),
    );
  });
});
