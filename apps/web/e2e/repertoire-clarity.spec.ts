// #419 (R-260 to R-266): the repertoire page made clearer. A first-level
// variation longer than six half-moves shows six and "... N more" (R-261),
// with a run nested in it folded to a "+N" badge (R-262); on a desktop the
// bar under the board names the current move and its opening (R-263), the
// panel card ends level with that bar (R-265), the title is 18px (R-266),
// and Learn today is the page's one filled action, Learn this line and
// chapter text links (R-264); the page never scrolls. Rokas's London
// (docs/personas/u1400.md) and Dovydas's long chapter
// (docs/personas/2000plus.md).
import {
  namedPositions,
  openingOnPath,
  type RepertoireGraph,
  type RepertoireMove,
} from '@mychess/chess';
import { expect, type Locator, type Page } from '@playwright/test';
import { fixture, importRepertoire } from './support/assignments';
import { en, format, newOnboardedAccount, test } from './support/journey';
import {
  boxOf,
  DESKTOPS,
  expectNoPageScroll,
  settle,
} from './support/page-layout';
import { anyCount, chip, plural, trainHere } from './support/repertoires';
import { bookOf } from './support/training';
import { dovydasWithLongChapter, longChapter } from './support/training-cast';

/**
 * Rokas's London with Black's 3...c5 (fixtures/londono-variantai.pgn): a
 * first-level variation of eleven half-moves, so it shows six and "... 5
 * more" (R-261), with 7...Bg4 8.Ngf3 nested in its hidden part (R-262).
 */
const LONDON = 'Londono sistema';
const LONDON_PGN = fixture('londono-variantai.pgn');
const london = bookOf(LONDON_PGN, 'white', LONDON);

/** The moves `sans` from `graph`'s first chapter's root. */
function pathAlong(
  graph: RepertoireGraph,
  sans: readonly string[],
): RepertoireMove[] {
  let key = graph.chapters[0]?.rootKey ?? '';
  return sans.map((san) => {
    const move = graph.moves.find((m) => m.from === key && m.san === san);
    if (move === undefined) throw new Error(`no ${san} at ${key}`);
    key = move.to;
    return move;
  });
}

/** What the desktop bar says of the opening at the end of `sans` (R-263). */
function openingText(graph: RepertoireGraph, sans: readonly string[]): string {
  const opening = openingOnPath(pathAlong(graph, sans), namedPositions(graph));
  if (opening === null) throw new Error(`${sans.join(' ')} names no opening`);
  return format(en.repertoires.bar.opening, {
    code: opening.code,
    name: opening.name,
  });
}

/** The bar under the board: the frame's cell that holds the steps. */
const barOf = (page: Page): Locator =>
  page.locator('main:has(cg-board) > div').filter({
    has: page.getByRole('button', {
      name: en.repertoires.nav.forward,
      exact: true,
    }),
  });

/** The bar's current move and opening: shown on a desktop, hidden below `lg`. */
async function expectBarSays(
  page: Page,
  isMobile: boolean,
  texts: readonly string[],
): Promise<void> {
  for (const text of texts) {
    const line = barOf(page).getByText(text, { exact: true });
    if (isMobile) await expect(line).toBeHidden();
    else await expect(line).toBeVisible();
  }
}

/** Along 3...c5 to 6.Qb3, its last shown move, then 6...c4, its first hidden one. */
const TO_QB3 = ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'c5', 'c3', 'Nc6', 'Nd2'];
const TO_C4 = [...TO_QB3, 'Qb6', 'Qb3', 'c4'];

test(
  '#419 R-261: a first-level variation over six half-moves shows six and "... N more", opens and folds on a click, and opens by itself while the current move is in it',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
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
    // The variation's first six half-moves, 3...c5 to 6.Qb3, then the rest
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
    // The first Fold shortens the variation again.
    await folds.first().click();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(hidden).toHaveCount(0);
    // A step on from its last shown move goes into the rest, which opens by
    // itself, with no control to hide the current move.
    await chip(page, '6. Qb3').click();
    await expectBarSays(page, isMobile, [
      '6. Qb3',
      openingText(london.graph, [...TO_QB3, 'Qb6', 'Qb3']),
    ]);
    await page
      .getByRole('button', { name: en.repertoires.nav.forward, exact: true })
      .click();
    await expect(hidden).toHaveAttribute('aria-current', 'true');
    await expect(hidden).toBeVisible();
    await expect(more).toHaveCount(0);
    await expect(folds).toHaveCount(0);
    await expectBarSays(page, isMobile, [
      '6... c4',
      openingText(london.graph, TO_C4),
    ]);
    // Back on the main line, the variation is shortened again.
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
 * Learn today is filled, as the current move is; Learn this line and
 * Learn this chapter are text links (R-264).
 */
async function expectOneFilledAction(page: Page): Promise<void> {
  const current = page.locator('[aria-current="true"]').first();
  const learn = page.getByRole('link', {
    name: anyCount(en.repertoires.summary.learnToday),
  });
  await expect(learn).toBeVisible();
  expect(await background(learn)).toBe(await background(current));
  const t = en.training.repertoire;
  for (const message of [t.learnThisLine, t.learnThisChapter]) {
    const link = trainHere(page, en).getByRole('link', {
      name: anyCount(message),
    });
    await expect(link).toBeVisible();
    expect(await background(link)).toBe('rgba(0, 0, 0, 0)');
  }
}

test('#419 R-263 to R-266: on a desktop the bar names the move and its opening, the card ends level with it, the title is 18px, Learn today is the one filled action, and the page never scrolls', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'the bar and the card are the desktop layout');
  test.setTimeout(180_000);
  await page.setViewportSize(LEVEL_SIZES[0]);
  await dovydasWithLongChapter(page, request);
  const t = en.repertoires;
  // R-266: the title, 18px.
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS(
    'font-size',
    '18px',
  );
  // R-263: at the root the bar has the steps alone; a move, then a step
  // forward, name the move and the opening of its position.
  const bar = barOf(page);
  await expect(bar.getByText('1. b4', { exact: true })).toHaveCount(0);
  await chip(page, '1. b4').click();
  await expectBarSays(page, false, [
    '1. b4',
    openingText(longChapter.graph, ['b4']),
  ]);
  await page.getByRole('button', { name: t.nav.forward, exact: true }).click();
  await expect(chip(page, '1... f5')).toHaveAttribute('aria-current', 'true');
  await expectBarSays(page, false, [
    '1... f5',
    openingText(longChapter.graph, ['b4', 'f5']),
  ]);
  await expectOneFilledAction(page);
  // R-265: the card ends level with the bar; the page never scrolls.
  for (const size of LEVEL_SIZES) await expectCardLevelWithBar(page, size);
  for (const size of DESKTOPS) {
    await page.setViewportSize(size);
    await expectNoPageScroll(page);
  }
  // Back to the start: the bar names no move.
  await page.setViewportSize(LEVEL_SIZES[0]);
  await page.getByRole('button', { name: t.nav.start, exact: true }).click();
  await expect(bar.getByText('1... f5', { exact: true })).toHaveCount(0);
  await expect(bar.getByText('1. b4', { exact: true })).toHaveCount(0);
});
