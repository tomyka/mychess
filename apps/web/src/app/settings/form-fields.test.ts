import { describe, expect, it } from 'vitest';
import { ticked, typedText } from './form-fields';

const formOf = (entries: Record<string, string | Blob>): FormData => {
  const form = new FormData();
  for (const [name, value] of Object.entries(entries)) form.set(name, value);
  return form;
};

describe('ticked', () => {
  it('is true only for the "on" a ticked checkbox sends', () => {
    expect(ticked(formOf({ arrows: 'on' }), 'arrows')).toBe(true);
    expect(ticked(formOf({}), 'arrows')).toBe(false);
    expect(ticked(formOf({ arrows: 'yes' }), 'arrows')).toBe(false);
    expect(ticked(formOf({ arrows: new Blob(['on']) }), 'arrows')).toBe(false);
  });
});

describe('typedText', () => {
  it('is what was typed, or empty for a missing field or a file', () => {
    expect(typedText(formOf({ name: ' Rūta ' }), 'name')).toBe(' Rūta ');
    expect(typedText(formOf({}), 'name')).toBe('');
    expect(typedText(formOf({ name: new Blob(['x']) }), 'name')).toBe('');
  });
});
