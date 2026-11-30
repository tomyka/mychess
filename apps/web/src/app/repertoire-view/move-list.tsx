'use client';

import {
  chapterTree,
  sideToMove,
  type RepertoireGraph,
  type RepertoireMove,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useCallback, useState, type JSX } from 'react';
import { InlineMove } from './move-chip';
import type { NoteKind } from './move-glyphs';
import { pathId, type ListContext } from './move-list-context';
import {
  lineCount,
  lineTokens,
  runHolds,
  shortened,
  stretchesOf,
  tokensHold,
  type Token,
} from './move-rows';

export interface MoveListProps {
  readonly graph: RepertoireGraph;
  readonly chapterId: string | null;
  /** The moves to the shown position; its last one is the current move. */
  readonly path: readonly RepertoireMove[];
  /** The viewer's own notes by move key: Personal notes, or a coach's own. */
  readonly notedMoves: Readonly<Record<string, string>>;
  /**
   * Whose notes `notedMoves` are, and so their mark: the owner's private
   * Personal notes (a lock, the default) or the viewing coach's own notes
   * on a shared repertoire (a pen; docs/design/coach-shared-repertoire.md).
   */
  readonly noteKind?: NoteKind | undefined;
  /**
   * The moves carrying a coach note the repertoire kept as a fork (R-47):
   * a pen, next to the viewer's own mark.
   */
  readonly keptNoteMoves?: ReadonlySet<string> | undefined;
  readonly onGoto: (path: readonly RepertoireMove[]) => void;
  /** Builder mode: an empty chapter asks for its first move. */
  readonly building?: boolean;
}

const NO_KEPT_NOTES: ReadonlySet<string> = new Set();

/** Variations indent up to three levels; deeper ones keep that indent. */
const MAX_INDENT = 3;

/** A block's key: the moves to its first move. */
const blockKey = (block: readonly Token[]): string =>
  pathId(block[0]?.kind === 'move' ? block[0].path : []);

/** A run's key, its first block's. */
const runKey = (blocks: readonly (readonly Token[])[]): string =>
  blockKey(blocks[0] ?? []);

/**
 * The keys open state is kept under, one prefix per kind, so a shortened
 * first-level block and a nested run never share one.
 */
const runOpenKey = (blocks: readonly (readonly Token[])[]): string =>
  `run:${runKey(blocks)}`;
const blockOpenKey = (block: readonly Token[]): string =>
  `block:${blockKey(block)}`;

/** Each alternative as a full-width block with a guide line, its moves inline. */
function VariationBlocks({
  blocks,
  depth,
  context,
}: {
  readonly blocks: readonly (readonly Token[])[];
  readonly depth: number;
  readonly context: ListContext;
}): JSX.Element {
  const inner = { ...context, inVariationBlock: true };
  return (
    <>
      {blocks.map((block) => (
        <div
          key={blockKey(block)}
          data-variation=""
          className={`flex w-full flex-wrap items-center gap-x-1 border-l-2 border-border text-sm ${depth < MAX_INDENT ? 'pl-3' : ''}`}
        >
          {depth === 0 ? (
            <ShortenedTokens block={block} context={inner} />
          ) : (
            <Tokens tokens={block} depth={depth + 1} context={inner} />
          )}
        </div>
      ))}
    </>
  );
}

/**
 * The fold controls ("... N more", and "Fold" once open): muted text in a
 * hairline outline, so it reads as a control and not a move; a touch
 * target on a phone, a 28px pill on a desktop.
 */
const FOLD_CLASS =
  'inline-flex min-h-touch items-center rounded-control border border-border px-3 text-sm text-fg-muted hover:border-border-strong hover:text-fg lg:min-h-7 lg:rounded-pill lg:px-2';

/**
 * A folded run's "+N" badge (R-262): right after its move, the row's gap
 * taken back; a 44px target on a phone around a small sunken pill at its
 * start, so the pill stays beside its move (ux sign-off, #419).
 */
const BADGE_CLASS =
  '-ml-1 inline-flex min-h-touch min-w-touch items-center text-fg-muted hover:text-fg lg:-ml-0.5 lg:min-h-7 lg:min-w-0';
const PILL_CLASS = 'rounded-pill bg-sunken px-1.5 text-xs';

/**
 * A first-level variation block (R-261): its first half-moves, then the
 * rest behind "... N more" until opened, with a fold control before it.
 * It opens by itself while the current move is in the rest.
 */
function ShortenedTokens({
  block,
  context,
}: {
  readonly block: readonly Token[];
  readonly context: ListContext;
}): JSX.Element {
  const t = useTranslations('repertoires.moves');
  const { shown, hidden, hiddenMoves } = shortened(block);
  // With nothing hidden, or the current move in the rest, no break: the
  // block reads on as one line.
  if (hiddenMoves === 0 || tokensHold(hidden, context.path))
    return <Tokens tokens={block} depth={1} context={context} />;
  const head = <Tokens tokens={shown} depth={1} context={context} />;
  const rest = <Tokens tokens={hidden} depth={1} context={context} />;
  const key = blockOpenKey(block);
  const open = context.openRuns.has(key);
  return (
    <>
      {head}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          context.onToggleRun(key);
        }}
        className={FOLD_CLASS}
      >
        {open ? t('fold') : t('moreMoves', { count: hiddenMoves })}
      </button>
      {open ? rest : null}
    </>
  );
}

/**
 * Is a run nested inside a variation (R-255) folded: not opened, and not
 * holding the current move, which it would then hide?
 */
const isFolded = (
  blocks: readonly (readonly Token[])[],
  context: ListContext,
): boolean =>
  !runHolds(blocks, context.path) && !context.openRuns.has(runOpenKey(blocks));

/** The folded run right after the token at `index`, if one is: its blocks. */
function foldedAfter(
  tokens: readonly Token[],
  index: number,
  context: ListContext,
): readonly (readonly Token[])[] | null {
  const next = tokens[index + 1];
  return next?.kind === 'variations' && isFolded(next.blocks, context)
    ? next.blocks
    : null;
}

/**
 * A folded run's "+N" badge (R-262), named "N more lines"; a click opens
 * the run. Its move writes it, so the two wrap as one.
 */
function RunBadge({
  blocks,
  context,
}: {
  readonly blocks: readonly (readonly Token[])[];
  readonly context: ListContext;
}): JSX.Element {
  const t = useTranslations('repertoires.moves');
  const count = lineCount(blocks);
  return (
    <button
      type="button"
      aria-expanded="false"
      aria-label={t('moreLines', { count })}
      onClick={() => {
        context.onToggleRun(runOpenKey(blocks));
      }}
      className={BADGE_CLASS}
    >
      <span className={PILL_CLASS}>{t('moreLinesBadge', { count })}</span>
    </button>
  );
}

/**
 * A run nested inside a variation that shows (R-255): opened, its blocks
 * after a fold control; holding the current move, its blocks alone, as
 * folding would hide that move. Folded, its move writes its badge instead.
 */
function NestedRun({
  blocks,
  depth,
  context,
}: {
  readonly blocks: readonly (readonly Token[])[];
  readonly depth: number;
  readonly context: ListContext;
}): JSX.Element {
  const t = useTranslations('repertoires.moves');
  const shown = (
    <VariationBlocks blocks={blocks} depth={depth} context={context} />
  );
  if (runHolds(blocks, context.path)) return shown;
  return (
    <>
      <button
        type="button"
        aria-expanded="true"
        onClick={() => {
          context.onToggleRun(runOpenKey(blocks));
        }}
        className={FOLD_CLASS}
      >
        {t('fold')}
      </button>
      {shown}
    </>
  );
}

/**
 * A variation's moves inline, wrapping, with its own variations nested; a
 * folded run's badge goes with the move before it.
 */
function Tokens({
  tokens,
  depth,
  context,
}: {
  readonly tokens: readonly Token[];
  readonly depth: number;
  readonly context: ListContext;
}): JSX.Element {
  return (
    <>
      {tokens.map((token, index) => {
        if (token.kind === 'move') {
          const folded = foldedAfter(tokens, index, context);
          return (
            <InlineMove
              key={pathId(token.path)}
              token={token}
              context={context}
            >
              {folded === null ? null : (
                <RunBadge blocks={folded} context={context} />
              )}
            </InlineMove>
          );
        }
        return isFolded(token.blocks, context) ? null : (
          <NestedRun
            key={runKey(token.blocks)}
            blocks={token.blocks}
            depth={depth}
            context={context}
          />
        );
      })}
    </>
  );
}

/**
 * The main line written inline, wrapping; each run of variations breaks it
 * into blocks, after which it goes on in a new line (R-254).
 */
function MainLine({
  tokens,
  context,
}: {
  readonly tokens: readonly Token[];
  readonly context: ListContext;
}): JSX.Element {
  return (
    <>
      {stretchesOf(tokens).map((stretch) =>
        stretch.kind === 'line' ? (
          <div
            key={pathId(stretch.moves[0]?.path ?? [])}
            className="flex flex-wrap items-center gap-x-1"
          >
            {stretch.moves.map((token) => (
              <InlineMove
                key={pathId(token.path)}
                token={token}
                context={context}
              />
            ))}
          </div>
        ) : (
          <div
            key={runKey(stretch.blocks)}
            data-variations=""
            className="flex flex-col"
          >
            <VariationBlocks
              blocks={stretch.blocks}
              depth={0}
              context={context}
            />
          </div>
        ),
      )}
    </>
  );
}

/** The runs the viewer opened, by key, and how a click opens or folds one. */
function useOpenRuns(): {
  readonly openRuns: ReadonlySet<string>;
  readonly onToggleRun: (key: string) => void;
} {
  const [openRuns, setOpenRuns] = useState<ReadonlySet<string>>(NO_RUNS);
  const onToggleRun = useCallback((key: string) => {
    setOpenRuns((runs) => {
      const next = new Set(runs);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }, []);
  return { openRuns, onToggleRun };
}

const NO_RUNS: ReadonlySet<string> = new Set();

/** A chapter's moves, its runs folded as the viewer left them. */
function ChapterMoves({
  tokens,
  context,
}: {
  readonly tokens: readonly Token[];
  readonly context: Omit<
    ListContext,
    'openRuns' | 'onToggleRun' | 'inVariationBlock'
  >;
}): JSX.Element {
  const runs = useOpenRuns();
  return (
    <MainLine
      tokens={tokens}
      context={{ ...context, ...runs, inVariationBlock: false }}
    />
  );
}

/**
 * The chapter's moves (docs/design/repertoire-screen.md, "The move list"):
 * the main line written inline, each run of variations an indented block
 * written inline, after which the main line goes on in a new line; a run
 * nested inside a variation is folded. Every move is a button in reading
 * order; the current one is marked and kept in view.
 */
export function MoveList(props: MoveListProps): JSX.Element {
  const t = useTranslations('repertoires');
  const { graph, chapterId, path, notedMoves, onGoto } = props;
  const tree = chapterId === null ? [] : chapterTree(graph, chapterId);
  const root = tree[0]?.move.from;
  return (
    <section aria-label={t('moves.title')} className="flex flex-col">
      {tree.length === 0 ? (
        <p className="text-fg-muted">
          {props.building === true
            ? t('builder.playFirst')
            : t('panel.noMoves')}
        </p>
      ) : (
        // A new chapter starts with its runs folded.
        <ChapterMoves
          key={chapterId}
          tokens={lineTokens(tree, 0, [])}
          context={{
            graph,
            whiteFirst: root === undefined || sideToMove(root) === 'w',
            path,
            notedMoves,
            noteKind: props.noteKind ?? 'personal',
            keptNoteMoves: props.keptNoteMoves ?? NO_KEPT_NOTES,
            onGoto,
          }}
        />
      )}
    </section>
  );
}
