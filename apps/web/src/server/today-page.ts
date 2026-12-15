import 'server-only';
// Today's page (#381 part 2): the summary, the cards of the repertoires the
// player trains (R-244, R-251), the open fork offers, and the linked notice
// after accepting an invite (R-234).
import type { PaceHint } from '@mychess/chess';
import { playerCoaches, syncGameTraining } from '@mychess/db';
import { trainsToday, type Account } from '@mychess/domain';
import { todayForkOffers, type TodayForkOffer } from './assignment-pages';
import type { LinkedQuery } from '../lib/routes';
import { getDb } from './db';
import { currentPaceHint } from './pace-hint';
import { repertoireCards, type RepertoireCardData } from './repertoire-cards';
import { todaySummary, type TodaySummary } from './training';

/** Whom an invite just accepted linked the player with (R-234). */
export interface LinkedFact {
  readonly coachName: string;
  /** The group the invite came through, when the player is in it. */
  readonly groupName: string | null;
}

export interface TodayPage {
  readonly displayName: string;
  readonly summary: TodaySummary;
  /** The pace suggested after a week of easy or hard days (R-307), or null. */
  readonly paceHint: PaceHint | null;
  /** Every repertoire the player trains, in Today's order (R-221). */
  readonly cards: readonly RepertoireCardData[];
  readonly offers: readonly TodayForkOffer[];
  /** The linked notice after accepting an invite, or null. */
  readonly linked: LinkedFact | null;
}

/**
 * The linked notice's fact: the coach of the query's `coachId` among the
 * player's own coaches, and the group of its `groupId` among the player's
 * groups of that coach (readLinkedQuery). Names come from the links, never
 * from the URL, so a coach the player is not linked with names no one.
 */
async function linkedFact(
  playerId: string,
  { coachId, groupId }: LinkedQuery,
): Promise<LinkedFact | null> {
  if (coachId === undefined) return null;
  const coaches = await playerCoaches(getDb(), playerId);
  const coach = coaches.find(({ id }) => id === coachId);
  if (coach === undefined) return null;
  const group = coach.groups.find(({ id }) => id === groupId);
  return { coachName: coach.displayName, groupName: group?.name ?? null };
}

/**
 * The session account's Today page. Their games are brought into training
 * first (R-315, R-318: traced, and checked again after a repertoire
 * change), so the read that follows has the moves a mistake lapsed due.
 * The summary and the cards share one request-cached snapshot read; the
 * cards come in Today's order, only those the domain says Today lists
 * (trainsToday, R-221, R-230). Every part is read for `account`, the
 * session account the page holds.
 */
export async function todayPage(
  account: Account,
  linkedQuery: LinkedQuery,
): Promise<TodayPage> {
  await syncGameTraining(getDb(), account.id, new Date());
  const [summary, paceHint, cards, offers, linked] = await Promise.all([
    todaySummary(account),
    currentPaceHint(account),
    repertoireCards(account),
    todayForkOffers(account),
    linkedFact(account.id, linkedQuery),
  ]);
  return {
    displayName: account.displayName,
    summary,
    paceHint,
    cards: cards.filter(trainsToday),
    offers,
    linked,
  };
}
