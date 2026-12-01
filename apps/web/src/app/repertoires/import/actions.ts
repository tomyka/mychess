'use server';

// The PGN import's actions. Each authenticates, then hands the untrusted
// input to the import use cases, which parse it, re-import the text and
// check access. The owner is always the session account.
import { redirect } from 'next/navigation';
import { repertoireVariationRoute, repertoireRoute } from '../../../lib/routes';
import {
  confirmImport,
  previewImport,
  type ImportRefused,
  type PreviewOutcome,
} from '../../../server/import-preview';
import { requireOnboarded } from '../../../server/session';

/** What the upload would import: the summary, variations and skipped games (R-64). */
export async function previewImportAction(
  input: unknown,
): Promise<PreviewOutcome> {
  const account = await requireOnboarded();
  return previewImport(account, input, new Date());
}

/**
 * Imports the upload and opens the repertoire on the first variation it
 * brought; a refusal is returned.
 */
export async function confirmImportAction(
  input: unknown,
): Promise<ImportRefused> {
  const account = await requireOnboarded();
  const done = await confirmImport(account, input, new Date());
  if (!done.ok) return done;
  redirect(
    done.variationId === null
      ? repertoireRoute(done.id)
      : repertoireVariationRoute(done.id, done.variationId),
  );
}
