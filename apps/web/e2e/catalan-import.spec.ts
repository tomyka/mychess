// D-M1-2 (docs/personas/2000plus.md): Dovydas imports his whole Catalan
// file, comments, an intro per variation and NAGs ($1, $14): nothing is
// skipped, the summary counts it, and the comments and NAG glyphs show on
// their moves. The file is the one
// apps/web/test/feature/persona-pgn-fixtures.test.ts proves imports whole.
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';
import { en, newOnboardedAccount, test } from './support/journey';
import {
  anyCount,
  chip,
  chooseVariationAt,
  expectSummary,
  plural,
  previewImport,
  variationHeading,
  variationLine,
} from './support/repertoires';

const CATALAN = 'Katalonų pradžia';

const PERSONA_CATALAN = fileURLToPath(
  new URL(
    '../../../packages/chess/src/pgn/fixtures/persona-katalonu.pgn',
    import.meta.url,
  ),
);

/** Its import's counts, proven with `importPgn` and `summarize`. */
const COUNTS = { variations: 5, lines: 8, transpositions: 0, moves: 269 };

/**
 * The first variation: its intro, 8.Qxc4 with its "!" ($1), the closing
 * "⩲" ($14) on 21...Ba8 and the comment on 18.e4.
 */
async function expectCatalanNotes(page: Page): Promise<void> {
  await chooseVariationAt(page, 0);
  await expect(
    page.getByText(
      'Open Catalan with 7.Qc2: White wins the c4 pawn back first.',
    ),
  ).toBeVisible();
  await expect(chip(page, '8. Qxc4!')).toBeVisible();
  await expect(chip(page, '21... Ba8 ⩲')).toBeVisible();
  await chip(page, `18. e4!, ${en.repertoires.moves.hasComment}`).click();
  await expect(
    page.getByText('Centras, kol juodieji nebaigė vystymosi.'),
  ).toBeVisible();
}

test('D-M1-2: Dovydas imports his whole Catalan: nothing skipped, the counts, its comments and NAGs', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const t = en.repertoires.import;
  await newOnboardedAccount(page, request, 'Dovydas Jankauskas');
  await page.goto('/repertoires/import');
  await previewImport(page, en, { file: PERSONA_CATALAN, side: 'white' });
  await expectSummary(page, en, COUNTS);
  await expect(
    page.getByText(plural(t.skippedNone, { count: COUNTS.variations }), {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: anyCount(t.skippedTitle) }),
  ).toHaveCount(0);
  await page.getByLabel(t.name, { exact: true }).fill(CATALAN);
  const started = Date.now();
  await page.getByRole('button', { name: t.confirm, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(CATALAN);
  test.info().annotations.push({
    type: 'D-M1-2',
    description: `imported in ${String(Date.now() - started)} ms`,
  });
  await expect(variationHeading(page)).toContainText(variationLine(en, 1, 5));
  await expectCatalanNotes(page);
});
