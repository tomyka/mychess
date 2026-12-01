'use client';

import {
  variationNumbering,
  variationPlies,
  moveNags,
  splitMoveKey,
  START_NUMBERING,
  type Variation,
  type MoveChanges,
  type MoveLink,
  type RepertoireGraph,
} from '@mychess/chess';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, type JSX } from 'react';
import {
  variationLabel,
  type VariationNames,
} from '../../../../lib/variation-label';

/** The moves one variation gained and lost; `variation` undefined: deleted since. */
interface VariationChanges {
  readonly variation: Variation | undefined;
  /** Its place in the repertoire, from 1, as the variation list counts. */
  readonly number: number;
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

/** Where a move the variation does not have sorts: after every move it has. */
const UNKNOWN_PLY = Number.MAX_SAFE_INTEGER;

/**
 * One variation's changed moves in the order they are played (by ply), those
 * it does not have (a removed move) last in the order they came; each as
 * the move list writes it with its signs, `2. Bf4!` or `1... c5` (R-268),
 * or just its SAN when the variation does not have it.
 */
function variationMoves(
  graph: RepertoireGraph,
  variation: Variation | undefined,
): (links: readonly MoveLink[]) => string[] {
  const plies: ReadonlyMap<string, number> =
    variation === undefined ? new Map() : variationPlies(graph, variation.id);
  const numbering =
    variation === undefined
      ? START_NUMBERING
      : variationNumbering(graph, variation.id);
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

/** The changes by variation, in the repertoire's order; deleted variations last. */
function byVariation(
  graph: RepertoireGraph,
  changes: MoveChanges,
): VariationChanges[] {
  const known = new Set(graph.variations.map((variation) => variation.id));
  const groups: (Variation | undefined)[] = [...graph.variations, undefined];
  return groups.flatMap((variation, index) => {
    const inGroup = (link: MoveLink): boolean =>
      variation === undefined
        ? !known.has(link.variationId)
        : link.variationId === variation.id;
    const moves = variationMoves(graph, variation);
    const added = moves(changes.added.filter(inGroup));
    const removed = moves(changes.removed.filter(inGroup));
    return added.length + removed.length === 0
      ? []
      : [{ variation, number: index + 1, added, removed }];
  });
}

/**
 * A variation's heading: "Variation N — its title", the title told apart from
 * another variation's of the same name (R-158); just "Variation N" when that is
 * its name. Deleted variations share one heading.
 */
function useHeading(
  names: VariationNames,
  variations: readonly Variation[],
): (changes: VariationChanges) => string {
  const t = useTranslations();
  const title = variationLabel(t, names, variations);
  return ({ variation, number }) => {
    if (variation === undefined)
      return t('assignment.changes.deletedVariations');
    const name = title(variation);
    return variation.nameSource.kind === 'index'
      ? name
      : t('assignment.changes.variation', { number, name });
  };
}

/** One variation's heading and its added and removed moves. */
function VariationLines({
  changes,
  heading,
}: {
  readonly changes: VariationChanges;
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
  /** The repertoire as the page shows it: the variations the changes name. */
  readonly graph: RepertoireGraph;
  /** What changed since the player last opened it (changesSince). */
  readonly changes: MoveChanges;
  /** What titles the variations (decision 17, R-158). */
  readonly names: VariationNames;
}

/**
 * What the coach changed since the player last opened the repertoire
 * (R-133): the moves added and removed by variation, and how many comments
 * changed. Nothing when nothing did.
 */
export function ChangesSummary({
  graph,
  changes,
  names,
}: ChangesSummaryProps): JSX.Element | null {
  const t = useTranslations('assignment.changes');
  const titleId = useId();
  const heading = useHeading(names, graph.variations);
  const variations = byVariation(graph, changes);
  if (variations.length === 0 && changes.commentsChanged === 0) return null;
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2 rounded-card border border-accent p-3"
    >
      <h2 id={titleId} className="font-bold">
        {t('title')}
      </h2>
      {variations.length === 0 ? null : (
        <ul className="flex flex-col gap-2">
          {variations.map((group) => (
            <VariationLines
              key={group.variation?.id ?? ''}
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
