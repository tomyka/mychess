// #381 (plan Task 14, steps 3 and 4) and #415 (R-253 to R-256): the
// repertoire page's layout as a player meets it. The chapter line starts
// closed at every width; on a phone the comment strip stays pinned while
// the board row steps; "I know this" lives in Train here under the move
// list on a phone and in the bar under the board on a desktop (R-227,
// R-253, R-147); on a desktop choosing a move scrolls only the move list's
// box, never the page (finding 8), and the page never scrolls at all; a
// variation nested in a variation folds into "+N lines" (R-255). Rokas's
// Italian (docs/personas/u1400.md), Dovydas's long chapter
// (docs/personas/2000plus.md) and Gabija's Taimanov
// (docs/personas/1400-2000.md).
import { ecoName } from '@mychess/chess';
import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { fixture, importRepertoire } from './support/assignments';
import { en, format, newOnboardedAccount, test } from './support/journey';
import {
  anyCount,
  chapterLine,
  chip,
  chooseChapter,
  disclosure,
  distinctTitle,
  knowChoice,
  knowThisButton,
  plural,
} from './support/repertoires';
import {
  ITALIAN,
  ITALIAN_PGN,
  LONG_CHAPTER,
  LONG_CHAPTER_PGN,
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

/** The chapter line is closed on load, at every width: its list is not there. */
async function expectChapterLineClosed(page: Page): Promise<void> {
  const line = disclosure(page);
  await expect(line).toHaveAttribute('aria-expanded', 'false');
  await expect(line).toContainText(
    chapterLine(en, 1, italian.graph.chapters.length),
  );
  const list = String(await line.getAttribute('aria-controls'));
  await expect(page.locator(`[id="${list}"]`)).toHaveCount(0);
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

/** On 3.Bc4, "I know this" for the move: Mark known at once, then Learn again. */
async function knowTheMove(page: Page): Promise<void> {
  const know = en.training.know;
  const move = await knowChoice(
    page,
    en,
    format(know.move, { move: '3. Bc4' }),
  );
  await move
    .getByRole('button', { name: plural(know.markKnown, { count: 1 }) })
    .click();
  await expect(
    move.getByText(plural(know.marked, { count: 1 }), { exact: true }),
  ).toBeVisible();
  await expect(move.getByText(know.knownMove, { exact: true })).toBeVisible();
  await move
    .getByRole('button', { name: plural(know.again, { count: 1 }) })
    .click();
  await expect(
    move.getByText(plural(know.returned, { count: 1 }), { exact: true }),
  ).toBeVisible();
}

/** "I know this" for the line: Mark known asks first, with the count (R-147). */
async function knowTheLine(page: Page): Promise<void> {
  const know = en.training.know;
  const line = await knowChoice(page, en, anyCount(know.line));
  // The move learned again, all of the line's moves are new: Mark known
  // offers as many as the line has (once the choices have counted again).
  const subject = (await line.getAttribute('aria-labelledby')) ?? '';
  const named = await page.locator(`[id="${subject}"]`).textContent();
  const count = Number(/\d+/.exec(named ?? '')?.[0]);
  expect(count).toBeGreaterThan(1);
  const mark = line.getByRole('button', {
    name: plural(know.markKnown, { count }),
    exact: true,
  });
  await mark.click();
  await expect(
    line.getByText(plural(know.question, { count }), { exact: true }),
  ).toBeVisible();
  await line.getByRole('button', { name: know.confirm, exact: true }).click();
  await expect(
    line.getByText(plural(know.marked, { count }), { exact: true }),
  ).toBeVisible();
  await expect(line.getByText(anyCount(know.known))).toBeVisible();
}

test(
  '#381: the chapter line starts closed; stepping with the board row keeps the comment strip in view; I know this marks the move and the line',
  { tag: '@mobile' },
  async ({ page, request }) => {
    test.setTimeout(180_000);
    await newOnboardedAccount(page, request, 'Rokas Petrauskas');
    await importRepertoire(page, en, {
      file: ITALIAN_PGN,
      side: 'white',
      name: ITALIAN,
    });
    await expectChapterLineClosed(page);
    await stepToCommentedMove(page);
    await knowTheMove(page);
    await knowTheLine(page);
  },
);

/** Dovydas, new, with his long chapter imported, on its page. */
async function dovydasWithLongChapter(
  page: Page,
  request: APIRequestContext,
): Promise<void> {
  await newOnboardedAccount(page, request, 'Dovydas Jankauskas');
  await importRepertoire(page, en, {
    file: LONG_CHAPTER_PGN,
    side: 'white',
    name: LONG_CHAPTER,
  });
}

/** Past the frame a reveal or a layout runs in. */
const settle = (page: Page): Promise<unknown> =>
  page.evaluate(
    () =>
      new Promise((done) => {
        requestAnimationFrame(() => requestAnimationFrame(done));
      }),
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

interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** `locator`'s box in the viewport. */
async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error(`${locator.toString()} has no box`);
  return {
    left: box.x,
    right: box.x + box.width,
    top: box.y,
    bottom: box.y + box.height,
  };
}

/** Half a pixel either way: boxes are fractional. */
const SLACK = 0.5;

/** `control` is under the board and within its width (R-253). */
async function expectUnderBoard(board: Box, control: Locator): Promise<void> {
  const box = await boxOf(control);
  expect(box.top).toBeGreaterThanOrEqual(board.bottom - SLACK);
  expect(box.left).toBeGreaterThanOrEqual(board.left - SLACK);
  expect(box.right).toBeLessThanOrEqual(board.right + SLACK);
}

/** The document scrolls neither way: its content fits the viewport (Task 18). */
async function expectNoPageScroll(page: Page): Promise<void> {
  await settle(page);
  const sizes = await page.evaluate(() => {
    const root = document.documentElement;
    return {
      scrollHeight: root.scrollHeight,
      clientHeight: root.clientHeight,
      scrollWidth: root.scrollWidth,
      clientWidth: root.clientWidth,
    };
  });
  expect(sizes.scrollHeight).toBe(sizes.clientHeight);
  expect(sizes.scrollWidth).toBe(sizes.clientWidth);
}

/** The desktop sizes the page must fit without scrolling (#415). */
const DESKTOPS = [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
] as const;

test('#415 R-253: on a desktop the steps and I know this sit in the bar under the board, its choices open upward, and the page never scrolls', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'the bar under the board is the desktop layout');
  test.setTimeout(180_000);
  await page.setViewportSize(DESKTOPS[0]);
  await dovydasWithLongChapter(page, request);
  const t = en.repertoires;
  const know = knowThisButton(page, en);
  await expect(know).toBeVisible();
  const steps = [t.nav.start, t.nav.back, t.nav.forward].map((name) =>
    page.getByRole('button', { name, exact: true }),
  );
  await chip(page, '1. b4').click();
  const board = await boxOf(page.locator('cg-board'));
  for (const control of [...steps, know])
    await expectUnderBoard(board, control);
  // Train here keeps Learn this line and chapter, not "I know this".
  await expect(
    page
      .getByRole('region', { name: en.training.know.section })
      .getByRole('button', { name: en.training.know.iKnowThis }),
  ).toHaveCount(0);
  // Its choices open upward over the board, the first one focused;
  // Escape closes them with focus back on the button.
  await know.click();
  await expect(know).toHaveAttribute('aria-expanded', 'true');
  const choices = page.locator(
    `[id="${String(await know.getAttribute('aria-controls'))}"]`,
  );
  await expect(
    choices.getByRole('group', { name: anyCount(en.training.know.chapter) }),
  ).toBeVisible();
  const opened = await boxOf(choices);
  const button = await boxOf(know);
  expect(opened.bottom).toBeLessThanOrEqual(button.top);
  expect(opened.top).toBeGreaterThanOrEqual(0);
  await expect(choices.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(know).toHaveAttribute('aria-expanded', 'false');
  await expect(know).toBeFocused();
  // Browsing, then in Edit mode, with the long chapter in the panel.
  for (const size of DESKTOPS) {
    await page.setViewportSize(size);
    await expectNoPageScroll(page);
  }
  await page.getByRole('switch', { name: t.mode.build, exact: true }).click();
  await expect(know).toHaveCount(0);
  for (const size of DESKTOPS) {
    await page.setViewportSize(size);
    await expectNoPageScroll(page);
  }
});

test(
  '#415 R-255: a variation inside a variation folds into +N lines, opens and folds on a click, and stays open while the current move is in it',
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
