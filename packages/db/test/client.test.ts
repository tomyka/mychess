import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect } from '../src/client';

// Never connected to: the pool only opens a connection for a query.
const URL = 'postgres://mychess:mychess@127.0.0.1:1/mychess';

/** A driver error whose message names a value it was handed. */
const secretError = (): Error =>
  Object.assign(new Error('value "ruta@example.lt" violates'), {
    code: '57P01',
  });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the pool error listeners', () => {
  it('log an idle client error by its kind and code, never its message', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {
      // asserted below
    });
    const { pool } = connect(URL);

    pool.emit('error', secretError());

    expect(logged).toHaveBeenCalledExactlyOnceWith(
      'database pool: idle client error',
      'Error 57P01',
    );
    await pool.end();
  });

  it('log a checked-out client error by its kind, never its message', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {
      // asserted below
    });
    const { pool } = connect(URL);
    const client = new EventEmitter();
    pool.emit('connect', client);

    client.emit('error', new TypeError('value "ruta@example.lt"'));

    expect(logged).toHaveBeenCalledExactlyOnceWith(
      'database pool: client error',
      'TypeError',
    );
    await pool.end();
  });
});
