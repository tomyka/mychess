import {
  numberedMoveText,
  type Variation,
  type VariationDistinction,
} from '@mychess/chess';

/**
 * The translator part variation titles need (next-intl's `t`): each
 * `variation.*` key with the values its message takes.
 */
export interface VariationTranslator {
  (key: 'variation.untitled', values: { number: number }): string;
  (
    key: 'variation.distinct',
    values: { name: string; eco: string; move: string },
  ): string;
  (
    key: 'variation.distinctMove',
    values: { name: string; move: string },
  ): string;
  (key: 'variation.distinctEco', values: { name: string; eco: string }): string;
}

/** A taxonomy-named variation's opening name, by its id and stored code. */
export type TaxonomyNameOf = (variationId: string, eco: string) => string;

/**
 * What the server sends the browser to title a repertoire's variations, so the
 * browser never loads the ECO tables (plan decision 17): the names of the
 * openings the variations are named after, and what tells apart variations that
 * share a title (R-158), both by plain records.
 */
export interface VariationNames {
  /** Each taxonomy-named variation's opening name, by variation id (R-216). */
  readonly taxonomyNames: Readonly<Record<string, string>>;
  /** `variationDistinctions` by variation id. */
  readonly distinctions: Readonly<Record<string, VariationDistinction>>;
}

/** Keeps a move's number and its SAN on one line on a phone. */
const NO_BREAK_SPACE = '\u00A0';

/** "3. e5!" or "2... d5": the move a variation parts from the others at. */
const partingMove = ({ firstMove }: VariationDistinction): string | null =>
  firstMove === null ? null : numberedMoveText(firstMove, NO_BREAK_SPACE);

/**
 * `name` with its opening's ECO code and first move of its own, as far as
 * the distinction has them: "Karo-Kano gynyba (B12, 3. e5)".
 */
function distinctTitle(
  name: string,
  distinction: VariationDistinction | undefined,
  t: VariationTranslator,
): string {
  if (distinction === undefined) return name;
  const { eco } = distinction;
  const move = partingMove(distinction);
  if (eco !== null && move !== null) {
    return t('variation.distinct', { name, eco, move });
  }
  if (move !== null) return t('variation.distinctMove', { name, move });
  if (eco !== null) return t('variation.distinctEco', { name, eco });
  return name;
}

/**
 * Each variation's title by id (R-158): its `baseTitle`, except that variations
 * sharing one title each get their distinction from `distinctions`. The one
 * place a repertoire's variation titles are decided, in the browser and on
 * the server alike.
 */
export function variationTitles(
  variations: readonly Variation[],
  baseTitle: (variation: Variation) => string,
  distinctions: Readonly<Record<string, VariationDistinction>>,
  t: VariationTranslator,
): Readonly<Record<string, string>> {
  const bases = variations.map(
    (variation) => [variation, baseTitle(variation)] as const,
  );
  const uses = new Map<string, number>();
  for (const [, base] of bases) uses.set(base, (uses.get(base) ?? 0) + 1);
  return Object.fromEntries(
    bases.map(([variation, base]) => [
      variation.id,
      (uses.get(base) ?? 0) > 1
        ? distinctTitle(base, distinctions[variation.id], t)
        : base,
    ]),
  );
}

/**
 * A variation's own title, without any distinction: its own name, its
 * opening's name by `taxonomyNameOf`, or "Variation N". The one definition, in
 * the browser (over the names the server sent) and on the server (over the
 * opening table), which the rename field starts from.
 */
export function baseTitle(
  t: VariationTranslator,
  taxonomyNameOf: TaxonomyNameOf,
): (variation: Variation) => string {
  return ({ id, nameSource }) => {
    switch (nameSource.kind) {
      case 'custom':
      case 'header':
        return nameSource.name;
      case 'eco':
        return taxonomyNameOf(id, nameSource.eco);
      case 'index':
        return t('variation.untitled', { number: nameSource.number });
    }
  };
}

/**
 * A variation's base title in the browser, from the names the server sent; a
 * variation the server sent no name for is called by its code, as `ecoName`
 * does.
 */
export function plainVariationLabel(
  t: VariationTranslator,
  names: VariationNames,
): (variation: Variation) => string {
  return baseTitle(t, (id, eco) => names.taxonomyNames[id] ?? eco);
}

/**
 * What to call a variation of `variations` in the browser: its `variationTitles`
 * title from the names the server sent. A variation not among them gets its
 * plain title.
 */
export function variationLabel(
  t: VariationTranslator,
  names: VariationNames,
  variations: readonly Variation[],
): (variation: Variation) => string {
  const plain = plainVariationLabel(t, names);
  const titles = variationTitles(variations, plain, names.distinctions, t);
  return (variation) => titles[variation.id] ?? plain(variation);
}
