import {
  gameSpeed,
  openingVariationHead,
  TIME_CONTROL,
  type GameSpeed,
  type Side,
} from '@mychess/chess';
import { z } from 'zod';
import { fideIdSchema, type FideId } from './fide-id';
import {
  calendarDate,
  GAME_RESULTS,
  outcomeFor,
  singleLineText,
  type GameResult,
  type PlayerOutcome,
} from './game-fields';

/** The PGN game results a broadcast header carries. */
export const BROADCAST_RESULTS = GAME_RESULTS;

type BroadcastResult = GameResult;

/** Who played a broadcast game and how it ended (spec decision 1). */
export interface BroadcastPairing {
  readonly white: string;
  readonly whiteFideId: FideId | null;
  readonly black: string;
  readonly blackFideId: FideId | null;
  readonly result: BroadcastResult;
}

/** A broadcast game seen from the searched player's side (R-185). */
export interface PlayerGame {
  readonly colour: Side;
  readonly opponent: {
    readonly name: string;
    readonly fideId: FideId | null;
  };
  readonly outcome: PlayerOutcome;
}

/**
 * A Lichess game link a broadcast game may carry, as a regular expression
 * source the database's check constraint shares (security M1): https, the
 * lichess.org host, and a path of letters, digits, `/`, `_` and `-` only,
 * so it is safe as a link target. It holds no quote.
 */
export const LICHESS_GAME_URL = '^https://lichess\\.org/[A-Za-z0-9/_-]+$';

/** The most characters a broadcast name, event, ECO or opening keeps. */
export const BROADCAST_TEXT_MAX = 200;

/**
 * The one message-catalogue key of a broadcast game the index refuses; it
 * is skipped and counted, never shown.
 */
export const BROADCAST_GAME_ISSUE = 'fide.gameInvalid';

const broadcastText = singleLineText(BROADCAST_TEXT_MAX, BROADCAST_GAME_ISSUE);

const broadcastDate = calendarDate(BROADCAST_GAME_ISSUE);

/**
 * A broadcast game as the index keeps it (security M3), checked again where
 * it is written whoever parsed it before: a Lichess link, FIDE IDs the
 * index keeps (isIndexableGame), a real date or none, one of the four
 * results, and short single-line texts.
 */
export const broadcastGameSchema = z
  .object({
    url: z.string().regex(new RegExp(LICHESS_GAME_URL), BROADCAST_GAME_ISSUE),
    white: broadcastText,
    whiteFideId: fideIdSchema.nullable(),
    black: broadcastText,
    blackFideId: fideIdSchema.nullable(),
    date: broadcastDate.nullable(),
    result: z.enum(BROADCAST_RESULTS, BROADCAST_GAME_ISSUE),
    eco: broadcastText.nullable(),
    opening: broadcastText.nullable(),
    event: broadcastText,
    /** The TimeControl tag as `timeControlOf` keeps it (R-313); null without one. */
    timeControl: z
      .string(BROADCAST_GAME_ISSUE)
      .regex(TIME_CONTROL, BROADCAST_GAME_ISSUE)
      .nullable(),
  })
  .refine((game) => isIndexableGame(game), BROADCAST_GAME_ISSUE);

/**
 * A broadcast game's speed (R-313) from its time control by R-312's rule
 * (`gameSpeed`). Broadcast games are played over the board, so one without
 * a usable time control is classical.
 */
export const broadcastGameSpeed = (timeControl: string | null): GameSpeed =>
  gameSpeed(timeControl, 'otb');

/** A broadcast game as a dump parser hands it over, before the check. */
export type BroadcastGameInput = z.input<typeof broadcastGameSchema>;

/** A broadcast game the index keeps. */
export type BroadcastGame = z.infer<typeof broadcastGameSchema>;

/**
 * Whether the index keeps a game (spec decision 1): it names at least one
 * FIDE ID, and not the same one on both sides, which would leave the
 * player's colour unknown.
 */
export function isIndexableGame(game: BroadcastPairing): boolean {
  if (game.whiteFideId === null) return game.blackFideId !== null;
  return game.whiteFideId !== game.blackFideId;
}

/**
 * The game from the side of the player with `id` (R-185): colour, opponent
 * and result. Throws for a game the player is not in, or is on both sides
 * of: the search only returns indexed games with the player in them.
 */
export function gameForPlayer(game: BroadcastPairing, id: FideId): PlayerGame {
  const white = game.whiteFideId === id;
  const black = game.blackFideId === id;
  if (white === black) {
    throw new RangeError(`FIDE ID ${String(id)} is not on one side only`);
  }
  return white
    ? {
        colour: 'white',
        opponent: { name: game.black, fideId: game.blackFideId },
        outcome: outcomeFor(game.result, 'white'),
      }
    : {
        colour: 'black',
        opponent: { name: game.white, fideId: game.whiteFideId },
        outcome: outcomeFor(game.result, 'black'),
      };
}

/**
 * What de-duplication reads of a found game (#349, spec decision 5): a
 * dump month's games and an official tournament's are official.
 */
export interface OfficialCopyGame extends Pick<
  PlayerGame,
  'colour' | 'opponent' | 'outcome'
> {
  readonly official: boolean;
  /** `YYYY-MM-DD`, or null when the broadcast gave no date. */
  readonly date: string | null;
}

/**
 * One search's games without the community copies of official games (spec
 * decision 5), in the order given. All are the searched player's, so a
 * community game is a copy of an official one when both have the same
 * date, colour, opponent FIDE ID and result; an undated game, or one
 * against an opponent without a FIDE ID, is never taken for a copy. Two
 * official games, or two community games, are both kept.
 *
 * This is the rule's definition. The database's search (gamesForFideId)
 * applies it in SQL before its result limit, so a search's games are
 * already without copies; a db test checks the two agree.
 */
export function preferOfficialCopies<G extends OfficialCopyGame>(
  games: readonly G[],
): G[] {
  const official = new Set(games.filter((game) => game.official).map(copyKey));
  return games.filter((game) => {
    if (game.official) return true;
    const key = copyKey(game);
    return key === null || !official.has(key);
  });
}

/**
 * How long a started FIDE ID search's progress can be followed (#316,
 * security task 4): an hour.
 */
export const FIDE_SEARCH_LIFETIME_MS = 60 * 60_000;

/** When a FIDE ID search started at `startedAt` expires, in epoch ms. */
export const fideSearchExpiresAt = (startedAt: Date): number =>
  startedAt.getTime() + FIDE_SEARCH_LIFETIME_MS;

/** Whether a search expiring at `expiresAt` (epoch ms) has expired at `now`. */
export const fideSearchExpired = (expiresAt: number, now: Date): boolean =>
  expiresAt <= now.getTime();

/** The most games one FIDE ID search gives (#316, security L1). */
export const FOUND_GAMES_LIMIT = 1000;

/** A search's games, and whether more were left out past the limit. */
interface CappedGames<G> {
  readonly games: G[];
  readonly truncated: boolean;
}

/**
 * One search's games, in the order given, cut to FOUND_GAMES_LIMIT, and
 * `truncated` when there were more. The database search asks for one game
 * past the limit, so it can tell.
 */
export function capFoundGames<G>(found: readonly G[]): CappedGames<G> {
  return {
    games: found.slice(0, FOUND_GAMES_LIMIT),
    truncated: found.length > FOUND_GAMES_LIMIT,
  };
}

/** What two copies of one game share; null when it cannot be told. */
function copyKey(game: OfficialCopyGame): string | null {
  const { date, colour, opponent, outcome } = game;
  if (date === null || opponent.fideId === null) return null;
  return [date, colour, String(opponent.fideId), outcome].join(' ');
}

/** What grouping reads of a found game (R-189, R-190, R-328). */
export interface PreparationGame {
  readonly colour: Side;
  readonly outcome: PlayerOutcome;
  /**
   * `gameFamily` of the game's ECO code and name, decided on the server:
   * its ECO fallback reads the opening table, which stays out of the browser.
   */
  readonly family: string | null;
  readonly opening: string | null;
  /** `YYYY-MM-DD`, or null when the broadcast gave no date. */
  readonly date: string | null;
}

/** How many games of a group the player won, drew, lost and left unfinished. */
type PreparationScore = Readonly<Record<PlayerOutcome, number>>;

/** The games of one variation of an opening family (R-328). */
export interface OpeningVariationGroup<G extends PreparationGame> {
  /** `openingVariationHead` of the games' names; null for none named. */
  readonly variation: string | null;
  /** Newest first, undated last. */
  readonly games: readonly G[];
  readonly score: PreparationScore;
  /** Of the family's games, from 0 to 1. */
  readonly share: number;
}

/** The games of one opening family; `family` is null for "Other" (`gameFamily`). */
export interface OpeningFamilyGroup<G extends PreparationGame> {
  readonly family: string | null;
  /** Newest first, undated last. */
  readonly games: readonly G[];
  readonly score: PreparationScore;
  /** Of the colour's games, from 0 to 1. */
  readonly share: number;
  /** Most games first, ties by name, the unnamed variation last. */
  readonly variations: readonly OpeningVariationGroup<G>[];
}

/** The groups of the games the searched player had one colour in. */
export interface ColourSection<G extends PreparationGame> {
  readonly colour: Side;
  /** Most games first, ties by family name, "Other" last. */
  readonly groups: readonly OpeningFamilyGroup<G>[];
}

const PREPARATION_SIDES: readonly Side[] = ['white', 'black'];

/**
 * A search's games for preparation (R-189, R-190, R-328): as White, then as
 * Black, a colour with no game left out; inside each, one group per opening
 * family (`gameFamily`, the rule prep matches by), the largest first, ties
 * by family name and "Other" last; inside each family, one group per
 * variation (`openingVariationHead`), ordered alike. Each group has its
 * games newest first, the player's score and its share of the level above.
 */
export function groupByColourAndFamily<G extends PreparationGame>(
  games: readonly G[],
): ColourSection<G>[] {
  return PREPARATION_SIDES.map((colour) => ({
    colour,
    groups: familyGroups(games.filter((game) => game.colour === colour)),
  })).filter((section) => section.groups.length > 0);
}

function familyGroups<G extends PreparationGame>(
  games: readonly G[],
): OpeningFamilyGroup<G>[] {
  return bucketsOf(games, (game) => game.family, otherLast).map(
    ({ key, members }) => ({
      family: key,
      games: members,
      score: scoreOf(members),
      share: members.length / games.length,
      variations: variationGroups(members),
    }),
  );
}

function variationGroups<G extends PreparationGame>(
  games: readonly G[],
): OpeningVariationGroup<G>[] {
  return bucketsOf(
    games,
    (game) => openingVariationHead(game.opening),
    unnamedLastOnTie,
  ).map(({ key, members }) => ({
    variation: key,
    games: members,
    score: scoreOf(members),
    share: members.length / games.length,
  }));
}

interface Bucket<G> {
  readonly key: string | null;
  readonly members: G[];
}

type BucketOrder = <G>(a: Bucket<G>, b: Bucket<G>) => number;

/** `games` newest first, bucketed by `keyOf`, in `order`. */
function bucketsOf<G extends PreparationGame>(
  games: readonly G[],
  keyOf: (game: G) => string | null,
  order: BucketOrder,
): Bucket<G>[] {
  const byKey = new Map<string | null, G[]>();
  for (const game of games.toSorted(newestFirst)) {
    const key = keyOf(game);
    const members = byKey.get(key);
    if (members === undefined) byKey.set(key, [game]);
    else members.push(game);
  }
  return [...byKey].map(([key, members]) => ({ key, members })).sort(order);
}

/** Newest date first, undated last; equal dates keep the order given. */
function newestFirst(a: PreparationGame, b: PreparationGame): number {
  if (a.date === b.date) return 0;
  if (a.date === null) return 1;
  if (b.date === null) return -1;
  return b.date.localeCompare(a.date);
}

/** Families (R-189): most games first, ties by name; "Other" last, even when the largest. */
function otherLast<G>(a: Bucket<G>, b: Bucket<G>): number {
  if (a.key === null) return 1;
  if (b.key === null) return -1;
  return b.members.length - a.members.length || byName(a.key, b.key);
}

/**
 * Variations (R-328): most games first, so the most likely leads even when
 * no variation is named; ties by name, the unnamed one last.
 */
function unnamedLastOnTie<G>(a: Bucket<G>, b: Bucket<G>): number {
  const bySize = b.members.length - a.members.length;
  if (bySize !== 0 || a.key === b.key) return bySize;
  if (a.key === null) return 1;
  if (b.key === null) return -1;
  return byName(a.key, b.key);
}

const byName = (a: string, b: string): number => a.localeCompare(b, 'en');

function scoreOf(games: readonly PreparationGame[]): PreparationScore {
  const score = { win: 0, draw: 0, loss: 0, unknown: 0 };
  for (const game of games) score[game.outcome] += 1;
  return score;
}
