'use client';

import {
  chapterNumbering,
  chapterPlies,
  moveNags,
  splitMoveKey,
  START_NUMBERING,
  type Chapter,
  type MoveChanges,
  type MoveLink,
  type RepertoireGraph,
} from '@mychess/chess';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, type JSX } from 'react';
import { chapterLabel, type ChapterNames } from '../../../../lib/chapter-label';

/** The moves one chapter gained and lost; `chapter` undefined: deleted since. */
interface ChapterChanges {
  readonly chapter: Chapter | undefined;
  /** Its place in the repertoire, from 1, as the chapter list counts. */
  readonly number: number;
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

/** Where a move the chapter does not have sorts: after every move it has. */
const UNKNOWN_PLY = Number.MAX_SAFE_INTEGER;

/**
 * One chapter's changed moves in the order they are played (by ply), those
 * it does not have (a removed move) last in the order they came; each as
 * the move list writes it with its signs, `2. Bf4!` or `1... c5` (R-268),
 * or just its SAN when the chapter does not have it.
 */
function chapterMoves(
  graph: RepertoireGraph,
  chapter: Chapter | undefined,
): (links: readonly MoveLink[]) => string[] {
  const plies: ReadonlyMap<string, number> =
    chapter === undefined ? new Map() : chapterPlies(graph, chapter.id);
  const numbering =
    chapter === undefined
      ? START_NUMBERING
      : chapterNumbering(graph, chapter.id);
  const nagsOf = moveNags(graph);
  const plyOf = (link: MoveLink): number =>
    plies.get(link.moveKey) ?? UNKNOWN_PLY;
  const label = ({ moveKey }: MoveLink): string => {
    const { san } = splitMoveKey(moveKey);
    const ply = plies.get(moveKey);
    return ply === undefined
      ? san
      : numbering.text(ply, { san, nags: nagsOf(moveKey) });
  };
  return (links) => links.toSorted((a, b) => plyOf(a) - plyOf(b)).map(label);
}

/** The changes by chapter, in the repertoire's order; deleted chapters last. */
function byChapter(
  graph: RepertoireGraph,
  changes: MoveChanges,
): ChapterChanges[] {
  const known = new Set(graph.chapters.map((chapter) => chapter.id));
  const groups: (Chapter | undefined)[] = [...graph.chapters, undefined];
  return groups.flatMap((chapter, index) => {
    const inGroup = (link: MoveLink): boolean =>
      chapter === undefined
        ? !known.has(link.chapterId)
        : link.chapterId === chapter.id;
    const moves = chapterMoves(graph, chapter);
    const added = moves(changes.added.filter(inGroup));
    const removed = moves(changes.removed.filter(inGroup));
    return added.length + removed.length === 0
      ? []
      : [{ chapter, number: index + 1, added, removed }];
  });
}

/**
 * A chapter's heading: "Chapter N — its title", the title told apart from
 * another chapter's of the same name (R-158); just "Chapter N" when that is
 * its name. Deleted chapters share one heading.
 */
function useHeading(
  names: ChapterNames,
  chapters: readonly Chapter[],
): (changes: ChapterChanges) => string {
  const t = useTranslations();
  const title = chapterLabel(t, names, chapters);
  return ({ chapter, number }) => {
    if (chapter === undefined) return t('assignment.changes.deletedChapters');
    const name = title(chapter);
    return chapter.nameSource.kind === 'index'
      ? name
      : t('assignment.changes.chapter', { number, name });
  };
}

/** One chapter's heading and its added and removed moves. */
function ChapterLines({
  changes,
  heading,
}: {
  readonly changes: ChapterChanges;
  readonly heading: string;
}): JSX.Element {
  const t = useTranslations();
  const format = useFormatter();
  const list = (moves: readonly string[]): string =>
    format.list(moves, { type: 'conjunction' });
  const { added, removed } = changes;
  return (
    <li className="flex flex-col gap-1">
      <h3 className="font-semibold break-words">{heading}</h3>
      {added.length === 0 ? null : (
        <p>{t('assignment.changes.added', { moves: list(added) })}</p>
      )}
      {removed.length === 0 ? null : (
        <p>{t('assignment.changes.removed', { moves: list(removed) })}</p>
      )}
    </li>
  );
}

export interface ChangesSummaryProps {
  /** The repertoire as the page shows it: the chapters the changes name. */
  readonly graph: RepertoireGraph;
  /** What changed since the player last opened it (changesSince). */
  readonly changes: MoveChanges;
  /** What titles the chapters (decision 17, R-158). */
  readonly names: ChapterNames;
}

/**
 * What the coach changed since the player last opened the repertoire
 * (R-133): the moves added and removed by chapter, and how many comments
 * changed. Nothing when nothing did.
 */
export function ChangesSummary({
  graph,
  changes,
  names,
}: ChangesSummaryProps): JSX.Element | null {
  const t = useTranslations('assignment.changes');
  const titleId = useId();
  const heading = useHeading(names, graph.chapters);
  const chapters = byChapter(graph, changes);
  if (chapters.length === 0 && changes.commentsChanged === 0) return null;
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2 rounded-card border border-accent p-3"
    >
      <h2 id={titleId} className="font-bold">
        {t('title')}
      </h2>
      {chapters.length === 0 ? null : (
        <ul className="flex flex-col gap-2">
          {chapters.map((group) => (
            <ChapterLines
              key={group.chapter?.id ?? ''}
              changes={group}
              heading={heading(group)}
            />
          ))}
        </ul>
      )}
      {changes.commentsChanged === 0 ? null : (
        <p>{t('commentsChanged', { count: changes.commentsChanged })}</p>
      )}
    </section>
  );
}
