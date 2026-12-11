import 'server-only';
// The coach's progress page loader (R-152). It starts with requireCoach()
// and parses its ids before any read; the acting coach is always the
// session's. The db read decides access through the domain and filters
// again in SQL; an undefined read is a plain 404 (S4 plan decision 4).
import { coachRepertoireProgress, type RepertoireRef } from '@mychess/db';
import type { VariationProgress, Standing } from '@mychess/chess';
import {
  coachViewTag,
  vilniusDay,
  type AccountRef,
  type DatedAssignmentStatus,
  type RepertoireCard,
} from '@mychess/domain';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { accountIdSchema } from './account-id';
import { variationLabelOf } from './variation-names';
import { requireCoach } from './coaching';
import { getDb } from './db';

/** A variation of the progress page, with its title. */
export interface VariationRow extends Omit<VariationProgress, 'variation'> {
  readonly id: string;
  readonly title: string;
}

/** The progress page (R-152). */
export interface ProgressPage {
  readonly player: AccountRef;
  readonly repertoire: RepertoireRef;
  /** Tagged by the player page's rule (coachViewTag). */
  readonly tag: RepertoireCard['tag'];
  /** The assignment's deadline and status; null for a shared repertoire. */
  readonly status: DatedAssignmentStatus | null;
  /** Today in Vilnius, so the server and the browser word deadlines alike. */
  readonly today: string;
  readonly standing: Standing;
  readonly variations: readonly VariationRow[];
}

const idsSchema = z.object({
  playerId: accountIdSchema,
  repertoireId: z.uuid(),
});

/**
 * One player's progress on one repertoire. A malformed id, an unlinked
 * player, a private or forked repertoire: all 404.
 */
export async function coachProgressData(
  rawPlayerId: unknown,
  rawRepertoireId: unknown,
): Promise<ProgressPage> {
  const coach = await requireCoach();
  const parsed = idsSchema.safeParse({
    playerId: rawPlayerId,
    repertoireId: rawRepertoireId,
  });
  if (!parsed.success) notFound();
  const now = new Date();
  const view =
    (await coachRepertoireProgress(
      getDb(),
      { coachId: coach.id, ...parsed.data },
      now,
    )) ?? notFound();
  const title = variationLabelOf(view.graph);
  const { counts, mastered, variations } = view.progress;
  return {
    player: view.player,
    repertoire: view.repertoire,
    tag: coachViewTag(view),
    status: view.status,
    today: vilniusDay(now),
    standing: { counts, mastered },
    variations: variations.map(({ variation, ...rest }) => ({
      ...rest,
      id: variation.id,
      title: title(variation),
    })),
  };
}
