/**
 * The family of an opening name (R-189, R-258): the part before the first
 * `:`, trimmed, so "Sicilian Defense: Najdorf Variation" is "Sicilian
 * Defense". Null for no name, or none before the `:`. Lichess's names and
 * the ECO table's are written alike.
 */
export function openingFamily(opening: string | null): string | null {
  if (opening === null) return null;
  const colon = opening.indexOf(':');
  const family = (colon === -1 ? opening : opening.slice(0, colon)).trim();
  return family === '' ? null : family;
}

/**
 * The variation of an opening name within its family (#347 F2): the part
 * after the first `:`, trimmed, so "Sicilian Defense: Najdorf Variation" is
 * "Najdorf Variation". Null for a name that is its family alone, or that
 * has no family to be a variation of.
 */
export function openingVariation(opening: string | null): string | null {
  if (opening === null || openingFamily(opening) === null) return null;
  const colon = opening.indexOf(':');
  const variation = colon === -1 ? '' : opening.slice(colon + 1).trim();
  return variation === '' ? null : variation;
}

/**
 * The head of an opening name's variation (R-328): its variation up to the
 * first `,`, trimmed, so "Ruy Lopez: Closed, Chigorin Defense" is "Closed".
 * The Players page splits an opening family's games by it. Null where
 * `openingVariation` is null, or when nothing comes before the comma.
 */
export function openingVariationHead(opening: string | null): string | null {
  const variation = openingVariation(opening);
  if (variation === null) return null;
  const comma = variation.indexOf(',');
  const head = (comma === -1 ? variation : variation.slice(0, comma)).trim();
  return head === '' ? null : head;
}
