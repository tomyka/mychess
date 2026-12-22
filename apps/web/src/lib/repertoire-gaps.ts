/**
 * One gap from the player's own games (R-323), as the repertoire page
 * shows it: the position (a position key the repertoire has opponent
 * replies at), the opponent move played there, how many games, and the
 * most recent of them.
 */
export interface RepertoireGap {
  readonly fromKey: string;
  readonly san: string;
  readonly games: number;
  readonly lastGameId: string;
}
