/**
 * The opening of a found game (R-326): found games carry no moves, only the
 * ECO code and the Lichess opening name, and the opening taxonomy (R-216) is
 * the same Lichess table, so a game's name gives a taxonomy entry with its
 * moves and final position.
 */
import { ECO, ECO_FAMILIES, type EcoEntry } from '../openings/data/eco';

const FAMILY_BY_CODE: ReadonlyMap<string, EcoEntry> = new Map(
  ECO_FAMILIES.map((entry) => [entry.code, entry] as const),
);

/** Each code and name to its first entry in table order (the shortest line). */
const BY_CODE_AND_NAME: ReadonlyMap<string, EcoEntry> = new Map(
  ECO.toReversed().map((entry) => [`${entry.code} ${entry.name}`, entry]),
);

/** Each name to its first entry in table order (the shortest line). */
const BY_NAME: ReadonlyMap<string, EcoEntry> = new Map(
  ECO.toReversed().map((entry) => [entry.name, entry]),
);

/**
 * The taxonomy entry of a game: the one with its exact name and code (the
 * first in table order when several share both), else its ECO code's family
 * entry. A game with no code is matched by its exact name alone (#529).
 * Null when none is found.
 */
export function openingOfGame(
  eco: string | null,
  name: string | null,
): EcoEntry | null {
  if (name === null)
    return eco === null ? null : (FAMILY_BY_CODE.get(eco) ?? null);
  if (eco === null) return BY_NAME.get(name) ?? null;
  return (
    BY_CODE_AND_NAME.get(`${eco} ${name}`) ?? FAMILY_BY_CODE.get(eco) ?? null
  );
}

const ID_OF: ReadonlyMap<EcoEntry, number> = new Map(
  ECO.map((entry, id) => [entry, id] as const),
);

/**
 * The id of a taxonomy entry for an address: its index in the bundled table.
 * An id is valid within one build only: regenerating the table may move it.
 * An entry not taken from the table is a programmer error and throws.
 */
export function ecoEntryId(entry: EcoEntry): number {
  const id = ID_OF.get(entry);
  if (id === undefined) throw new Error(`not a taxonomy entry: ${entry.name}`);
  return id;
}

/** The taxonomy entry with id `id` (see `ecoEntryId`), or null out of range. */
export function ecoEntryById(id: number): EcoEntry | null {
  return Number.isInteger(id) ? (ECO[id] ?? null) : null;
}

/** How many entries the bundled table has: ids run from 0 below it. */
export const ECO_ENTRY_COUNT = ECO.length;
