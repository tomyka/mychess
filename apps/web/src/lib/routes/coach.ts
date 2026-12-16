/** The coach dashboard's pages. */
import { ROUTES } from './paths';

/**
 * One linked player's page in the coach dashboard. The Coach section calls
 * its players Students (R-310); `/coach/players/...` redirects here.
 */
export const coachPlayerPath = (playerId: string): string =>
  `${ROUTES.coach}/students/${encodeURIComponent(playerId)}`;

/** A player's repertoire shared with the coach, in the coach dashboard. */
export const coachSharedRepertoirePath = (
  playerId: string,
  repertoireId: string,
): string =>
  `${coachPlayerPath(playerId)}/repertoires/${encodeURIComponent(repertoireId)}`;

/** A player's progress on one repertoire, in the coach dashboard (R-152). */
export const coachProgressPath = (
  playerId: string,
  repertoireId: string,
): string =>
  `${coachPlayerPath(playerId)}/progress/${encodeURIComponent(repertoireId)}`;

/** One group's page in the coach dashboard. */
export const coachGroupPath = (groupId: string): string =>
  `${ROUTES.coach}/groups/${encodeURIComponent(groupId)}`;
