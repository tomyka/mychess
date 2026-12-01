/**
 * How a variation is named from its moves. R-63: an imported game is named
 * from the opening taxonomy first: the named lines of
 * lichess-org/chess-openings (R-216). R-104: a variation built on the board is named the same way
 * as its moves grow, and is "Variation N" only while its line is too short to
 * classify. A name its owner typed, or one a PGN header
 * gave, is never replaced.
 */
import { classifyKeys, ecoName, namedLineAt } from '../openings/classify';
import type { EcoEntry } from '../openings/data/eco';
import type { NamedPositions, Opening } from '../openings/path-opening';
import { START_KEY } from '../position-key';
import {
  variationOf,
  nextVariationNumber,
  type Variation,
  type RepertoireGraph,
  type RepertoireMove,
} from './graph';
import { variationWalks } from './walk';

/**
 * The named line a variation's main line reaches (R-216), read from the
 * graph's position keys; null when the variation does not start from the
 * standard start or reaches none.
 */
export function variationOpening(
  variation: Variation,
  mainLine: readonly RepertoireMove[],
): EcoEntry | null {
  if (variation.rootKey !== START_KEY) return null;
  return classifyKeys(mainLine.map((move) => move.to));
}

/**
 * The positions of `graph` the ECO table names, by key, with only their
 * code and name (R-263): what the server sends a page so the browser names
 * the current position (`openingOnPath`) without loading the table (S3
 * decision 17). Every position a move leaves or reaches is looked up, so
 * any path through the graph finds its names here.
 */
export function namedPositions(graph: RepertoireGraph): NamedPositions {
  const named: Record<string, Opening> = {};
  for (const move of graph.moves)
    for (const key of [move.from, move.to]) {
      const entry = namedLineAt(key);
      if (entry !== undefined)
        named[key] = { code: entry.code, name: entry.name };
    }
  return named;
}

/**
 * `variation` named after the deepest named line its main line reaches from
 * the standard start; the same variation when there is none or its stored
 * code is already that line's.
 */
export function taxonomyNamed(
  variation: Variation,
  mainLine: readonly RepertoireMove[],
): Variation {
  const entry = variationOpening(variation, mainLine);
  return entry === null ? variation : withCode(variation, entry.code);
}

/** `variation` named by ECO `code`; the same variation when it already is. */
function withCode(variation: Variation, code: string): Variation {
  const source = variation.nameSource;
  if (source.kind === 'eco' && source.eco === code) return variation;
  return { ...variation, nameSource: { kind: 'eco', eco: code } };
}

/**
 * The name a variation takes after its moves changed (R-104): the taxonomy's
 * when its main line classifies, otherwise its number, or a number past
 * every other variation of `variations` (its repertoire's) when it had a
 * taxonomy name. A custom or header name stays.
 */
export function namedByMoves(
  variation: Variation,
  mainLine: readonly RepertoireMove[],
  variations: readonly Variation[],
): Variation {
  const { kind } = variation.nameSource;
  if (kind === 'custom' || kind === 'header') return variation;
  const entry = variationOpening(variation, mainLine);
  if (entry !== null) return withCode(variation, entry.code);
  if (kind === 'index') return variation;
  const others = variations.filter((c) => c.id !== variation.id);
  const number = nextVariationNumber(others);
  return { ...variation, nameSource: { kind: 'index', number } };
}

/** `graph` with one variation renamed by its moves (see `namedByMoves`). */
export function renamedByMoves(
  graph: RepertoireGraph,
  variationId: string,
): RepertoireGraph {
  const variation = variationOf(graph, variationId);
  if (variation === undefined) return graph;
  const mainLine = variationWalks(graph)(variationId).mainLine();
  const named = namedByMoves(variation, mainLine, graph.variations);
  if (named === variation) return graph;
  const variations = graph.variations.map((c) => (c === variation ? named : c));
  return { ...graph, variations };
}

/**
 * Each taxonomy-named variation's opening name, by variation id:
 * the named line its main line reaches, else its stored code's family name.
 * Derived whenever titles are built, so nothing is stored (R-216).
 */
export function taxonomyNames(
  graph: RepertoireGraph,
): ReadonlyMap<string, string> {
  const walks = variationWalks(graph);
  return new Map(
    graph.variations.flatMap((variation) => {
      const source = variation.nameSource;
      if (source.kind !== 'eco') return [];
      const entry = variationOpening(variation, walks(variation.id).mainLine());
      const name = entry === null ? ecoName(source.eco) : entry.name;
      return [[variation.id, name] as const];
    }),
  );
}
