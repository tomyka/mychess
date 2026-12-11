// The Settings forms' plain fields, parsed at the edge with zod (#457).
import { z } from 'zod';

/** A checkbox is sent only when ticked, and then as "on" (R-205). */
const checkboxSchema = z
  .literal('on')
  .nullable()
  .catch(null)
  .transform((value) => value !== null);

/** A text field: a file or a missing field reads as nothing typed. */
const textSchema = z.string().catch('');

/** Whether `form`'s checkbox `name` was ticked. */
export const ticked = (form: FormData, name: string): boolean =>
  checkboxSchema.parse(form.get(name));

/** What was typed in `form`'s text field `name`, or '' for none. */
export const typedText = (form: FormData, name: string): string =>
  textSchema.parse(form.get(name));
