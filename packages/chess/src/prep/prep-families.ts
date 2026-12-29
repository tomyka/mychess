/**
 * Pre-game prep's families (R-326, R-327): what an opponent plays against
 * the Player's side, from their found games, grouped by opening family
 * (R-189), each with the Player's lines that meet it and a flag where the
 * Player has no line; or, with no games found, the families the Player's
 * own repertoires of that side cover.
 */
import { classifyKeys } from '../openings/classify';
import type { EcoEntry } from '../openings/data/eco';
import { openingFamily } from '../openings/family';
import type { Side } from '../repertoire/graph';
import { variationWalks } from '../repertoire/walk';
import type { TrainingRepertoire } from '../training/scope';
import {
  meetingPoint,
  sideLines,
  variationsReaching,
  type Meeting,
  type PrepMove,
  type SideLines,
  type VariationRef,
} from './meeting';
import { ecoEntryById, ecoEntryId, openingOfGame } from './opening-of';

/** What prep reads of a found game of the opponent, with the other colour. */
export interface PrepGame {
  readonly eco: string | null;
  readonly opening: string | null;
}

/** A family's check scope: what the address carries and the server recomputes. */
export interface FamilyScope {
  /** The opening family; null for "Other", the games with neither a name nor an entry. */
  readonly family: string | null;
  /**
   * The ids (`ecoEntryId`) of the family's prepared entries, one per
   * meeting point (the first met there): `prepMeetings` over them gives
   * `meetings` again.
   */
  readonly entries: readonly number[];
  /** Their meeting points, each once. */
  readonly meetings: readonly string[];
  /** The Player's variations that reach a meeting point, in their order. */
  readonly lines: readonly VariationRef[];
  /** Whether the family can be checked: it has a meeting point. */
  readonly checkable: boolean;
  /** Whether it starts ticked. */
  readonly ticked: boolean;
}

/** Where the Player has no line in a family: the first game that has none. */
export interface NoLine {
  readonly key: string;
  readonly move: PrepMove;
}

/** One family of the opponent's games (R-326). */
export interface PrepFamily extends FamilyScope {
  readonly games: number;
  /** Of all the games given, from 0 to 1. */
  readonly share: number;
  /** Null when no game of the family is flagged. */
  readonly noLine: NoLine | null;
  /**
   * True when the Player's own first move avoids every game of the family
   * (`Meeting` 'notMet'): nothing to check and nothing flagged.
   */
  readonly notMet: boolean;
  /**
   * True when the Player has no repertoire of the side with a move
   * (`Meeting` 'noRepertoire'): flagged, nothing to check.
   */
  readonly noRepertoire: boolean;
  /**
   * True for a named family none of whose games the opening table matches
   * (#529): counted, nothing to check and nothing flagged. "Other" is
   * never unmatched: it is the games with neither a name nor an entry.
   */
  readonly unmatched: boolean;
}

/** One family the Player's repertoires cover (R-327). */
export interface CoveredFamily extends FamilyScope {
  readonly family: string;
  /** How many of the Player's variations are named in it. */
  readonly variations: number;
}

/** A family's matched entries, as they are gathered. */
interface Gathered {
  readonly family: string | null;
  count: number;
  /** Games with a taxonomy entry, met at some meeting point. */
  matched: number;
  readonly entries: Set<number>;
  readonly meetings: Set<string>;
  noLine: NoLine | null;
  /** Games whose opening the Player's own first move avoids. */
  notMet: number;
  /** Whether a game met no repertoire of the side at all. */
  noRepertoire: boolean;
}

/** An entry's opening family (R-189): its name before the first `:`. */
const familyOf = (entry: EcoEntry): string =>
  openingFamily(entry.name) ?? entry.name;

/** The family row of `family` in `groups`, made empty on first use. */
function groupOf<F extends string | null>(
  groups: Map<F, Gathered>,
  family: F,
): Gathered {
  const found = groups.get(family);
  if (found !== undefined) return found;
  const made = {
    family,
    count: 0,
    matched: 0,
    entries: new Set<number>(),
    meetings: new Set<string>(),
    noLine: null,
    notMet: 0,
    noRepertoire: false,
  };
  groups.set(family, made);
  return made;
}

/** Adds `entry`, met at `meeting`, to `group`. */
function gather(group: Gathered, entry: EcoEntry, meeting: Meeting): void {
  group.matched += 1;
  switch (meeting.kind) {
    case 'prepared':
      // One entry per meeting point is enough for the server to find it
      // again, and keeps the check's address short (at most 50 ids).
      if (group.meetings.has(meeting.key)) return;
      group.entries.add(ecoEntryId(entry));
      group.meetings.add(meeting.key);
      return;
    case 'notMet':
      group.notMet += 1;
      return;
    case 'noRepertoire':
      group.noRepertoire = true;
      return;
    case 'noLine':
      group.noLine ??= { key: meeting.key, move: meeting.move };
  }
}

/** Whether every matched game of `group` is one the Player's lines never meet. */
const onlyNotMet = (group: Gathered): boolean =>
  group.notMet > 0 && group.entries.size === 0 && group.noLine === null;

/** Most first, ties by family name; "Other" last (R-189). */
function largestFirst(
  a: { readonly family: string | null; readonly size: number },
  b: { readonly family: string | null; readonly size: number },
): number {
  if (a.family === null) return 1;
  if (b.family === null) return -1;
  return b.size - a.size || a.family.localeCompare(b.family, 'en');
}

/** A gathered family's scope; "Other" is never checkable. */
function scopeOf(group: Gathered, lines: SideLines, ticked: boolean) {
  const checkable = group.family !== null && group.entries.size > 0;
  return {
    family: group.family,
    entries: [...group.entries],
    meetings: [...group.meetings],
    lines: variationsReaching(lines, group.meetings),
    checkable,
    ticked: ticked && checkable,
  };
}

/** Each entry's meeting point with `lines`, worked out once per entry. */
function meetingsWith(lines: SideLines): (entry: EcoEntry) => Meeting {
  const known = new Map<EcoEntry, Meeting>();
  return (entry) => {
    const meeting = known.get(entry) ?? meetingPoint(entry, lines);
    known.set(entry, meeting);
    return meeting;
  };
}

/** A game's family from its name and its taxonomy entry, as `gameFamily`. */
const familyFrom = (opening: string | null, entry: EcoEntry | null) =>
  openingFamily(opening) ?? (entry && familyOf(entry));

/**
 * A found game's opening family, the one rule the Players page groups by
 * and prep matches by (R-189, #529, R-328): its Lichess name's family; its
 * taxonomy entry's (`openingOfGame`) only when the name gives none; null
 * ("Other") with neither.
 */
export const gameFamily = (
  eco: string | null,
  opening: string | null,
): string | null => familyFrom(opening, openingOfGame(eco, opening));

/**
 * The opponent's `games` against the Player of `side` by opening family
 * (R-326), named by `gameFamily`,
 * largest first and "Other" last: each with its share, its meeting points
 * with the Player's repertoires of `side` (own and assigned, not paused)
 * and the variations that hold them, and its first "no line". The taxonomy
 * entry (`openingOfGame`) gives only the meeting point. A family is
 * checkable, and ticked, when one of its games is prepared; a game with no
 * entry, and one the Player's own first move avoids, counts in the share
 * only.
 */
export function prepFamilies(
  games: readonly PrepGame[],
  repertoires: readonly TrainingRepertoire[],
  side: Side,
): PrepFamily[] {
  const lines = sideLines(repertoires, side);
  const meetingOf = meetingsWith(lines);
  const groups = new Map<string | null, Gathered>();
  for (const { eco, opening } of games) {
    const entry = openingOfGame(eco, opening);
    const group = groupOf(groups, familyFrom(opening, entry));
    group.count += 1;
    if (entry !== null) gather(group, entry, meetingOf(entry));
  }
  return [...groups.values()]
    .map((group) => ({
      ...scopeOf(group, lines, true),
      games: group.count,
      share: group.count / games.length,
      noLine: group.noLine,
      notMet: onlyNotMet(group),
      noRepertoire: group.noRepertoire,
      unmatched: group.family !== null && group.matched === 0,
    }))
    .sort((a, b) =>
      largestFirst({ ...a, size: a.games }, { ...b, size: b.games }),
    );
}

/** The named line a variation's main line reaches from its root (R-258); none when it is empty. */
function variationEntry(
  walks: ReturnType<typeof variationWalks>,
  variation: { readonly id: string; readonly rootKey: string },
): EcoEntry | null {
  const mainLine = walks(variation.id).mainLine();
  if (mainLine.length === 0) return null;
  return classifyKeys([variation.rootKey, ...mainLine.map((m) => m.to)]);
}

/**
 * The named lines of every variation of `lines`, unnamed ones and empty
 * ones (which cover nothing, #527) left out.
 */
function namedEntries(lines: SideLines): EcoEntry[] {
  return lines.repertoires.flatMap((repertoire) => {
    const walks = variationWalks(repertoire.graph);
    return repertoire.graph.variations.flatMap((variation) => {
      const entry = variationEntry(walks, variation);
      return entry === null ? [] : [entry];
    });
  });
}

/**
 * The opening families the Player's repertoires of `side` cover (R-327),
 * for a search that found no games: each variation named by `classifyKeys`
 * over its main line (R-258), grouped by family, most variations first.
 * None is ticked; a variation no named line reaches is left out.
 */
export function coveredFamilies(
  repertoires: readonly TrainingRepertoire[],
  side: Side,
): CoveredFamily[] {
  const lines = sideLines(repertoires, side);
  const meetingOf = meetingsWith(lines);
  const groups = new Map<string, Gathered>();
  for (const entry of namedEntries(lines)) {
    const group = groupOf(groups, familyOf(entry));
    group.count += 1;
    gather(group, entry, meetingOf(entry));
  }
  return [...groups]
    .map(([family, group]) => ({
      ...scopeOf(group, lines, false),
      family,
      variations: group.count,
    }))
    .sort((a, b) =>
      largestFirst({ ...a, size: a.variations }, { ...b, size: b.variations }),
    );
}

/**
 * The meeting points of the entries `ids` with the Player's repertoires of
 * `side`, as they are now: what a prep check asks through. An id out of
 * range and an entry the Player has no line for give none.
 */
export function prepMeetings(
  ids: readonly number[],
  repertoires: readonly TrainingRepertoire[],
  side: Side,
): ReadonlySet<string> {
  const lines = sideLines(repertoires, side);
  const keys = ids.flatMap((id) => {
    const entry = ecoEntryById(id);
    if (entry === null) return [];
    const meeting = meetingPoint(entry, lines);
    return meeting.kind === 'prepared' ? [meeting.key] : [];
  });
  return new Set(keys);
}
