import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { disableAccount } from '../src';
import { auditEmailHash } from '../src/audit-email';
import { grantAdmin } from '../src/admin';
import { cliActor, runAdminCommand } from '../src/bin/admin-command';
import type * as Client from '../src/client';
import { TEST_AUDIT_EMAIL_KEY, useTestDatabase } from '../src/testing';
import { seedAccount } from './support/accounts';

/** How many connections the command opened, and how many it closed. */
const pools = vi.hoisted(() => ({ opened: 0, closed: 0 }));

vi.mock('../src/client', async (importOriginal) => {
  const real = await importOriginal<typeof Client>();
  return {
    ...real,
    createDb: (url: string): Client.DbHandle => {
      const handle = real.createDb(url);
      pools.opened += 1;
      return {
        db: handle.db,
        close: async () => {
          pools.closed += 1;
          await handle.close();
        },
      };
    },
  };
});

const { db, client, url } = useTestDatabase();
const RUTA_HASH = auditEmailHash('ruta@example.lt', TEST_AUDIT_EMAIL_KEY);
/** Who the commands record as having acted: the operator in ADMIN_ACTOR. */
const ACTOR = 'cli:ruta.admin';
const argv = process.argv;
let out: string[];
let err: string[];

beforeEach(() => {
  out = [];
  err = [];
  pools.opened = 0;
  pools.closed = 0;
  vi.stubEnv('DATABASE_URL', url);
  vi.stubEnv('AUDIT_EMAIL_KEY', TEST_AUDIT_EMAIL_KEY);
  vi.stubEnv('ADMIN_ACTOR', 'ruta.admin');
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    out.push(String(chunk));
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
    err.push(String(chunk));
    return true;
  });
});

afterEach(() => {
  process.argv = argv;
  process.exitCode = undefined;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** Runs a script body as `node <script> ...args`. */
const runWith = (args: string[], run: () => Promise<void>): Promise<void> => {
  process.argv = ['node', 'admin.mjs', ...args];
  return run();
};

const audit = async (): Promise<unknown> =>
  (
    await client.query(
      'select action, target_email_hash, actor from admin_audit order by id',
    )
  ).rows;

describe('runAdminCommand', () => {
  it('canonicalises the email, grants as the operator in ADMIN_ACTOR and reports it', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await runWith(['  Ruta@Example.LT '], () =>
      runAdminCommand('admin:grant', 'granted', grantAdmin),
    );
    expect(out).toEqual(['admin: granted ruta@example.lt\n']);
    expect(err).toEqual([]);
    expect(process.exitCode).toBeUndefined();
    expect(pools).toEqual({ opened: 1, closed: 1 });
    expect(await audit()).toEqual([
      { action: 'grant-admin', target_email_hash: RUTA_HASH, actor: ACTOR },
    ]);
  });

  it('closes the connection even when the change throws', async () => {
    const failing = vi.fn().mockRejectedValue(new Error('boom'));
    await expect(
      runWith(['ruta@example.lt'], () =>
        runAdminCommand('admin:grant', 'granted', failing),
      ),
    ).rejects.toThrow('boom');
    expect(pools).toEqual({ opened: 1, closed: 1 });
  });

  it('reports the disable with its own verb', async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await runWith(['ruta@example.lt'], () =>
      runAdminCommand('admin:disable', 'disabled', disableAccount),
    );
    expect(out).toEqual(['admin: disabled ruta@example.lt\n']);
    expect(await audit()).toEqual([
      {
        action: 'disable-account',
        target_email_hash: RUTA_HASH,
        actor: ACTOR,
      },
    ]);
  });

  it('prints the refusal and exits 1 for an unknown account', async () => {
    await runWith(['nobody@example.lt'], () =>
      runAdminCommand('admin:grant', 'granted', grantAdmin),
    );
    expect(out).toEqual([]);
    expect(err).toEqual(['admin:grant: admin.accountNotFound\n']);
    expect(process.exitCode).toBe(1);
    expect(pools).toEqual({ opened: 1, closed: 1 });
  });

  it('hashes with the environment key, not a built-in one', async () => {
    const otherKey = 'z'.repeat(32);
    vi.stubEnv('AUDIT_EMAIL_KEY', otherKey);
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await runWith(['ruta@example.lt'], () =>
      runAdminCommand('admin:grant', 'granted', grantAdmin),
    );
    expect(await audit()).toEqual([
      {
        action: 'grant-admin',
        target_email_hash: auditEmailHash('ruta@example.lt', otherKey),
        actor: ACTOR,
      },
    ]);
  });

  it('passes the change the canonical email, actor, time and key', async () => {
    const change = vi.fn(grantAdmin);
    await seedAccount(db, 'a1', 'ruta@example.lt');
    const before = Date.now();
    await runWith(['Ruta@Example.LT'], () =>
      runAdminCommand('admin:grant', 'granted', change),
    );
    expect(change).toHaveBeenCalledOnce();
    const input = change.mock.calls[0]?.[1];
    expect(input).toMatchObject({
      email: 'ruta@example.lt',
      actor: ACTOR,
      key: TEST_AUDIT_EMAIL_KEY,
    });
    expect(input?.now.getTime()).toBeGreaterThanOrEqual(before);
    expect(input?.now.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it.each([
    ['missing', undefined],
    ['shorter than 32 characters', 'k'.repeat(31)],
  ])(
    'refuses to run with AUDIT_EMAIL_KEY %s, before opening a connection',
    async (_case, key) => {
      vi.stubEnv('AUDIT_EMAIL_KEY', key);
      const change = vi.fn(grantAdmin);
      await expect(
        runWith(['ruta@example.lt'], () =>
          runAdminCommand('admin:grant', 'granted', change),
        ),
      ).rejects.toThrow(/AUDIT_EMAIL_KEY/);
      expect(change).not.toHaveBeenCalled();
      expect(pools).toEqual({ opened: 0, closed: 0 });
      expect(out).toEqual([]);
    },
  );

  it('accepts a key of exactly 32 characters', async () => {
    vi.stubEnv('AUDIT_EMAIL_KEY', 'k'.repeat(32));
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await runWith(['ruta@example.lt'], () =>
      runAdminCommand('admin:grant', 'granted', grantAdmin),
    );
    expect(out).toEqual(['admin: granted ruta@example.lt\n']);
  });

  it.each([
    ['missing', undefined],
    ['empty, as compose passes a forgotten one', ''],
    ['only whitespace', '   '],
    ['over 64 characters', 'a'.repeat(65)],
    ['holding a character outside the allowed set', 'ruta; drop table'],
  ])(
    'refuses to run with ADMIN_ACTOR %s, before opening a connection',
    async (_case, actor) => {
      vi.stubEnv('ADMIN_ACTOR', actor);
      const change = vi.fn(grantAdmin);
      await runWith(['ruta@example.lt'], () =>
        runAdminCommand('admin:grant', 'granted', change),
      );
      expect(change).not.toHaveBeenCalled();
      expect(pools).toEqual({ opened: 0, closed: 0 });
      expect(out).toEqual([]);
      expect(err).toEqual([
        'admin:grant: set ADMIN_ACTOR to the name of the operator running this command (1-64 letters, digits or . _ @ + -)\n',
      ]);
      expect(process.exitCode).toBe(1);
    },
  );

  it('records a trimmed ADMIN_ACTOR of exactly 64 characters', async () => {
    const name = `o.${'p'.repeat(62)}`;
    vi.stubEnv('ADMIN_ACTOR', `  ${name} `);
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await runWith(['ruta@example.lt'], () =>
      runAdminCommand('admin:grant', 'granted', grantAdmin),
    );
    expect(await audit()).toEqual([
      {
        action: 'grant-admin',
        target_email_hash: RUTA_HASH,
        actor: `cli:${name}`,
      },
    ]);
  });

  it('refuses a missing email before touching the database', async () => {
    const change = vi.fn(grantAdmin);
    await runWith([], () => runAdminCommand('admin:disable', 'x', change));
    expect(change).not.toHaveBeenCalled();
    expect(pools).toEqual({ opened: 0, closed: 0 });
    expect(out).toEqual([]);
    expect(err).toEqual(['admin:disable: account.emailInvalid\n']);
    expect(process.exitCode).toBe(1);
  });
});

describe('cliActor', () => {
  it.each(['ruta', 'ops@mychess.lt', 'Ruta_V-2', 'a+b'])(
    'names the operator %s as cli:<name>',
    (name) => {
      expect(cliActor(name)).toEqual({ ok: true, value: `cli:${name}` });
    },
  );

  it('trims the name', () => {
    expect(cliActor(' ruta\n')).toEqual({ ok: true, value: 'cli:ruta' });
  });

  it.each([
    undefined,
    '',
    ' \t ',
    'a'.repeat(65),
    'ruta admin',
    'ruta/../x',
    'rūta',
  ])('refuses %j: no operator named', (value) => {
    expect(cliActor(value)).toEqual({
      ok: false,
      refusal: { reason: 'admin.actorMissing' },
    });
  });
});
