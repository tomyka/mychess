// The Training card's field names the form sends and the action reads
// (R-238): one place, so the two cannot drift apart.

/** What every repertoire's own-number field is named after: `repertoire:<id>`. */
const REPERTOIRE_FIELD = 'repertoire:';

/** The name of `repertoireId`'s own-number field. */
export const repertoireField = (repertoireId: string): string =>
  `${REPERTOIRE_FIELD}${repertoireId}`;

/** Each repertoire's own-number field in `form`, as [repertoire id, value sent]. */
export const repertoireFields = (
  form: FormData,
): [string, FormDataEntryValue][] =>
  [...form.entries()]
    .filter(([name]) => name.startsWith(REPERTOIRE_FIELD))
    .map(([name, value]) => [name.slice(REPERTOIRE_FIELD.length), value]);
