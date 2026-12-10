import { describe, expect, it } from 'vitest';
import {
  FIDE_ID_REFUSALS,
  FIDE_NAME_REFUSALS,
  fideId,
  fideIdSchema,
  fideSearchInput,
} from './fide-id';

describe('fideSearchInput (R-305)', () => {
  it('reads digits as a FIDE ID', () => {
    const read = fideSearchInput(' 1503014 ');
    expect(read.ok && read.value).toEqual({
      kind: 'id',
      id: fideIdSchema.parse(1503014),
    });
  });

  it.each([
    ['0123', FIDE_ID_REFUSALS.invalid],
    ['1234567890', FIDE_ID_REFUSALS.tooLong],
    ['', FIDE_ID_REFUSALS.blank],
    ['   ', FIDE_ID_REFUSALS.blank],
  ])('refuses the digits %j as an ID', (raw, reason) => {
    expect(fideSearchInput(raw)).toEqual({ ok: false, refusal: { reason } });
  });

  it('reads anything else as a name, whitespace collapsed', () => {
    const read = fideSearchInput('  Dovydas \t  Jankauskas ');
    expect(read.ok && read.value).toEqual({
      kind: 'name',
      name: 'Dovydas Jankauskas',
    });
  });

  it('reads accented and Lithuanian letters, and a comma', () => {
    const read = fideSearchInput('Šarūnas, Žilvinas');
    expect(read.ok && read.value).toEqual({
      kind: 'name',
      name: 'Šarūnas, Žilvinas',
    });
  });

  it('reads a name with digits in it as a name, not an ID', () => {
    const read = fideSearchInput('Jonas 2');
    expect(read.ok && read.value.kind).toBe('name');
  });

  it.each([
    ['a', FIDE_NAME_REFUSALS.tooShort],
    ['x'.repeat(101), FIDE_NAME_REFUSALS.tooLong],
    ['--', FIDE_NAME_REFUSALS.invalid],
    ['Jonas\u0000', FIDE_NAME_REFUSALS.invalid],
  ])('refuses the name %j', (raw, reason) => {
    expect(fideSearchInput(raw)).toEqual({ ok: false, refusal: { reason } });
  });

  it('keys its name refusals by message-catalogue key', () => {
    expect(FIDE_NAME_REFUSALS).toEqual({
      tooShort: 'fide.nameTooShort',
      tooLong: 'fide.nameTooLong',
      invalid: 'fide.nameInvalid',
    });
  });
});

describe('FIDE ID refusals (#316, spec decision 5)', () => {
  it('keys its refusals by message-catalogue key', () => {
    expect(FIDE_ID_REFUSALS).toEqual({
      blank: 'fide.idBlank',
      invalid: 'fide.idInvalid',
      tooLong: 'fide.idTooLong',
    });
  });
});

describe('fideId (#316, spec decision 5)', () => {
  it.each([
    ['1', 1],
    ['9', 9],
    ['12345678', 12345678],
    ['999999999', 999999999],
    [' 4100018 ', 4100018],
  ])('reads %j as the FIDE ID %d', (raw, id) => {
    expect(fideId(raw)).toEqual({ ok: true, value: id });
  });

  it.each(['', '   '])('refuses the blank %j', (raw) => {
    expect(fideId(raw)).toEqual({
      ok: false,
      refusal: { reason: 'fide.idBlank' },
    });
  });

  it.each(['1234567890', '0000000001'])(
    'refuses %j, more than nine digits',
    (raw) => {
      expect(fideId(raw)).toEqual({
        ok: false,
        refusal: { reason: 'fide.idTooLong' },
      });
    },
  );

  it.each([
    '0',
    '00',
    '0123',
    '-1',
    '+1',
    '1.5',
    '1e3',
    '12 34',
    'abc',
    '12a',
    '١٢', // Arabic-Indic digits are not ASCII digits
  ])('refuses %j, not a positive whole number in digits', (raw) => {
    expect(fideId(raw)).toEqual({
      ok: false,
      refusal: { reason: 'fide.idInvalid' },
    });
  });
});

describe('fideIdSchema (#316, security M3)', () => {
  it.each([1, 999_999_999])('accepts %d', (id) => {
    expect(fideIdSchema.parse(id)).toBe(id);
  });

  it.each([0, -1, 1.5, 1_000_000_000, Number.NaN])('refuses %d', (id) => {
    const parsed = fideIdSchema.safeParse(id);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => issue.message)).toContain(
      'fide.idInvalid',
    );
  });
});
