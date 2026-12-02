// Test-only entry point (`@mychess/db/testing`): the test database's whole
// life, for the db suite and any later suite that needs a real Postgres,
// the audit email key tests hash with, and the account row a sign-up
// creates (`signedUpAccount`). `inviteTokenHash` is here for
// fixtures that write invite rows directly: runtime callers hand the raw
// token to previewInvite and acceptInvite and never see how it is stored.
// Never imported by runtime code; lint enforces that (eslint.config.mjs).
export { inviteTokenHash } from '../invite-token';
export { TEST_AUDIT_EMAIL_KEY } from './audit-key';
// Fixture shortcuts over the person's own paths: a delete confirmed for
// them (deleteConfirmedAccount) and one share added or ended (setShares).
export { deleteAccount } from './delete-account';
export { shareRepertoire, unshareRepertoire, type ShareChange } from './shares';
// The persona seed (S8 lead decision 3): the definitions, for E2E fixtures,
// and the seed itself; the seed:personas script runs it on the local stack.
export {
  PERSONA_ACCOUNTS,
  PERSONA_GROUP,
  PERSONA_LINKS,
  type PersonaAccount,
  type PersonaKey,
} from './personas/accounts';
export {
  PERSONA_ASSIGNMENTS,
  PERSONA_FORKS,
  PERSONA_COACH_NOTES,
  PERSONA_COMMENTS,
  PERSONA_NOTES,
  PERSONA_SHARES,
  PERSONA_TRAINING,
} from './personas/definitions';
export { type PersonaRepertoire } from './personas/lines';
export { PERSONA_REPERTOIRES } from './personas/repertoires';
export { seedPersonas, type SeedSummary } from './personas/seed';
export { signedUpAccount } from './signed-up-account';
export {
  startTestDatabase,
  useTestDatabase,
  type TestDatabase,
  type TestDatabaseConnection,
} from './database';
