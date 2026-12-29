import { SIDES, type Side } from '@mychess/chess';
import type {
  ColourSection,
  OpeningFamilyGroup,
  OpeningVariationGroup,
  PreparationGame,
} from '@mychess/domain';
import { useSyncExternalStore } from 'react';

/** The level a phone shows (R-328); from lg every level shows. */
export type DrillLevel = 'openings' | 'variations' | 'games';

/** What the address names of the drill-down: never the FIDE ID. */
interface DrillQuery {
  readonly colour: Side | null;
  /** The family's name, '' for "Other"; null when none was chosen. */
  readonly opening: string | null;
  /** The variation's name, '' for the unnamed one; null when none was chosen. */
  readonly variation: string | null;
}

const PARAMS = ['colour', 'opening', 'variation'] as const;

/** Dispatched after this page moves the address itself, as popstate is not. */
const MOVED = 'mychess:drill';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener(MOVED, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(MOVED, onChange);
  };
}

const currentSearch = (): string => window.location.search;
const noSearch = (): string => '';

const sideOf = (value: string | null): Side | null =>
  SIDES.find((side) => side === value) ?? null;

function readQuery(search: string): DrillQuery {
  const params = new URLSearchParams(search);
  return {
    colour: sideOf(params.get('colour')),
    opening: params.get('opening'),
    variation: params.get('variation'),
  };
}

/** How many entries this page pushed before the current one. */
function depthOf(state: unknown): number {
  if (typeof state !== 'object' || state === null) return 0;
  const depth: unknown = Reflect.get(state, 'drillDepth');
  return typeof depth === 'number' ? depth : 0;
}

/**
 * Moves the address to `query`, keeping its other parameters (`from`).
 * A push is one more step for the browser's Back, a replace is none. Next
 * keeps its own router state in the entry (it copies it into a pushed one).
 */
function moveTo(query: DrillQuery, mode: 'push' | 'replace' | 'restart'): void {
  const params = new URLSearchParams(window.location.search);
  for (const key of PARAMS) {
    const value = query[key];
    if (value === null) params.delete(key);
    else params.set(key, value);
  }
  const search = params.toString();
  const url = `${window.location.pathname}${search === '' ? '' : `?${search}`}`;
  const depth = mode === 'restart' ? 0 : depthOf(window.history.state);
  if (mode === 'push')
    window.history.pushState({ drillDepth: depth + 1 }, '', url);
  else window.history.replaceState({ drillDepth: depth }, '', url);
  window.dispatchEvent(new Event(MOVED));
}

/**
 * Forgets the level a former search left in the address, as a new search
 * starts: it opens on its own default colour, at the top (R-328).
 */
export function clearDrill(): void {
  moveTo({ colour: null, opening: null, variation: null }, 'restart');
}

/** A name as the address writes it: '' for "Other" or the unnamed variation. */
const nameParam = (name: string | null): string => name ?? '';

const byName = <T>(
  items: readonly T[],
  nameOf: (item: T) => string | null,
  wanted: string | null,
): T | undefined =>
  wanted === null
    ? undefined
    : items.find((item) => nameParam(nameOf(item)) === wanted);

export interface Drill<G extends PreparationGame> {
  readonly colour: Side;
  /** The chosen colour's games; null when the opponent had none in it. */
  readonly section: ColourSection<G> | null;
  /** The chosen family, else the first; null with no section. */
  readonly family: OpeningFamilyGroup<G> | null;
  /** The chosen variation of `family`, else its first; null with no family. */
  readonly variation: OpeningVariationGroup<G> | null;
  readonly level: DrillLevel;
  readonly chooseColour: (colour: Side) => void;
  readonly chooseFamily: (family: string | null) => void;
  readonly chooseVariation: (variation: string | null) => void;
  /** Back to the top rows of the colour, with no new step (a speed change). */
  readonly reset: () => void;
  /** One level up: the browser's Back when this page pushed the step, else a replace. */
  readonly up: () => void;
}

/** The level the query reaches: as deep as the names it gives are found. */
function levelOf(familyFound: boolean, variationFound: boolean): DrillLevel {
  if (!familyFound) return 'openings';
  return variationFound ? 'games' : 'variations';
}

/** What the query chooses in `sections`, each falling back to the first row. */
function choicesOf<G extends PreparationGame>(
  sections: readonly ColourSection<G>[],
  query: DrillQuery,
  colour: Side,
) {
  const section = sections.find((s) => s.colour === colour) ?? null;
  const groups = section?.groups ?? [];
  const chosenFamily = byName(groups, (g) => g.family, query.opening);
  const family = chosenFamily ?? groups[0] ?? null;
  const variations = family?.variations ?? [];
  const chosenVariation = byName(
    variations,
    (v) => v.variation,
    query.variation,
  );
  return {
    section,
    family,
    variation: chosenVariation ?? variations[0] ?? null,
    level: levelOf(chosenFamily !== undefined, chosenVariation !== undefined),
  };
}

/**
 * The Players drill-down (R-328): the colour the opponent had, the opening
 * family and the variation chosen in `sections`, held in the address so
 * that a phone's Back goes up a level. A name the games no longer have
 * (the speed filter emptied it) falls back to the first row; with no
 * colour in the address, `defaultColour`.
 */
export function useDrill<G extends PreparationGame>(
  sections: readonly ColourSection<G>[],
  defaultColour: Side,
): Drill<G> {
  const query = readQuery(
    useSyncExternalStore(subscribe, currentSearch, noSearch),
  );
  const colour = query.colour ?? defaultColour;
  const choices = choicesOf(sections, query, colour);
  const { family, level } = choices;
  const opening = family === null ? null : nameParam(family.family);
  return {
    ...choices,
    colour,
    chooseColour: (next) => {
      moveTo({ colour: next, opening: null, variation: null }, 'push');
    },
    chooseFamily: (next) => {
      moveTo({ colour, opening: nameParam(next), variation: null }, 'push');
    },
    chooseVariation: (next) => {
      moveTo({ colour, opening, variation: nameParam(next) }, 'push');
    },
    reset: () => {
      moveTo({ colour, opening: null, variation: null }, 'replace');
    },
    up: () => {
      if (depthOf(window.history.state) > 0) {
        window.history.back();
        return;
      }
      const keep = level === 'games' ? opening : null;
      moveTo({ colour, opening: keep, variation: null }, 'replace');
    },
  };
}
