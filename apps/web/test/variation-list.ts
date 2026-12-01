// The repertoire page opens on its variation list (R-275): the component
// tests about a variation open one first, as a player does.
import { fireEvent, screen, within } from '@testing-library/react';
import { MESSAGES } from '../src/i18n/catalogue';

/** The variation list's rows' own buttons (not a builder row's edits). */
export function variationRows(): HTMLElement[] {
  const list = screen.getByRole('list', {
    name: MESSAGES.repertoires.variations.title,
  });
  return within(list)
    .getAllByRole('listitem')
    .flatMap((item) => within(item).getAllByRole('button').slice(0, 1));
}

/** Opens the variation of row `index` (the first by default) from the list. */
export function openVariation(index = 0): void {
  const row = variationRows()[index];
  if (row === undefined) throw new Error(`no variation row ${String(index)}`);
  fireEvent.click(row);
}

/** Goes back from the open variation to the list ("All variations"). */
export function allVariations(): void {
  fireEvent.click(
    screen.getByRole('button', { name: MESSAGES.repertoires.variations.all }),
  );
}
