import { canonicalEmail, type AdminRefusal } from '@mychess/domain';
import type { grantAdmin } from '../admin';
import { createDb } from '../client';
import { databaseEnvSchema } from '../config';
import { ok, refuse, type Result } from '@mychess/chess';
import { z } from 'zod';

/**
 * The admin CLI's environment: the database, plus the key its audit rows'
 * email hashes are keyed with (R-94), a per-environment random secret.
 */
const adminEnvSchema = databaseEnvSchema.extend({
  AUDIT_EMAIL_KEY: z.string().min(32),
});

/** `grantAdmin` or `disableAccount`: one audited Admin change. */
type AdminCommand = (
  ...args: Parameters<typeof grantAdmin>
) => Promise<Result<undefined, AdminRefusal>>;

const ACTOR_MAX = 64;

/**
 * The operator's name in ADMIN_ACTOR, trimmed: a login or an email, so
 * letters, digits and `. _ @ + -` only. Empty counts as missing: compose
 * passes a forgotten ADMIN_ACTOR as an empty string.
 */
const adminActorSchema = z
  .string()
  .trim()
  .min(1)
  .max(ACTOR_MAX)
  .regex(/^[A-Za-z0-9._@+-]+$/);

/** What the operator is told when ADMIN_ACTOR names nobody. */
const ACTOR_HELP = `set ADMIN_ACTOR to the name of the operator running this command (1-${String(ACTOR_MAX)} letters, digits or . _ @ + -)`;

/**
 * Who ran an admin command, for the audit row: `cli:<ADMIN_ACTOR>`. The
 * operator is named explicitly: in the container the OS user is always
 * `node`, which would tell the audit nothing.
 */
export function cliActor(
  value: string | undefined,
): Result<string, { readonly reason: 'admin.actorMissing' }> {
  const parsed = adminActorSchema.safeParse(value);
  return parsed.success
    ? ok(`cli:${parsed.data}`)
    : refuse('admin.actorMissing');
}

/**
 * The body of the admin:grant and admin:disable scripts: reads
 * DATABASE_URL and AUDIT_EMAIL_KEY (throwing before any connection when
 * either is missing or invalid), refuses to run without an operator in
 * ADMIN_ACTOR (`cliActor`), canonicalises the email in argv[2], runs
 * `change` as that operator with the key, prints `admin: <done> <email>` or
 * the refusal on stderr with exit code 1, before any connection where it
 * can.
 */
export async function runAdminCommand(
  command: string,
  done: string,
  change: AdminCommand,
): Promise<void> {
  const env = adminEnvSchema.parse(process.env);
  const actor = cliActor(process.env['ADMIN_ACTOR']);
  if (!actor.ok) {
    process.stderr.write(`${command}: ${ACTOR_HELP}\n`);
    process.exitCode = 1;
    return;
  }
  const email = canonicalEmail(process.argv[2] ?? '');
  if (!email.ok) {
    process.stderr.write(`${command}: ${email.refusal.reason}\n`);
    process.exitCode = 1;
    return;
  }
  const { db, close } = createDb(env.DATABASE_URL);
  try {
    const result = await change(db, {
      email: email.value,
      actor: actor.value,
      now: new Date(),
      key: env.AUDIT_EMAIL_KEY,
    });
    if (result.ok) {
      process.stdout.write(`admin: ${done} ${email.value}\n`);
    } else {
      process.stderr.write(`${command}: ${result.refusal.reason}\n`);
      process.exitCode = 1;
    }
  } finally {
    await close();
  }
}
