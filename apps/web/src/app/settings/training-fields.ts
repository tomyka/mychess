// The Training card's field names the form sends and the action reads
// (R-238): one place, so the two cannot drift apart.

/** What every repertoire's own-number field is named after: `repertoire:<id>`. */
export const REPERTOIRE_FIELD = 'repertoire:';

/** The name of `repertoireId`'s own-number field. */
export const repertoireField = (repertoireId: string): string =>
  `${REPERTOIRE_FIELD}${repertoireId}`;
