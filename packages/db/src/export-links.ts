// The account export's provider links (R-40): Google, Lichess and Chess.com
// (#436), oldest first; never a token. Kept apart from account-export.ts,
// which is long enough.
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from './client';
import { providerAccounts } from './schema';

/** One link as the export holds it. */
export interface ExportedLink {
  readonly provider: string;
  /** The linked username, for a Chess.com link (#436); null otherwise. */
  readonly username: string | null;
  readonly linkedAt: string;
}

const linkRowsSchema = z.array(
  z.object({
    provider: z.string().min(1),
    username: z.string().nullable(),
    linkedAt: z.date(),
  }),
);

/** The account's provider links, oldest first. */
export async function exportedLinks(
  db: Executor,
  id: string,
): Promise<ExportedLink[]> {
  const links = linkRowsSchema.parse(
    await db
      .select({
        provider: providerAccounts.providerId,
        username: providerAccounts.username,
        linkedAt: providerAccounts.createdAt,
      })
      .from(providerAccounts)
      .where(eq(providerAccounts.ownerAccountId, id))
      .orderBy(providerAccounts.createdAt, providerAccounts.id),
  );
  return links.map((link) => ({
    ...link,
    linkedAt: link.linkedAt.toISOString(),
  }));
}
