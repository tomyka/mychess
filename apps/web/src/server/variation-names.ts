import {
  variationDistinctions,
  ecoName,
  taxonomyNames,
  type Variation,
  type VariationTitles,
  type RepertoireGraph,
} from '@mychess/chess';
import { createTranslator } from 'next-intl';
import { LOCALE, MESSAGES } from '../i18n/catalogue';
import {
  baseTitle,
  variationTitles,
  type VariationNames,
  type VariationTranslator,
} from '../lib/variation-label';

/**
 * The catalogue as a variation translator: from `createTranslator`, as in
 * mail.ts, so no request is needed.
 */
const translator: VariationTranslator = createTranslator({
  locale: LOCALE,
  messages: MESSAGES,
});

/** `baseTitle` over `graph`'s taxonomy names (R-216). */
function baseTitleOf(graph: RepertoireGraph): (variation: Variation) => string {
  const names = taxonomyNames(graph);
  return baseTitle(translator, (id, eco) => names.get(id) ?? ecoName(eco));
}

/**
 * What to call a repertoire's variations with no distinction: its name, its
 * opening, or "Variation N". For the PGN download and the data export, which
 * name variations from the repertoire they belong to.
 */
export const plainVariationTitle: VariationTitles = baseTitleOf;

/**
 * What to call each of `graph`'s variations, variations that share a name told
 * apart (R-158): `variationLabel` on the server. A variation not in `graph`
 * gets its plain title.
 */
export function variationLabelOf(
  graph: RepertoireGraph,
): (variation: Variation) => string {
  const plain = baseTitleOf(graph);
  const titles = variationTitles(
    graph.variations,
    plain,
    Object.fromEntries(variationDistinctions(graph)),
    translator,
  );
  return (variation) => titles[variation.id] ?? plain(variation);
}

/**
 * What the browser needs to title this graph's variations (`variationLabel`):
 * its variations' opening names (decision 17, R-216) and distinctions
 * (R-158), serialisable.
 */
export function variationNamesOf(graph: RepertoireGraph): VariationNames {
  return {
    taxonomyNames: Object.fromEntries(taxonomyNames(graph)),
    distinctions: Object.fromEntries(variationDistinctions(graph)),
  };
}

/** Every variation of `graph` titled as on its page (R-158, R-216), by id: for the training header (R-224). */
export function variationTitlesOf(
  graph: RepertoireGraph,
): Readonly<Record<string, string>> {
  const label = variationLabelOf(graph);
  return Object.fromEntries(graph.variations.map((c) => [c.id, label(c)]));
}
