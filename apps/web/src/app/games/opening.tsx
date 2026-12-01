import { openingVariation } from '@mychess/chess';
import type { JSX } from 'react';

/**
 * A game's opening: the ECO code and the variation alone, since a family
 * group names the family (#347 F2); the whole name when it has no
 * variation. `as` is the element the caller's markup needs.
 */
export function Opening({
  eco,
  opening,
  as: Element,
}: {
  readonly eco: string | null;
  readonly opening: string | null;
  readonly as: 'p' | 'span';
}): JSX.Element | null {
  const text = [eco, openingVariation(opening) ?? opening]
    .filter((part) => part !== null)
    .join(' ');
  return text === '' ? null : <Element className="text-sm">{text}</Element>;
}
