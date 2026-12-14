/**
 * A cover's fingerprint (#499): a short text that changes when the moves a
 * cover holds change, whatever order they were added in. A player's games
 * traced against one cover need checking again only when the fingerprint
 * of their cover changes.
 */
import type { Cover } from './game-trace';

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

/** FNV-1a, 64 bits, over the UTF-16 code units of `text`, as 16 hex digits. */
function fnv1a64(text: string): string {
  let hash = FNV_OFFSET;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return hash.toString(16).padStart(16, '0');
}

const byCodeUnit = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;

/** The cover as one text, positions and moves sorted; empty for the empty cover. */
function canonical(cover: Cover): string {
  if (cover.size === 0) return '';
  const entries = [...cover.keys()]
    .sort(byCodeUnit)
    .map((key) => [key, [...(cover.get(key) ?? [])].sort(byCodeUnit)]);
  return JSON.stringify(entries);
}

/**
 * The fingerprint of `cover`: the same for covers holding the same moves at
 * the same positions, in any insertion order, and different (but for a hash
 * collision) when a move is added, removed or held at another position.
 */
export function coverFingerprint(cover: Cover): string {
  return fnv1a64(canonical(cover));
}
