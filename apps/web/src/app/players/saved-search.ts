// The search a prep check started from (R-326): kept in this tab's
// sessionStorage, on the device only and gone when the tab closes, so
// Done on the check's end screen brings the Player back to it. Nothing is
// stored on the server, and the FIDE ID never goes into an address. A
// blocked or full storage only loses the restore; a copy that does not
// parse (an older build's, or one changed by hand) is none.
import { GAME_SPEEDS, SIDES, type Side } from '@mychess/chess';
import {
  broadcastMonthSchema,
  broadcastTourIdSchema,
  fideIdSchema,
  LICHESS_GAME_URL,
} from '@mychess/domain';
import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { neverChanges, noSnapshot } from '../../lib/external-store';
import type { StartedSearch } from '../../server/fide-search';

/** Where the copy lives in sessionStorage. */
const KEY = 'mychess.players.prep';

/** The Prepare panel's choices: the side, and the families ticked or unticked by hand. */
export interface PrepChoice {
  readonly side: Side;
  /** By `tickKey`: only the families whose box the Player changed. */
  readonly ticks: Readonly<Record<string, boolean>>;
}

/** What a prep check keeps of the search it started from. */
export interface SavedSearch {
  readonly search: StartedSearch;
  readonly prep: PrepChoice;
}

const foundGameSchema = z.object({
  // A link target: only a Lichess game link, as the index stores them.
  url: z.string().regex(new RegExp(LICHESS_GAME_URL)),
  source: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('month'), month: broadcastMonthSchema }),
    z.object({ kind: z.literal('tour'), tourId: broadcastTourIdSchema }),
  ]),
  official: z.boolean(),
  date: z.string().nullable(),
  event: z.string(),
  eco: z.string().nullable(),
  opening: z.string().nullable(),
  family: z.string().nullable(),
  speed: z.enum(GAME_SPEEDS),
  colour: z.enum(SIDES),
  opponent: z.object({ name: z.string(), fideId: fideIdSchema.nullable() }),
  outcome: z.enum(['win', 'draw', 'loss', 'unknown']),
});

const count = z.number().int().min(0);

const savedSearchSchema = z.object({
  search: z.object({
    token: z.string(),
    fideId: fideIdSchema,
    player: z
      .object({
        name: z.string(),
        federation: z.string(),
        title: z.string().nullable(),
        standardRating: z.number().nullable(),
      })
      .nullable(),
    snapshot: z.object({
      progress: z.object({
        total: count,
        ready: count,
        waiting: count,
        unavailable: count,
      }),
      games: z.array(foundGameSchema),
      truncated: z.boolean(),
    }),
  }),
  prep: z.object({
    side: z.enum(SIDES),
    ticks: z.record(z.string(), z.boolean()),
  }),
}) satisfies z.ZodType<SavedSearch>;

/** The copy `raw` holds, or null for none or one that does not parse. */
export function parseSavedSearch(raw: string | null): SavedSearch | null {
  if (raw === null) return null;
  try {
    const parsed = savedSearchSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null; // not JSON
  }
}

/** Keeps `saved` in this tab; a blocked or full storage keeps nothing. */
export function saveSearch(saved: SavedSearch): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // The check still runs; Done then opens Players with no search.
  }
}

function readRaw(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null; // storage blocked
  }
}

/** The last copy read, so the store hands React the same object for the same text. */
let last: { readonly raw: string | null; readonly saved: SavedSearch | null } =
  { raw: null, saved: null };

function readSaved(): SavedSearch | null {
  const raw = readRaw();
  if (raw !== last.raw) last = { raw, saved: parseSavedSearch(raw) };
  return last.saved;
}

/**
 * The search this tab kept for `restore` (Players opened from a prep
 * check's Done); null otherwise, on the server and while hydrating, so the
 * first render matches the server's.
 */
export function useSavedSearch(restore: boolean): SavedSearch | null {
  const saved = useSyncExternalStore(neverChanges, readSaved, noSnapshot);
  return restore ? saved : null;
}
