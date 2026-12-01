'use client';

import {
  chapterOf,
  type Chapter,
  type ChapterLearnState,
  type Standing,
} from '@mychess/chess';
import {
  useEffect,
  useRef,
  useState,
  type JSX,
  type ReactNode,
  type Ref,
} from 'react';
import type { ChapterNames } from '../../lib/chapter-label';
import { ChapterHeading } from './chapter-heading';
import { useChapterHistory } from './chapter-history';
import { ChapterList, type ChapterBuilder } from './chapter-list';
import type { CommentEditor } from './comment';
import { MoveList, type MoveListProps } from './move-list';
import type { RepertoireTraining } from '../../lib/repertoire-training';
import { PositionBody, PositionEdit } from './position-body';
import type { ScreenView } from './screen-state';
import { learnTarget, OpenChapterLearn } from './learn-chapter-button';
import type { RepertoireView } from './view';

/**
 * First in the panel's scroller at every width (sign-off), out of the top
 * bar so the phone keeps one row above the board.
 */
interface PanelSummary {
  /**
   * The summary line (SummaryLine) with Review, Learn and an assignment's
   * status strip, or the coach's line with the player's name.
   */
  readonly line?: ReactNode;
  /** Under it, over the chapters: an assignment's changes since the last visit. */
  readonly changes?: ReactNode;
}

/**
 * The notes on the moves as the viewer has them: which moves the move list
 * marks and what shows under a move.
 */
interface PanelNotes {
  /** The viewer's own notes by move key; the move list marks their moves. */
  readonly byMove: Readonly<Record<string, string>>;
  /** Whose they are, and so their mark: Personal notes unless a coach's. */
  readonly kind?: MoveListProps['noteKind'];
  /** The moves carrying a coach note kept by a fork (R-47), marked too. */
  readonly kept?: MoveListProps['keptNoteMoves'];
  /**
   * What shows under the move list for the current move, given its key;
   * nothing when absent (the coach's note sits under the comment strip).
   */
  readonly render?: (moveKey: string) => ReactNode;
}

/** The move's Comment (R-102): what it is called, and in builder mode its field. */
interface PanelComment {
  /** What the comment strip is called, if not "Comment" (an assignment's: Coach note). */
  readonly label?: string | undefined;
  /** Builder mode: the comment is a field (R-102, R-105). */
  readonly editor?: CommentEditor | undefined;
}

/**
 * What a view puts in the panel; the panel places it and derives the rest
 * from the view.
 */
export interface PanelContent {
  /** None where the top bar says it all (the coach's shared view). */
  readonly summary?: PanelSummary;
  readonly notes: PanelNotes;
  readonly comment?: PanelComment | undefined;
  /** Builder mode: add, rename and delete chapters. */
  readonly chapterBuilder?: ChapterBuilder | undefined;
  /** What shows in place of the position in a repertoire without chapters. */
  readonly empty: ReactNode;
  /**
   * The player's training of it, as its loader gave it: while browsing,
   * each chapter's standing (R-225, kept while paused, R-228) and, when
   * they may train it now, each chapter's Learn chapter (R-272, R-275):
   * the list's chapter in progress and refused rows, and the open
   * chapter's button. Absent or null
   * where the viewer does not train it.
   */
  readonly training?: RepertoireTraining | null | undefined;
}

interface RepertoirePanelProps {
  readonly view: RepertoireView;
  /** What titles the chapters (decision 17, R-158). */
  readonly names: ChapterNames;
  readonly content: PanelContent;
}

/**
 * Under the move list: below `lg` the open chapter's Learn chapter while a
 * player who may train it browses (R-275; on a desktop it ends the bar),
 * then the move's notes.
 */
function UnderMoves({
  state,
  names,
  content,
}: {
  readonly state: RepertoireView['state'];
  readonly names: ChapterNames;
  readonly content: PanelContent;
}): JSX.Element {
  const move = state.path.at(-1);
  const target = learnTarget(state, content.training);
  return (
    <>
      {target === null ? null : (
        <div className="lg:hidden">
          <OpenChapterLearn
            target={target}
            chapters={state.graph.chapters}
            names={names}
          />
        </div>
      )}
      {/* No box at the root, where there are no notes: it would add a gap. */}
      {move === undefined ? null : (
        <PositionBody move={move} renderNotes={content.notes.render} />
      )}
    </>
  );
}

/**
 * The move list's box: on a desktop it takes the room the panel leaves (at
 * least 10rem) and scrolls on its own, so selecting a move scrolls only
 * this box and the page never scrolls (Task 18); on a phone the whole
 * panel scrolls. Its scrollbar is thin, its thumb the border colour (R-267).
 */
const MOVES_BOX =
  'lg:min-h-40 lg:flex-1 lg:overflow-y-auto [scrollbar-width:thin] [scrollbar-color:var(--color-border)_transparent]';

/**
 * Where focus goes when the panel changes view (WCAG 2.4.3): opening a
 * chapter lands on its heading, or on the empty state once the last
 * chapter went (R-111); "All chapters" on the row of the chapter just
 * left. Not on the page's first render, which keeps focus where the
 * browser put it.
 */
function useViewFocus(view: ScreenView) {
  const heading = useRef<HTMLHeadingElement>(null);
  const empty = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    if (view === 'chapter') (heading.current ?? empty.current)?.focus();
    else
      list.current
        ?.querySelector<HTMLElement>('button[aria-current="true"]')
        ?.focus();
  }, [view]);
  return { heading, empty, list };
}

/**
 * Whether a chapter has been open on this page: until then the list marks
 * no row current (the first load names none), after it the chapter left.
 */
function useChapterOpened(view: ScreenView): boolean {
  const [opened, setOpened] = useState(view === 'chapter');
  // Set while rendering, so the list's first render after a chapter has it.
  if (view === 'chapter' && !opened) setOpened(true);
  return opened;
}

/** Each chapter's standing while a player who trains it browses (R-225). */
const standingsOf = (
  state: RepertoireView['state'],
  content: PanelContent,
): Readonly<Record<string, Standing>> | undefined =>
  state.mode === 'browse' ? content.training?.chapters : undefined;

/**
 * Each chapter's Learn chapter state while a player who may train it now
 * browses (R-270, R-275), for the list's chapter in progress and the
 * chapter to finish first on a refused row.
 */
const learnStatesOf = (
  state: RepertoireView['state'],
  content: PanelContent,
): Readonly<Record<string, ChapterLearnState>> | undefined =>
  state.mode === 'browse'
    ? content.training?.trainable?.learnStates
    : undefined;

/**
 * What scrolls in the panel (the frame's scroller): the view's summary
 * line and any changes since the last visit, then the chapter list
 * (R-275), or the open chapter: "All chapters", its title and progress, in
 * builder mode the intro or the comment field, the moves, then below `lg`
 * Learn chapter and the move's notes. While browsing a chapter the comment strip
 * shows the intro and the comment just above this scroller, at every
 * width. The DOM order is the visual order, so Tab follows what the eye
 * sees (WCAG 2.4.3).
 */
export function RepertoirePanel({
  view,
  names,
  content,
}: RepertoirePanelProps): JSX.Element {
  const { state, dispatch } = view;
  const focus = useViewFocus(state.view);
  const opened = useChapterOpened(state.view);
  const allChapters = useChapterHistory(view);
  return (
    <>
      {content.summary?.line}
      {content.summary?.changes}
      {state.view === 'list' ? (
        <ChapterList
          chapters={state.graph.chapters}
          chapterId={opened ? state.chapterId : null}
          names={names}
          onSelect={(chapterId) => {
            dispatch({ type: 'chapter', chapterId });
          }}
          builder={content.chapterBuilder}
          standings={standingsOf(state, content)}
          learnStates={learnStatesOf(state, content)}
          listRef={focus.list}
        />
      ) : (
        <OpenChapter
          view={view}
          names={names}
          content={content}
          onAll={allChapters}
          headingRef={focus.heading}
          emptyRef={focus.empty}
        />
      )}
    </>
  );
}

/**
 * The chapter view: its heading over its body, or the view's empty state
 * in a repertoire without chapters (R-111).
 */
function OpenChapter({
  view,
  names,
  content,
  onAll,
  headingRef,
  emptyRef,
}: {
  readonly view: RepertoireView;
  readonly names: ChapterNames;
  readonly content: PanelContent;
  /** "All chapters": back to the list (R-275, R-277). */
  readonly onAll: () => void;
  readonly headingRef: Ref<HTMLHeadingElement>;
  /** Where focus lands once the last chapter went. */
  readonly emptyRef: Ref<HTMLDivElement>;
}): ReactNode {
  const { state } = view;
  const chapter =
    state.chapterId === null
      ? undefined
      : chapterOf(state.graph, state.chapterId);
  if (chapter === undefined)
    return (
      <div ref={emptyRef} tabIndex={-1} className="focus:outline-none">
        {content.empty}
      </div>
    );
  return (
    <>
      <ChapterHeading
        chapters={state.graph.chapters}
        chapter={chapter}
        names={names}
        standing={standingsOf(state, content)?.[chapter.id]}
        onAll={onAll}
        headingRef={headingRef}
      />
      <ChapterBody
        chapter={chapter}
        view={view}
        names={names}
        content={content}
      />
    </>
  );
}

/**
 * The current chapter's part of the scroller: in builder mode the intro or
 * the comment field, the moves, then what goes under them.
 */
function ChapterBody({
  chapter,
  view,
  names,
  content,
}: {
  readonly chapter: Chapter;
  readonly view: RepertoireView;
  readonly names: ChapterNames;
  readonly content: PanelContent;
}): JSX.Element {
  const { state, dispatch } = view;
  return (
    <>
      <PositionEdit
        intro={chapter.intro}
        move={state.path.at(-1) ?? null}
        mode={state.mode}
        commentEditor={content.comment?.editor}
      />
      <div data-moves="" className={MOVES_BOX}>
        <MoveList
          graph={state.graph}
          chapterId={state.chapterId}
          path={state.path}
          notedMoves={content.notes.byMove}
          noteKind={content.notes.kind}
          keptNoteMoves={content.notes.kept}
          building={state.mode === 'build'}
          onGoto={(path) => {
            dispatch({ type: 'goto', path });
          }}
        />
      </div>
      <UnderMoves state={state} names={names} content={content} />
    </>
  );
}
