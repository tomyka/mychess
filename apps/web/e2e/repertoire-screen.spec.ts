// #381 (plan Task 14, steps 3 and 4) and #415 (R-253 to R-256): the
// repertoire page's layout as a player meets it. The page opens on the
// chapter list with no moves, and a chapter opened from it is headed
// "Ch 1/8 · <title>" (R-275); the comment strip stays pinned while
// the board row steps; there is no "I know this" (R-274); the steps sit
// in the bar under the board on a desktop (R-253); choosing a move there
// scrolls only the move list's box, never the page (finding 8), and the
// page never scrolls at all; a
// variation nested in a variation folds into a "+N" badge (R-255, R-262).
// #419's move list and bar are in repertoire-clarity.spec.ts. Rokas's
// Italian (docs/personas/u1400.md), Dovydas's long chapter
// (docs/personas/2000plus.md) and Gabija's Taimanov
// (docs/personas/1400-2000.md).
import { ecoName } from '@mychess/chess';
import { expect, type Locator, type Page } from '@playwright/test';
import { fixture, importRepertoire } from './support/assignments';
import { en, format, newOnboardedAccount, test } from './support/journey';
import {
  boxOf,
  DESKTOPS,
  expectNoPageScroll,
  settle,
  type Box,
} from './support/page-layout';
import {
  chapterLine,
  chip,
  chooseChapter,
  chooseChapterAt,
  chapterHeading,
  openChapters,
  distinctTitle,
  plural,
} from './support/repertoires';
import {
  ITALIAN,
  ITALIAN_PGN,
  dovydasWithLongChapter,
  italian,
  longChapter,
} from './support/training-cast';

/** Rokas's coach's comment on 3.Bc4 of the Pianissimo (fixtures/italiskoji.pgn). */
const BC4_COMMENT = 'Rikis taikosi į f7 langelį.';

/** Gabija's six Taimanov lines (and a game with an illegal move, skipped). */
const TAIMANOV = 'Taimanovas';
const TAIMANOV_PGN = fixture('taimanov.pgn');
/**
 * Her English Attack chapter (its R-158 title), whose 7.Bd3 variation
 * holds a variation of its own, 8.Qe2 b5 for 8.O-O: one line, folded
 * (R-255).
 */
const ENGLISH_ATTACK = distinctTitle(en, {
  name: ecoName('B48'),
  eco: 'B48',
  move: '6. Be3',
});

/**
 * The page opens on the chapter list, with no moves and no chapter
 * heading; the first row opens the Pianissimo, headed "Ch 1/8 ·" (R-275).
 */
async function openFirstFromList(page: Page): Promise<void> {
  const list = await openChapters(page);
  await expect(list.getByRole('listitem')).toHaveCount(
    italian.graph.chapters.length,
  );
  await expect(chapterHeading(page)).toHaveCount(0);
  await expect(chip(page, '1... e5')).toHaveCount(0);
  await chooseChapterAt(page, 0);
  await expect(chapterHeading(page)).toContainText(
    chapterLine(en, 1, italian.graph.chapters.length),
  );
}

/**
 * Three steps forward with the board row, from 1...e5 to 3.Bc4: its
 * comment is in the pinned strip, and in the viewport.
 */
async function stepToCommentedMove(page: Page): Promise<void> {
  const t = en.repertoires;
  await chip(page, '1... e5').click();
  const forward = page.getByRole('button', {
    name: t.nav.forward,
    exact: true,
  });
  for (let i = 0; i < 3; i += 1) await forward.click();
  await expect(chip(page, `3. Bc4, ${t.moves.hasComment}`)).toHaveAttribute(
    'aria-current',
    'true',
  );
  const strip = page.getByRole('region', {
    name: t.panel.comment,
    exact: true,
  });
  await expect(strip.getByText(BC4_COMMENT)).toBeInViewport();
}

test(
  '#381, R-275: the page opens on the chapter list; in a chapter, stepping with the board row keeps the comment strip in view; no I know this (R-274)',
  { tag: '@mobile' },
  async ({ page, request }) => {
    test.setTimeout(180_000);
    await newOnboardedAccount(page, request, 'Rokas Petrauskas');
    await importRepertoire(page, en, {
      file: ITALIAN_PGN,
      side: 'white',
      name: ITALIAN,
    });
    // Afresh, not on the chapter the import links to.
    await page.goto(page.url().replace(/\?.*$/, ''));
    await openFirstFromList(page);
    await stepToCommentedMove(page);
    await expect(
      page.getByRole('button', { name: 'I know this', exact: true }),
    ).toHaveCount(0);
  },
);

test('#381 finding 8: choosing the last move of a long chapter does not scroll the page', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'on a phone the panel, not the move list, scrolls');
  test.setTimeout(180_000);
  await dovydasWithLongChapter(page, request);
  const moves = page.getByRole('region', {
    name: en.repertoires.moves.title,
    exact: true,
  });
  const box = page.locator('[data-moves]');
  const chips = moves.getByRole('button');
  // Every move is a chip: no run is nested, so none is folded (R-255).
  await expect(chips).toHaveCount(longChapter.graph.moves.length);
  // A chapter longer than its box, which scrolls on its own.
  expect(
    await box.evaluate((node) => node.scrollHeight > node.clientHeight),
  ).toBe(true);
  const scrollY = (): Promise<number> => page.evaluate(() => window.scrollY);
  // The last move, out of the box's view, chosen as a click on it: the
  // box scrolls to show it, the page does not move.
  const last = chips.last();
  const before = await scrollY();
  await last.dispatchEvent('click');
  await expect(last).toHaveAttribute('aria-current', 'true');
  await settle(page);
  expect(await box.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  expect(await scrollY()).toBe(before);
  // And with the pointer, once the move before it is on screen.
  const previous = chips.nth((await chips.count()) - 2);
  await previous.scrollIntoViewIfNeeded();
  const shown = await scrollY();
  await previous.click();
  await expect(previous).toHaveAttribute('aria-current', 'true');
  await settle(page);
  expect(await scrollY()).toBe(shown);
});

/** Half a pixel either way: boxes are fractional. */
const SLACK = 0.5;

/** `control` is under the board and within its width (R-253). */
async function expectUnderBoard(board: Box, control: Locator): Promise<void> {
  const box = await boxOf(control);
  expect(box.top).toBeGreaterThanOrEqual(board.bottom - SLACK);
  expect(box.left).toBeGreaterThanOrEqual(board.left - SLACK);
  expect(box.right).toBeLessThanOrEqual(board.right + SLACK);
}

test('#415 R-253: on a desktop the steps sit in the bar under the board, and the page never scrolls', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'the bar under the board is the desktop layout');
  test.setTimeout(180_000);
  await page.setViewportSize(DESKTOPS[0]);
  await dovydasWithLongChapter(page, request);
  const t = en.repertoires;
  const steps = [t.nav.start, t.nav.back, t.nav.forward].map((name) =>
    page.getByRole('button', { name, exact: true }),
  );
  await chip(page, '1. b4').click();
  const board = await boxOf(page.locator('cg-board'));
  for (const control of steps) await expectUnderBoard(board, control);
  // Browsing, then in Edit mode, with the long chapter in the panel.
  for (const size of DESKTOPS) {
    await page.setViewportSize(size);
    await expectNoPageScroll(page);
  }
  await page.getByRole('switch', { name: t.mode.build, exact: true }).click();
  for (const size of DESKTOPS) {
    await page.setViewportSize(size);
    await expectNoPageScroll(page);
  }
});

test(
  '#415 R-255, #419 R-262: a variation inside a variation folds into a +N badge named N more lines, opens and folds on a click, and stays open while the current move is in it',
  { tag: '@mobile' },
  async ({ page, request }) => {
    test.setTimeout(180_000);
    await newOnboardedAccount(page, request, 'Gabija Navickaitė');
    await importRepertoire(page, en, {
      file: TAIMANOV_PGN,
      side: 'black',
      name: TAIMANOV,
    });
    await chooseChapter(page, ENGLISH_ATTACK);
    const t = en.repertoires.moves;
    const moves = page.getByRole('region', { name: t.title, exact: true });
    const more = moves.getByRole('button', {
      name: plural(t.moreLines, { count: 1 }),
      exact: true,
    });
    const fold = moves.getByRole('button', { name: t.fold, exact: true });
    const nested = chip(page, '8. Qe2');
    // The first-level variation shows; the one inside it is folded.
    await expect(chip(page, '7. Bd3')).toBeVisible();
    await expect(chip(page, '8. O-O')).toBeVisible();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    // R-262: the badge says "+1"; its name, "1 more line".
    await expect(more).toHaveText(format(t.moreLinesBadge, { count: '1' }));
    await expect(nested).toHaveCount(0);
    // A click opens it, Fold folds it again.
    await more.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await expect(nested).toBeVisible();
    await expect(chip(page, '8... b5')).toBeVisible();
    await fold.click();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(nested).toHaveCount(0);
    // Opened, and a move in it chosen: it cannot fold while the current
    // move is in it, so it offers no Fold, nor after a step on in it.
    await more.click();
    await nested.click();
    await expect(nested).toHaveAttribute('aria-current', 'true');
    await expect(fold).toHaveCount(0);
    await expect(more).toHaveCount(0);
    await page
      .getByRole('button', { name: en.repertoires.nav.forward, exact: true })
      .click();
    await expect(chip(page, '8... b5')).toHaveAttribute('aria-current', 'true');
    await expect(fold).toHaveCount(0);
    // Back on the main line it is as the viewer left it, open, and folds.
    await chip(page, '7. Qd2').click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await fold.click();
    await expect(nested).toHaveCount(0);
  },
);
