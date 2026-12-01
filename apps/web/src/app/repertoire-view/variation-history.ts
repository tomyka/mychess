'use client';

// The browser's Back and Forward on the repertoire page (R-277): every open
// variation sits on a history entry of its own (`?variation=`) over a list
// entry, so Back returns to the list as "All variations" does and Forward
// reopens the variation; a variation the page opens on by a link gets the same
// pair. The native history API, which Next's App Router follows without
// asking the server again, so the screen's client state (the builder's
// too) stays.
import { variationOf } from '@mychess/chess';
import { useEffect, useEffectEvent, useRef } from 'react';
import { z } from 'zod';
import { variationInUrl, variationUrl } from '../../lib/routes';
import type { ScreenState } from './screen-state';
import type { RepertoireView } from './view';

/**
 * What marks a history entry a variation's opening added: a fresh object on
 * every write, as Next's patched pushState writes its own state onto the
 * object it is given.
 */
const opened = (): { variationOpened: true } => ({ variationOpened: true });

const openedSchema = z.object({ variationOpened: z.literal(true) });

/**
 * The URL this document last pushed a variation's entry for. Next's refresh
 * rewrites that entry with its own state only, and the repertoire page,
 * keyed by version, then mounts afresh on it: the URL tells it is the
 * variation's own entry, over the list's. What remains: a link back to that
 * same variation URL later in the document is taken for it too, and gets no
 * list entry of its own.
 */
let pushedUrl: string | null = null;

/** Whether the current history entry is one a variation's opening added. */
const openedHere = (): boolean =>
  openedSchema.safeParse(window.history.state).success;

const urlVariation = (): string | null =>
  variationInUrl(window.location.search);

/** The variation the screen shows, as its URL names it: none on the list. */
const shownVariation = (state: ScreenState): string | null =>
  state.view === 'variation' ? state.variationId : null;

/**
 * Brings the URL to `variationId`: a new entry when a variation opens (`push`),
 * else the current one rewritten, keeping its mark.
 */
function writeUrl(variationId: string | null, push: boolean): void {
  const url = variationUrl(window.location.href, variationId);
  if (push) {
    pushedUrl = url;
    window.history.pushState(opened(), '', url);
  } else
    window.history.replaceState(
      variationId !== null && openedHere() ? opened() : {},
      '',
      url,
    );
}

/** Whether the current entry is the shown variation's own, over the list's. */
const ownEntry = (variationId: string): boolean =>
  urlVariation() === variationId &&
  (openedHere() ||
    variationUrl(window.location.href, variationId) === pushedUrl);

/**
 * The URL as the page mounts: a variation it opens on gets a list entry under
 * its own unless it is on its own entry already (a reload, or a remount
 * after Next's refresh); on the list a `?variation=` the view does not open
 * goes.
 */
function landed(variationId: string | null): void {
  if (variationId === null) {
    if (urlVariation() !== null) writeUrl(null, false);
    return;
  }
  if (ownEntry(variationId)) {
    remark(variationId);
    return;
  }
  writeUrl(null, false);
  writeUrl(variationId, true);
}

/** The URL once the variation shown went from `before` to `variationId`. */
function moved(before: string | null, variationId: string | null): void {
  if (urlVariation() === variationId) return;
  writeUrl(variationId, before === null && variationId !== null);
}

/** Marks the shown variation's entry again once something rewrote it without. */
function remark(variationId: string | null): void {
  if (variationId === null || urlVariation() !== variationId || openedHere())
    return;
  window.history.replaceState(
    opened(),
    '',
    variationUrl(window.location.href, variationId),
  );
}

/** The variation the URL names, if the repertoire has it. */
function variationNamed(state: ScreenState): string | null {
  const variationId = urlVariation();
  return variationId !== null &&
    variationOf(state.graph, variationId) !== undefined
    ? variationId
    : null;
}

/**
 * Keeps the URL on the variation shown and follows Back and Forward; returns
 * what "All variations" does: back in history over its variation's entry, the
 * list showing at once. The entry's mark only tells a reload of a
 * variation's entry from a link to it (`landed`).
 */
export function useVariationHistory({
  state,
  dispatch,
}: Pick<RepertoireView, 'state' | 'dispatch'>): () => void {
  /** The variation shown at the last effect; undefined before the first. */
  const shown = useRef<string | null | undefined>(undefined);
  /**
   * "All variations" went back and the browser is not there yet: the URL
   * waits, so a variation opened meanwhile is pushed over the list entry.
   */
  const leaving = useRef(false);
  const variationId = shownVariation(state);

  useEffect(() => {
    const before = shown.current;
    shown.current = variationId;
    if (leaving.current) return;
    if (before === undefined) landed(variationId);
    else moved(before, variationId);
  }, [variationId]);

  // Next's refresh (a server action's, router.refresh) rewrites the entry
  // with its own state only: the variation's entry gets its mark back, so a
  // reload of it adds no list entry. A refresh that does not render this
  // panel leaves the mark off; a reload then adds one extra list entry.
  useEffect(() => {
    if (shown.current !== undefined && !leaving.current) remark(variationId);
  });

  const followed = useEffectEvent(() => {
    const now = shownVariation(state);
    if (leaving.current) {
      // Back from "All variations" is on the list's entry: write what shows.
      leaving.current = false;
      moved(null, now);
      return;
    }
    const named = variationNamed(state);
    if (named === now) return;
    dispatch(
      named === null
        ? { type: 'variations' }
        : { type: 'variation', variationId: named },
    );
  });

  useEffect(() => {
    const path = window.location.pathname;
    const onPop = (): void => {
      if (window.location.pathname === path) followed();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
    };
  }, []);

  return () => {
    // Every open variation sits on its own entry over the list's, mark or
    // not; one Back at a time.
    if (!leaving.current && urlVariation() !== null) {
      leaving.current = true;
      window.history.back();
    }
    dispatch({ type: 'variations' });
  };
}
