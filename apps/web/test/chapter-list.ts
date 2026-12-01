// The repertoire page opens on its chapter list (R-275): the component
// tests about a chapter open one first, as a player does.
import { fireEvent, screen, within } from '@testing-library/react';
import { MESSAGES } from '../src/i18n/catalogue';

/** The chapter list's rows' own buttons (not a builder row's edits). */
export function chapterRows(): HTMLElement[] {
  const list = screen.getByRole('list', {
    name: MESSAGES.repertoires.chapters.title,
  });
  return within(list)
    .getAllByRole('listitem')
    .flatMap((item) => within(item).getAllByRole('button').slice(0, 1));
}

/** Opens the chapter of row `index` (the first by default) from the list. */
export function openChapter(index = 0): void {
  const row = chapterRows()[index];
  if (row === undefined) throw new Error(`no chapter row ${String(index)}`);
  fireEvent.click(row);
}

/** Goes back from the open chapter to the list ("All chapters"). */
export function allChapters(): void {
  fireEvent.click(
    screen.getByRole('button', { name: MESSAGES.repertoires.chapters.all }),
  );
}
