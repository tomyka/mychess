'use client';

import {
  isPlayerMove,
  lines,
  moveKey,
  type RepertoireGraph,
  type RepertoireMove,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type RefObject,
} from 'react';
import { SECONDARY_BUTTON } from '../buttons';
import { CHEVRON_DOWN_ICON, Icon } from '../line-icon';
import { currentLineIndex } from './current-line';
import { KnowChoice, type KnowFields } from './know-choice';
import { moveLabel } from './move-label';
import type { TrainNow } from '../../server/training';

/** Where the view stands: the chapter, the moves to the current one, its line. */
export interface Standpoint {
  readonly graph: RepertoireGraph;
  readonly chapterId: string;
  /** The moves from the chapter root to the current one. */
  readonly path: readonly RepertoireMove[];
  /** `currentLineIndex` of the path: null at the chapter root. */
  readonly line: number | null;
}

/** One of "I know this"'s choices, before it is put in words. */
export type KnowChoiceSpec =
  | {
      /** Its scope: a choice keyed by it counts afresh for another scope. */
      readonly key: string;
      readonly fields: Extract<KnowFields, { kind: 'move' }>;
      /** The move as the move list writes it ("5... Qc7"). */
      readonly label: string;
    }
  | {
      readonly key: string;
      readonly fields: Exclude<KnowFields, { kind: 'move' }>;
      /** The player moves the line or chapter covers. */
      readonly moves: number;
    };

/** The player moves among `moves`, by key, each once. */
const ownKeys = (
  graph: RepertoireGraph,
  moves: readonly RepertoireMove[],
): string[] =>
  moves
    .filter((m) => isPlayerMove(graph, m))
    .map((m) => moveKey(m.from, m.san));

/** The current move's choice, when it is the player's own. */
function moveChoices(at: Standpoint, repertoireId: string): KnowChoiceSpec[] {
  const move = at.path.at(-1);
  if (move === undefined || !isPlayerMove(at.graph, move)) return [];
  const key = moveKey(move.from, move.san);
  return [
    {
      key: `move:${key}`,
      fields: { kind: 'move', repertoireId, moveKey: key },
      label: moveLabel(at.graph, at.chapterId, at.path, move),
    },
  ];
}

/**
 * What "I know this" offers at `at` (R-227): the current move when it is
 * the player's own, the line it is on when there is one (none at the
 * chapter root), and the chapter always, each line and chapter with the
 * player moves it covers.
 */
export function knowChoices(
  at: Standpoint,
  repertoireId: string,
): KnowChoiceSpec[] {
  const { graph, chapterId, line } = at;
  const chapterLines = lines(graph, chapterId);
  const lineMoves = line === null ? undefined : chapterLines[line];
  return [
    ...moveChoices(at, repertoireId),
    ...(line === null || lineMoves === undefined
      ? []
      : [
          {
            key: `line:${chapterId}:${String(line)}`,
            fields: {
              kind: 'line' as const,
              repertoireId,
              chapterId,
              lineIndex: String(line),
            },
            moves: new Set(ownKeys(graph, lineMoves)).size,
          },
        ]),
    {
      key: `chapter:${chapterId}`,
      fields: { kind: 'chapter', repertoireId, chapterId },
      moves: new Set(chapterLines.flatMap((l) => ownKeys(graph, l))).size,
    },
  ];
}

/** Where "I know this" is about: the view's place in a repertoire the player trains. */
export interface KnowThisProps {
  readonly training: TrainNow;
  readonly graph: RepertoireGraph;
  readonly chapterId: string;
  /** The moves from the chapter root to the current one. */
  readonly path: readonly RepertoireMove[];
}

/** The current line (null at the chapter root) and the choices offered there. */
export function useKnowChoices({
  training,
  graph,
  chapterId,
  path,
}: KnowThisProps): {
  readonly line: number | null;
  readonly choices: readonly KnowChoiceSpec[];
} {
  const { repertoireId } = training;
  const line = useMemo(
    () => currentLineIndex(graph, chapterId, path),
    [graph, chapterId, path],
  );
  const choices = useMemo(
    () => knowChoices({ graph, chapterId, path, line }, repertoireId),
    [graph, chapterId, path, line, repertoireId],
  );
  return { line, choices };
}

/** A choice's subject in words: "This move, 5... Qc7", "This line, 7 moves". */
function useSubject(): (choice: KnowChoiceSpec) => string {
  const t = useTranslations('training.know');
  return (choice) =>
    'label' in choice
      ? t('move', { move: choice.label })
      : t(choice.fields.kind, { count: choice.moves });
}

/**
 * The open "I know this": its choices, each counted again after any
 * action; with `focusFirst`, the first choice's first button takes focus
 * once counted.
 */
function KnowChoices({
  id,
  choices,
  className = '',
  focusFirst = false,
}: {
  readonly id: string;
  readonly choices: readonly KnowChoiceSpec[];
  readonly className?: string;
  readonly focusFirst?: boolean;
}): JSX.Element {
  const subject = useSubject();
  const [version, setVersion] = useState(0);
  const acted = (): void => {
    setVersion((v) => v + 1);
  };
  return (
    <div id={id} className={`flex flex-col gap-2 ${className}`}>
      {choices.map((choice, index) => (
        <KnowChoice
          key={choice.key}
          fields={choice.fields}
          subject={subject(choice)}
          moves={'moves' in choice ? choice.moves : null}
          version={version}
          onActed={acted}
          autoFocus={focusFirst && index === 0}
        />
      ))}
    </div>
  );
}

/** "I know this" with its chevron: pointing `up` where its choices open upward. */
function KnowButton({
  open,
  controls,
  up = false,
  className = '',
  onClick,
  ref,
}: {
  readonly open: boolean;
  readonly controls: string;
  readonly up?: boolean;
  readonly className?: string;
  readonly onClick: () => void;
  readonly ref?: RefObject<HTMLButtonElement | null>;
}): JSX.Element {
  const t = useTranslations('training.know');
  // Closed, the chevron points where the choices open; open, it turns back.
  const flipped = open !== up;
  return (
    <button
      ref={ref}
      type="button"
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      onClick={onClick}
      className={`${SECONDARY_BUTTON} gap-1 ${className}`}
    >
      {t('iKnowThis')}
      <Icon
        path={CHEVRON_DOWN_ICON}
        className={`size-4 ${flipped ? 'rotate-180' : ''}`}
      />
    </button>
  );
}

/**
 * "I know this" under the move list (R-227), below `lg` only: its choices
 * open inline under the row it ends, on a line of their own. Placed in a
 * wrapping row (Train here's).
 */
export function KnowThisInline({
  choices,
}: {
  readonly choices: readonly KnowChoiceSpec[];
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  return (
    <>
      <KnowButton
        open={open}
        controls={bodyId}
        className="lg:hidden"
        onClick={() => {
          setOpen(!open);
        }}
      />
      {open ? (
        <KnowChoices
          id={bodyId}
          choices={choices}
          className="basis-full border-l border-border pl-3 lg:hidden"
        />
      ) : null}
    </>
  );
}

/**
 * While `open`, Escape anywhere calls `onEscape`, and a pointer pressed
 * outside `box` calls `onOutside`.
 */
function useDismiss(
  open: boolean,
  box: RefObject<HTMLElement | null>,
  onEscape: () => void,
  onOutside: () => void,
): void {
  // The latest handlers, so the listeners need not be added again for them.
  const escaped = useEffectEvent(onEscape);
  const outside = useEffectEvent(onOutside);
  useEffect(() => {
    if (!open) return undefined;
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') escaped();
    };
    const pointer = (event: PointerEvent): void => {
      const target = event.target;
      if (target instanceof Node && box.current?.contains(target) !== true)
        outside();
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', pointer);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', pointer);
    };
  }, [open, box]);
}

/**
 * "I know this" at the end of the desktop board bar (R-253), while a
 * player who trains the repertoire browses it: its choices (R-227, R-147
 * unchanged) open in a popover upward from the button, anchored right,
 * over the board. Focus goes to the first choice's first button once it
 * is counted (it stays on the button if that choice has none); Escape closes it with
 * focus back on the button, as does the button; a click outside closes it.
 */
export function KnowThisInBar(props: KnowThisProps): JSX.Element {
  const { choices } = useKnowChoices(props);
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Focus goes back once the popover is gone: focusing at once could lose
  // the race with the first choice's own focus, still pending, whose
  // element the close then removes, leaving focus on the page.
  const refocus = useRef(false);
  useLayoutEffect(() => {
    if (open || !refocus.current) return;
    refocus.current = false;
    button.current?.focus();
  }, [open]);
  const closeToButton = (): void => {
    refocus.current = true;
    setOpen(false);
  };
  useDismiss(open, box, closeToButton, () => {
    setOpen(false);
  });
  return (
    <div ref={box} className="relative">
      <KnowButton
        ref={button}
        open={open}
        controls={bodyId}
        up
        onClick={() => {
          if (open) closeToButton();
          else setOpen(true);
        }}
      />
      {open ? (
        <div className="absolute right-0 bottom-full z-20 mb-2 w-96 max-w-[calc(100vw-2rem)] rounded-card border border-border bg-surface p-3 shadow-popover">
          <KnowChoices id={bodyId} choices={choices} focusFirst />
        </div>
      ) : null}
    </div>
  );
}
