'use client';

import {
  variationNumbering,
  variationTree,
  type RepertoireGraph,
  type RepertoireMove,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useCallback, useState, type JSX } from 'react';
import { InlineMove } from './move-chip';
import {
  moveListLayout,
  type BadgeItem,
  type BlockItem,
  type FoldItem,
  type InlineItem,
  type MainLineItem,
  type MoreItem,
  type MoveItem,
} from './move-layout';
import type { ListContext } from './move-list-context';
import { marksFrom, type NoteKind } from './move-marks';
import { lineTokens, pathId, type Token } from './move-rows';

export interface MoveListProps {
  readonly graph: RepertoireGraph;
  readonly variationId: string | null;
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
  /** Builder mode: an empty variation asks for its first move. */
  readonly building?: boolean;
}

const NO_KEPT_NOTES: ReadonlySet<string> = new Set();

/** Sidelines indent up to three levels; deeper ones keep that indent. */
const MAX_INDENT = 3;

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
 * A folded run's "+N" badge (R-262), named "N more lines"; a click opens
 * the run. Its move writes it, so the two wrap as one.
 */
function RunBadge({
  badge,
  context,
}: {
  readonly badge: BadgeItem;
  readonly context: ListContext;
}): JSX.Element {
  const t = useTranslations('repertoires.moves');
  const count = badge.lines;
  return (
    <button
      type="button"
      aria-expanded="false"
      aria-label={t('moreLines', { count })}
      onClick={() => {
        context.onToggleOpen(badge.openKey);
      }}
      className={BADGE_CLASS}
    >
      <span className={PILL_CLASS}>{t('moreLinesBadge', { count })}</span>
    </button>
  );
}

/** A move's chip, with the badge of the folded run after it. */
function Move({
  item,
  context,
}: {
  readonly item: MoveItem;
  readonly context: ListContext;
}): JSX.Element {
  return (
    <InlineMove token={item.token} context={context}>
      {item.badge === null ? null : (
        <RunBadge badge={item.badge} context={context} />
      )}
    </InlineMove>
  );
}

/** A fold control's button: a click opens or folds what `openKey` names. */
function OpenToggle({
  openKey,
  expanded,
  label,
  context,
}: {
  readonly openKey: string;
  readonly expanded: boolean;
  readonly label: string;
  readonly context: ListContext;
}): JSX.Element {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={() => {
        context.onToggleOpen(openKey);
      }}
      className={FOLD_CLASS}
    >
      {label}
    </button>
  );
}

/** "... N more" (R-261): a click opens the rest of the sideline. */
function MoreControl({
  item,
  context,
}: {
  readonly item: MoreItem;
  readonly context: ListContext;
}): JSX.Element {
  const t = useTranslations('repertoires.moves');
  return (
    <OpenToggle
      openKey={item.openKey}
      expanded={false}
      label={t('moreMoves', { count: item.hiddenMoves })}
      context={context}
    />
  );
}

/** "Fold", before what a click opened; a click folds it again. */
function FoldControl({
  item,
  context,
}: {
  readonly item: FoldItem;
  readonly context: ListContext;
}): JSX.Element {
  const t = useTranslations('repertoires.moves');
  return (
    <OpenToggle
      openKey={item.openKey}
      expanded
      label={t('fold')}
      context={context}
    />
  );
}

/** An alternative as a full-width block with a guide line, its moves inline. */
function SidelineBlock({
  block,
  context,
}: {
  readonly block: BlockItem;
  readonly context: ListContext;
}): JSX.Element {
  return (
    <div
      data-sideline=""
      className={`flex w-full flex-wrap items-center gap-x-1 border-l-2 border-border text-sm ${block.depth < MAX_INDENT ? 'pl-3' : ''}`}
    >
      <Items
        items={block.items}
        context={{ ...context, inSidelineBlock: true }}
      />
    </div>
  );
}

/** A sideline block's items: its moves inline, wrapping, its runs nested. */
function Items({
  items,
  context,
}: {
  readonly items: readonly InlineItem[];
  readonly context: ListContext;
}): JSX.Element {
  return (
    <>
      {items.map((item) => {
        switch (item.kind) {
          case 'move':
            return (
              <Move
                key={pathId(item.token.path)}
                item={item}
                context={context}
              />
            );
          case 'block':
            return (
              <SidelineBlock key={item.key} block={item} context={context} />
            );
          case 'more':
            return (
              <MoreControl key={item.openKey} item={item} context={context} />
            );
          case 'fold':
            return (
              <FoldControl key={item.openKey} item={item} context={context} />
            );
        }
      })}
    </>
  );
}

/**
 * The main line written inline, wrapping; each run of sidelines breaks it
 * into blocks, after which it goes on in a new line (R-254).
 */
function MainLine({
  items,
  context,
}: {
  readonly items: readonly MainLineItem[];
  readonly context: ListContext;
}): JSX.Element {
  return (
    <>
      {items.map((item) =>
        item.kind === 'stretch' ? (
          <div key={item.key} className="flex flex-wrap items-center gap-x-1">
            {item.moves.map((move) => (
              <Move
                key={pathId(move.token.path)}
                item={move}
                context={context}
              />
            ))}
          </div>
        ) : (
          <div key={item.key} data-sidelines="" className="flex flex-col">
            {item.blocks.map((block) => (
              <SidelineBlock key={block.key} block={block} context={context} />
            ))}
          </div>
        ),
      )}
    </>
  );
}

/** The open keys the viewer toggled, and how a click opens or folds one. */
function useOpenKeys(): {
  readonly openKeys: ReadonlySet<string>;
  readonly onToggleOpen: (openKey: string) => void;
} {
  const [openKeys, setOpenKeys] = useState<ReadonlySet<string>>(NO_KEYS);
  const onToggleOpen = useCallback((openKey: string) => {
    setOpenKeys((keys) => {
      const next = new Set(keys);
      if (!next.delete(openKey)) next.add(openKey);
      return next;
    });
  }, []);
  return { openKeys, onToggleOpen };
}

const NO_KEYS: ReadonlySet<string> = new Set();

/** A variation's moves, its runs folded as the viewer left them. */
function VariationMoves({
  tokens,
  context,
}: {
  readonly tokens: readonly Token[];
  readonly context: Omit<ListContext, 'onToggleOpen' | 'inSidelineBlock'>;
}): JSX.Element {
  const { openKeys, onToggleOpen } = useOpenKeys();
  return (
    <MainLine
      items={moveListLayout(tokens, context.path, openKeys)}
      context={{ ...context, onToggleOpen, inSidelineBlock: false }}
    />
  );
}

/**
 * The variation's moves (docs/design/repertoire-screen.md, "The move list"):
 * the main line written inline, each run of sidelines an indented block
 * written inline, after which the main line goes on in a new line; a run
 * nested inside a sideline is folded. Every move is a button in reading
 * order; the current one is marked and kept in view.
 */
export function MoveList(props: MoveListProps): JSX.Element {
  const t = useTranslations('repertoires');
  const { graph, variationId, path, notedMoves, onGoto } = props;
  const tree = variationId === null ? [] : variationTree(graph, variationId);
  return (
    <section aria-label={t('moves.title')} className="flex flex-col">
      {variationId === null || tree.length === 0 ? (
        <p className="text-fg-muted">
          {props.building === true
            ? t('builder.playFirst')
            : t('panel.noMoves')}
        </p>
      ) : (
        // A new variation starts with its runs folded.
        <VariationMoves
          key={variationId}
          tokens={lineTokens(tree, 0, [])}
          context={{
            graph,
            numbering: variationNumbering(graph, variationId),
            path,
            marksOf: marksFrom({
              notedMoves,
              noteKind: props.noteKind ?? 'personal',
              keptNoteMoves: props.keptNoteMoves ?? NO_KEPT_NOTES,
            }),
            onGoto,
          }}
        />
      )}
    </section>
  );
}
