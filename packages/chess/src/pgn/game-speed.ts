/**
 * A game's speed (R-312, #495), read from its PGN TimeControl tag by
 * Lichess's rule whatever the game's source: the estimated time is the base
 * seconds plus 40 times the increment seconds; under 180 s bullet (Lichess's
 * UltraBullet counts as bullet), under 480 blitz, under 1500 rapid, otherwise
 * classical. A correspondence control (`-`, or days per move `1/n`) is
 * correspondence. A multi-period control (`40/7200:1800`) is read by its first
 * period. A game with no usable tag is classical when played over the board
 * and unknown when played online.
 */
import type { PgnHeaders } from './split-games';

export const GAME_SPEEDS = [
  'bullet',
  'blitz',
  'rapid',
  'classical',
  'correspondence',
  'unknown',
] as const;

export type GameSpeed = (typeof GAME_SPEEDS)[number];

/** Where a game was played: online or over the board. */
type Played = 'online' | 'otb';

/** The upper bounds, in estimated seconds, of the clocked speeds, fastest first. */
const UNDER: readonly (readonly [number, GameSpeed])[] = [
  [180, 'bullet'],
  [480, 'blitz'],
  [1500, 'rapid'],
];

/** A period: optional moves (`40/`), base seconds and an optional increment. */
const PERIOD = /^(?:\d+\/)?(\d+)(?:\+(\d+))?$/;

const CORRESPONDENCE = /^(?:-|1\/\d+)$/;

/** Moves Lichess counts the increment for. */
const ESTIMATED_MOVES = 40;

/** The estimated seconds of a clocked control, or null when it is not one. */
function estimatedSeconds(tag: string): number | null {
  const [first = ''] = tag.split(':');
  const match = PERIOD.exec(first);
  if (match === null) return null;
  const base = Number(match[1]);
  const increment = Number(match[2] ?? '0');
  return base + ESTIMATED_MOVES * increment;
}

/** The speed of a clocked game that takes `seconds`. */
const clockedSpeed = (seconds: number): GameSpeed =>
  UNDER.find(([under]) => seconds < under)?.[1] ?? 'classical';

/** The speed of a game with TimeControl `timeControl` (null: no tag), played `played`. */
export function gameSpeed(
  timeControl: string | null,
  played: Played,
): GameSpeed {
  const tag = timeControl?.trim() ?? '';
  if (CORRESPONDENCE.test(tag)) return 'correspondence';
  const seconds = estimatedSeconds(tag);
  if (seconds !== null) return clockedSpeed(seconds);
  return played === 'otb' ? 'classical' : 'unknown';
}

/**
 * The speeds among `speeds`, each once, in GAME_SPEEDS order (fastest
 * first, unknown last): the choices of a speed filter (R-313).
 */
export function speedsAmong(speeds: Iterable<GameSpeed>): GameSpeed[] {
  const present = new Set(speeds);
  return GAME_SPEEDS.filter((speed) => present.has(speed));
}

/** The characters a PGN TimeControl is written with, at most 64 of them. */
export const TIME_CONTROL = /^[0-9+/:*?-]{1,64}$/;

/**
 * A game's TimeControl tag, trimmed; null when it has none, or a value no
 * time control is written as (blank, a space or a letter in it, over 64
 * characters). Kept as the game's `time_control` and read by `gameSpeed`.
 */
export function timeControlOf(headers: PgnHeaders): string | null {
  const tag = headers['TimeControl']?.trim() ?? '';
  return TIME_CONTROL.test(tag) ? tag : null;
}
