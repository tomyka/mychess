// The button weights' accessibility rules (docs/design/README.md: touch
// targets >= 44px, text contrast >= 4.5:1, an unavailable control that
// says so). How each weight looks otherwise is styling, not tested here
// (#461): the components' tests read which weight a control has.
import { describe, expect, it } from 'vitest';
import {
  COMPACT_PRIMARY,
  COMPACT_TONAL,
  DANGER_BUTTON,
  DANGER_OUTLINE_BUTTON,
  DANGER_ROW,
  DANGER_ROW_FITTED,
  HERO_PRIMARY_BUTTON,
  HERO_SECONDARY_BUTTON,
  PRIMARY_BUTTON,
  QUIET_ACTION,
  QUIET_BUTTON,
  SECONDARY_BUTTON,
  TONAL_BUTTON,
} from './buttons';

const classes = (button: string): readonly string[] => button.split(' ');

describe('button classes (docs/design/README.md accessibility)', () => {
  it.each([
    ['primary', PRIMARY_BUTTON],
    ['secondary', SECONDARY_BUTTON],
    ['danger', DANGER_BUTTON],
    ['danger outline', DANGER_OUTLINE_BUTTON],
    ['danger row', DANGER_ROW],
    ['fitted danger row', DANGER_ROW_FITTED],
    ['tonal', TONAL_BUTTON],
    ['compact tonal', COMPACT_TONAL],
    ['compact primary', COMPACT_PRIMARY],
    ['quiet action', QUIET_ACTION],
    ['hero primary', HERO_PRIMARY_BUTTON],
    ['hero secondary', HERO_SECONDARY_BUTTON],
    ['quiet', QUIET_BUTTON],
  ])('makes the %s button a 44px touch target', (_name, button) => {
    expect(classes(button)).toContain('min-h-touch');
  });

  it('mutes a disabled primary button rather than fading it, so it does not read as enabled', () => {
    for (const button of [PRIMARY_BUTTON, COMPACT_PRIMARY]) {
      expect(classes(button)).toEqual(
        expect.arrayContaining([
          'disabled:bg-sunken',
          'disabled:text-fg-muted',
        ]),
      );
      expect(button).not.toMatch(/disabled:opacity/);
    }
  });

  it('fades any other pending button only to 85%, so its label keeps 4.5:1', () => {
    for (const button of [SECONDARY_BUTTON, TONAL_BUTTON, COMPACT_TONAL])
      expect(classes(button)).toContain('disabled:opacity-85');
  });

  it('fades an unavailable (aria-disabled) secondary or tonal button to half', () => {
    for (const button of [
      SECONDARY_BUTTON,
      TONAL_BUTTON,
      COMPACT_TONAL,
      DANGER_OUTLINE_BUTTON,
    ])
      expect(classes(button)).toEqual(
        expect.arrayContaining([
          'aria-disabled:cursor-not-allowed',
          'aria-disabled:opacity-50',
        ]),
      );
  });
});
