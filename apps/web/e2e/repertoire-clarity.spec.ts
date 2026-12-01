// #419 (R-260 to R-266): the repertoire page made clearer. A first-level
// sideline longer than six half-moves shows six and "... N more" (R-261),
// with a run nested in it folded to a "+N" badge (R-262); on a desktop the
// bar under the board holds the steps and Learn variation only, no move or
// opening text (R-275, which superseded R-263's), the panel card ends
// level with that bar (R-265), the title is 18px (R-266), and Learn
// variation is tonal: Review is the page's one filled button (R-264, R-275);
// the page never scrolls. Rokas's London (docs/personas/u1400.md) and
// Dovydas's long variation (docs/personas/2000plus.md).
import { expect, type Locator, type Page } from '@playwright/test';
import { fixture, importRepertoire } from './support/assignments';
import { en, format, newOnboardedAccount, test } from './support/journey';
import {
  boxOf,
  DESKTOPS,
  expectNoPageScroll,
  settle,
} from './support/page-layout';
import { anyCount, chip, learnVariation, plural } from './support/repertoires';
import { dovydasWithLongVariation } from './support/training-cast';

/**
 * Rokas's London with Black's 3...c5 (fixtures/londono-variantai.pgn): a
 * first-level sideline of eleven half-moves, so it shows six and "... 5
 * more" (R-261), with 7...Bg4 8.Ngf3 nested in its hidden part (R-262).
 */
const LONDON = 'Londono sistema';
const LONDON_PGN = fixture('londono-variantai.pgn');

/** The bar under the board: the frame's cell that holds the steps. */
const barOf = (page: Page): Locator =>
  page.locator('main:has(cg-board) > div').filter({
    has: page.getByRole('button', {
      name: en.repertoires.nav.forward,
      exact: true,
    }),
  });

/** The bar names none of `moves` (R-275): it holds the steps and Learn variation. */
async function expectBarSaysNone(
  page: Page,
  moves: readonly string[],
): Promise<void> {
  for (const move of moves)
    await expect(barOf(page).getByText(move, { exact: true })).toHaveCount(0);
}

test(
  '#419 R-261: a first-level sideline over six half-moves shows six and "... N more", opens and folds on a click, and opens by itself while the current move is in it',
  { tag: '@mobile' },
  async ({ page, request }) => {
    test.setTimeout(180_000);
    await newOnboardedAccount(page, request, 'Rokas Petrauskas');
    await importRepertoire(page, en, {
      file: LONDON_PGN,
      side: 'white',
      name: LONDON,
    });
    const t = en.repertoires.moves;
    const moves = page.getByRole('region', { name: t.title, exact: true });
    const more = moves.getByRole('button', {
      name: plural(t.moreMoves, { count: 5 }),
      exact: true,
    });
    const folds = moves.getByRole('button', { name: t.fold, exact: true });
    const badge = moves.getByRole('button', {
      name: plural(t.moreLines, { count: 1 }),
      exact: true,
    });
    const hidden = chip(page, '6... c4');
    // The sideline's first six half-moves, 3...c5 to 6.Qb3, then the rest
    // behind "... 5 more".
    await expect(chip(page, '3... c5')).toBeVisible();
    await expect(chip(page, '6. Qb3')).toBeVisible();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(hidden).toHaveCount(0);
    await expect(chip(page, '8... e6')).toHaveCount(0);
    // A click opens the rest, with 7...Bg4 folded in a "+1" badge.
    await more.click();
    await expect(folds.first()).toHaveAttribute('aria-expanded', 'true');
    await expect(hidden).toBeVisible();
    await expect(chip(page, '8. Qc1')).toBeVisible();
    await expect(chip(page, '8... e6')).toBeVisible();
    await expect(badge).toHaveText(format(t.moreLinesBadge, { count: '1' }));
    await expect(chip(page, '7... Bg4')).toHaveCount(0);
    // The badge opens its run; its Fold, the second, folds it.
    await badge.click();
    await expect(chip(page, '7... Bg4')).toBeVisible();
    await expect(chip(page, '8. Ngf3')).toBeVisible();
    await folds.nth(1).click();
    await expect(chip(page, '7... Bg4')).toHaveCount(0);
    // The first Fold shortens the sideline again.
    await folds.first().click();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(hidden).toHaveCount(0);
    // A step on from its last shown move goes into the rest, which opens by
    // itself, with no control to hide the current move.
    await chip(page, '6. Qb3').click();
    await expectBarSaysNone(page, ['6. Qb3']);
    await page
      .getByRole('button', { name: en.repertoires.nav.forward, exact: true })
      .click();
    await expect(hidden).toHaveAttribute('aria-current', 'true');
    await expect(hidden).toBeVisible();
    await expect(more).toHaveCount(0);
    await expect(folds).toHaveCount(0);
    await expectBarSaysNone(page, ['6... c4']);
    // Back on the main line, the sideline is shortened again.
    await chip(page, '3... e6').click();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(hidden).toHaveCount(0);
  },
);

/** The desktop sizes whose panel card must end level with the bar (R-265). */
const LEVEL_SIZES = [
  { width: 1280, height: 800 },
  { width: 1191, height: 945 },
] as const;

/** Within 2px: the card's bottom and the bar's (R-265). */
const LEVEL = 2;

/** The panel card's bottom is level with the bar's, at `size`. */
async function expectCardLevelWithBar(
  page: Page,
  size: { readonly width: number; readonly height: number },
): Promise<void> {
  await page.setViewportSize(size);
  await settle(page);
  const card = await boxOf(
    page.locator('main:has(cg-board) > div[aria-hidden="true"]'),
  );
  const bar = await boxOf(barOf(page));
  expect(Math.abs(card.bottom - bar.bottom)).toBeLessThanOrEqual(LEVEL);
}

/** The computed background colour of `locator`. */
const background = (locator: Locator): Promise<string> =>
  locator.evaluate((node) => getComputedStyle(node).backgroundColor);

/**
 * Learn variation is tonal, not filled as the current move is: Review is
 * the page's one filled action (R-264, R-275).
 */
async function expectOneFilledAction(page: Page): Promise<void> {
  const current = page.locator('[aria-current="true"]').first();
  const learn = learnVariation(page, en);
  await expect(learn).toBeVisible();
  expect(await background(learn)).not.toBe(await background(current));
}

/**
 * The bar holds Learn variation, then the steps (R-275): Learn variation
 * comes first in the DOM, and the bar has no other words.
 */
async function expectBarHoldsLearnAndSteps(page: Page): Promise<void> {
  const bar = barOf(page);
  const learn = bar.getByRole('link', {
    name: anyCount(en.training.variation.learn),
  });
  await expect(learn).toBeVisible();
  await expect(bar).toHaveText((await learn.textContent()) ?? '');
  const start = bar.getByRole('button', {
    name: en.repertoires.nav.start,
    exact: true,
  });
  const learnFirst = await learn.evaluate(
    (node, other) =>
      (node.compareDocumentPosition(other) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
      0,
    await start.elementHandle(),
  );
  expect(learnFirst).toBe(true);
}

test('#419, #425 R-265, R-266, R-275: on a desktop the bar holds Learn variation and the steps only, the card ends level with it, the title is 18px, Learn variation is not filled, and the page never scrolls', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'the bar and the card are the desktop layout');
  test.setTimeout(180_000);
  await page.setViewportSize(LEVEL_SIZES[0]);
  await dovydasWithLongVariation(page, request);
  const t = en.repertoires;
  // R-266: the title, 18px.
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS(
    'font-size',
    '18px',
  );
  // R-275: at the root, on a move and a step forward, the bar says no
  // move and no opening: Learn variation and the steps only.
  await expectBarHoldsLearnAndSteps(page);
  await chip(page, '1. b4').click();
  await expectBarHoldsLearnAndSteps(page);
  await page.getByRole('button', { name: t.nav.forward, exact: true }).click();
  await expect(chip(page, '1... f5')).toHaveAttribute('aria-current', 'true');
  await expectBarSaysNone(page, ['1. b4', '1... f5']);
  await expectBarHoldsLearnAndSteps(page);
  await expectOneFilledAction(page);
  // R-265: the card ends level with the bar; the page never scrolls.
  for (const size of LEVEL_SIZES) await expectCardLevelWithBar(page, size);
  for (const size of DESKTOPS) {
    await page.setViewportSize(size);
    await expectNoPageScroll(page);
  }
});
