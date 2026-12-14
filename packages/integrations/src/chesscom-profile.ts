/**
 * A Chess.com player's public profile (#436), from
 * `GET https://api.chess.com/pub/player/{username}`: the username as
 * Chess.com writes it, the Location the player set (the link's proof,
 * R-314) and the player's id. Parsed with zod; a profile of another shape
 * is `chesscom.unavailable`.
 */
import { ok, refuse, type Result } from '@mychess/chess';
import { z } from 'zod';
import {
  chesscomJson,
  playerBase,
  type ChesscomRefusal,
  type ChesscomRequest,
} from './chesscom-api';

export interface ChesscomProfile {
  /** The username as Chess.com writes it, for showing. */
  readonly username: string;
  /** The profile's Location field; null when the player set none. */
  readonly location: string | null;
  readonly playerId: number;
}

/** The most bytes of a profile read. */
const PROFILE_MAX_BYTES = 64 * 1024;

const profileSchema = z.object({
  username: z.string().min(1),
  location: z.string().optional(),
  player_id: z.number().int(),
});

/**
 * The public profile of `username`, or a refusal (`chesscom.userNotFound`
 * for a 404, `chesscom.unavailable` otherwise). Throws for a username the
 * path may not carry or an invalid base URL (chesscom-api.ts).
 */
export async function chesscomProfile(
  request: ChesscomRequest,
): Promise<Result<ChesscomProfile, ChesscomRefusal>> {
  const answer = await chesscomJson(
    request,
    playerBase(request),
    PROFILE_MAX_BYTES,
  );
  if (!answer.ok) return answer;
  const parsed = profileSchema.safeParse(answer.value);
  if (!parsed.success) return refuse('chesscom.unavailable');
  const { username, location, player_id: playerId } = parsed.data;
  return ok({ username, location: location ?? null, playerId });
}
