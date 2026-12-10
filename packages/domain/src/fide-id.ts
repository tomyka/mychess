import { ok, refuse, type Result } from '@mychess/chess';
import { z } from 'zod';

/** The most digits a FIDE ID has (spec decision 5, #316). */
const FIDE_ID_MAX_DIGITS = 9;

/** Message-catalogue keys for the FIDE ID refusals; the UI translates them. */
export const FIDE_ID_REFUSALS = {
  blank: 'fide.idBlank',
  invalid: 'fide.idInvalid',
  tooLong: 'fide.idTooLong',
} as const;

export interface FideIdRefusal {
  readonly reason: (typeof FIDE_ID_REFUSALS)[keyof typeof FIDE_ID_REFUSALS];
}

/**
 * A player's FIDE ID: a positive whole number of at most nine digits,
 * branded so only a parsed number passes for one.
 */
export const fideIdSchema = z
  .number(FIDE_ID_REFUSALS.invalid)
  .int(FIDE_ID_REFUSALS.invalid)
  .min(1, FIDE_ID_REFUSALS.invalid)
  .max(10 ** FIDE_ID_MAX_DIGITS - 1, FIDE_ID_REFUSALS.invalid)
  .brand<'FideId'>();

export type FideId = z.infer<typeof fideIdSchema>;

/**
 * Reads a typed FIDE ID (spec decision 5): surrounding spaces are dropped,
 * then only ASCII digits, one to nine of them, with no leading zero, so each
 * ID has one spelling and zero is no ID.
 */
export function fideId(raw: string): Result<FideId, FideIdRefusal> {
  const digits = raw.trim();
  if (digits === '') return refuse(FIDE_ID_REFUSALS.blank);
  if (!/^[0-9]+$/.test(digits)) return refuse(FIDE_ID_REFUSALS.invalid);
  if (digits.length > FIDE_ID_MAX_DIGITS) {
    return refuse(FIDE_ID_REFUSALS.tooLong);
  }
  if (digits.startsWith('0')) return refuse(FIDE_ID_REFUSALS.invalid);
  return ok(fideIdSchema.parse(Number(digits)));
}

/** The longest name a search takes. */
const FIDE_NAME_MAX = 100;

/** Message-catalogue keys for the name refusals; the UI translates them. */
export const FIDE_NAME_REFUSALS = {
  tooShort: 'fide.nameTooShort',
  tooLong: 'fide.nameTooLong',
  invalid: 'fide.nameInvalid',
} as const;

export interface FideNameRefusal {
  readonly reason: (typeof FIDE_NAME_REFUSALS)[keyof typeof FIDE_NAME_REFUSALS];
}

/** What the search field holds: a FIDE ID, or a name and surname (R-305). */
export type FideSearchInput =
  | { readonly kind: 'id'; readonly id: FideId }
  | { readonly kind: 'name'; readonly name: string };

/**
 * Reads the search field (R-305). Digits and spaces only is a FIDE ID
 * (`fideId`); anything else is a name: whitespace collapsed to single
 * spaces, at least two characters with a letter in them, at most 100, and
 * no control characters. The name is matched against FIDE's players by the
 * server, never against an online-play account (R-191).
 */
export function fideSearchInput(
  raw: string,
): Result<FideSearchInput, FideIdRefusal | FideNameRefusal> {
  const typed = raw.trim();
  if (typed === '') return refuse(FIDE_ID_REFUSALS.blank);
  if (/^[0-9\s]+$/.test(typed)) {
    const id = fideId(typed);
    return id.ok ? ok({ kind: 'id', id: id.value }) : id;
  }
  const name = typed.replace(/\s+/gu, ' ');
  if (/\p{Cc}/u.test(name) || !/\p{L}/u.test(name)) {
    return refuse(FIDE_NAME_REFUSALS.invalid);
  }
  if (name.length < 2) return refuse(FIDE_NAME_REFUSALS.tooShort);
  if (name.length > FIDE_NAME_MAX) return refuse(FIDE_NAME_REFUSALS.tooLong);
  return ok({ kind: 'name', name });
}
