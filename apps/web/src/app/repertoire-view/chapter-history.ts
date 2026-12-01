'use client';

// The browser's Back and Forward on the repertoire page (R-277): every open
// chapter sits on a history entry of its own (`?chapter=`) over a list
// entry, so Back returns to the list as "All chapters" does and Forward
// reopens the chapter; a chapter the page opens on by a link gets the same
// pair. The native history API, which Next's App Router follows without
// asking the server again, so the screen's client state (the builder's
// too) stays.
import { chapterOf } from '@mychess/chess';
import { useEffect, useEffectEvent, useRef } from 'react';
import { z } from 'zod';
import { chapterInUrl, chapterUrl } from '../../lib/routes';
import type { ScreenState } from './screen-state';
import type { RepertoireView } from './view';

/**
 * What marks a history entry a chapter's opening added: a fresh object on
 * every write, as Next's patched pushState writes its own state onto the
 * object it is given.
 */
const opened = (): { chapterOpened: true } => ({ chapterOpened: true });

const openedSchema = z.object({ chapterOpened: z.literal(true) });

/**
 * The URL this document last pushed a chapter's entry for. Next's refresh
 * rewrites that entry with its own state only, and the repertoire page,
 * keyed by version, then mounts afresh on it: the URL tells it is the
 * chapter's own entry, over the list's. What remains: a link back to that
 * same chapter URL later in the document is taken for it too, and gets no
 * list entry of its own.
 */
let pushedUrl: string | null = null;

/** Whether the current history entry is one a chapter's opening added. */
const openedHere = (): boolean =>
  openedSchema.safeParse(window.history.state).success;

const urlChapter = (): string | null => chapterInUrl(window.location.search);

/** The chapter the screen shows, as its URL names it: none on the list. */
const shownChapter = (state: ScreenState): string | null =>
  state.view === 'chapter' ? state.chapterId : null;

/**
 * Brings the URL to `chapterId`: a new entry when a chapter opens (`push`),
 * else the current one rewritten, keeping its mark.
 */
function writeUrl(chapterId: string | null, push: boolean): void {
  const url = chapterUrl(window.location.href, chapterId);
  if (push) {
    pushedUrl = url;
    window.history.pushState(opened(), '', url);
  } else
    window.history.replaceState(
      chapterId !== null && openedHere() ? opened() : {},
      '',
      url,
    );
}

/** Whether the current entry is the shown chapter's own, over the list's. */
const ownEntry = (chapterId: string): boolean =>
  urlChapter() === chapterId &&
  (openedHere() || chapterUrl(window.location.href, chapterId) === pushedUrl);

/**
 * The URL as the page mounts: a chapter it opens on gets a list entry under
 * its own unless it is on its own entry already (a reload, or a remount
 * after Next's refresh); on the list a `?chapter=` the view does not open
 * goes.
 */
function landed(chapterId: string | null): void {
  if (chapterId === null) {
    if (urlChapter() !== null) writeUrl(null, false);
    return;
  }
  if (ownEntry(chapterId)) {
    remark(chapterId);
    return;
  }
  writeUrl(null, false);
  writeUrl(chapterId, true);
}

/** The URL once the chapter shown went from `before` to `chapterId`. */
function moved(before: string | null, chapterId: string | null): void {
  if (urlChapter() === chapterId) return;
  writeUrl(chapterId, before === null && chapterId !== null);
}

/** Marks the shown chapter's entry again once something rewrote it without. */
function remark(chapterId: string | null): void {
  if (chapterId === null || urlChapter() !== chapterId || openedHere()) return;
  window.history.replaceState(
    opened(),
    '',
    chapterUrl(window.location.href, chapterId),
  );
}

/** The chapter the URL names, if the repertoire has it. */
function chapterNamed(state: ScreenState): string | null {
  const chapterId = urlChapter();
  return chapterId !== null && chapterOf(state.graph, chapterId) !== undefined
    ? chapterId
    : null;
}

/**
 * Keeps the URL on the chapter shown and follows Back and Forward; returns
 * what "All chapters" does: back in history over its chapter's entry, the
 * list showing at once. The entry's mark only tells a reload of a
 * chapter's entry from a link to it (`landed`).
 */
export function useChapterHistory({
  state,
  dispatch,
}: Pick<RepertoireView, 'state' | 'dispatch'>): () => void {
  /** The chapter shown at the last effect; undefined before the first. */
  const shown = useRef<string | null | undefined>(undefined);
  /**
   * "All chapters" went back and the browser is not there yet: the URL
   * waits, so a chapter opened meanwhile is pushed over the list entry.
   */
  const leaving = useRef(false);
  const chapterId = shownChapter(state);

  useEffect(() => {
    const before = shown.current;
    shown.current = chapterId;
    if (leaving.current) return;
    if (before === undefined) landed(chapterId);
    else moved(before, chapterId);
  }, [chapterId]);

  // Next's refresh (a server action's, router.refresh) rewrites the entry
  // with its own state only: the chapter's entry gets its mark back, so a
  // reload of it adds no list entry. A refresh that does not render this
  // panel leaves the mark off; a reload then adds one extra list entry.
  useEffect(() => {
    if (shown.current !== undefined && !leaving.current) remark(chapterId);
  });

  const followed = useEffectEvent(() => {
    const now = shownChapter(state);
    if (leaving.current) {
      // Back from "All chapters" is on the list's entry: write what shows.
      leaving.current = false;
      moved(null, now);
      return;
    }
    const named = chapterNamed(state);
    if (named === now) return;
    dispatch(
      named === null
        ? { type: 'chapters' }
        : { type: 'chapter', chapterId: named },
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
    // Every open chapter sits on its own entry over the list's, mark or
    // not; one Back at a time.
    if (!leaving.current && urlChapter() !== null) {
      leaving.current = true;
      window.history.back();
    }
    dispatch({ type: 'chapters' });
  };
}
