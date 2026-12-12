// D-M1-7 (docs/personas/2000plus.md): a repertoire has one answer per
// position (R-54), so Dovydas keeps his second answers in repertoires of
// their own: the 8.a4 Catalan beside the 8.Qxc4 one, and 6...Ng4 beside the
// coach's two Najdorfs (6...e5 and 6...e6, both assigned to him). Each
// imports whole; the 8.a4 line added to the first Catalan is refused as a
// second answer. Each review asks its own repertoire's move and shows the
// two-answers notice naming the others; nothing is blocked. The reviews are
// seeded due in the database (support/training-db.ts), as the suite has no
// clock to move.
import { expect, type BrowserContext, type Page } from '@playwright/test';
import {
  DOVYDAS,
  coachReady,
  linkedPlayer,
  type Cast,
} from './support/assignment-people';
import { assignTo, fixture, importRepertoire } from './support/assignments';
import { createInvite } from './support/coaching';
import { en, format, test } from './support/journey';
import {
  openRepertoireOptions,
  plural,
  previewImport,
} from './support/repertoires';
import { seedDue } from './support/training-db';
import {
  answer,
  bookOf,
  doneHeading,
  keyAfter,
  nextButton,
  type Drill,
} from './support/training';
import { trainLink } from './support/training-cast';

const CATALAN = 'Katalonų pradžia';
const CATALAN_A4 = 'Katalonų pradžia: 8.a4 sistema';
const NAJDORF = 'Naidorfo variantas';
const NAJDORF_E6 = 'Naidorfo variantas: 6.Be3 e6';
const NAJDORF_NG4 = 'Naidorfo variantas: 6.Be3 Ng4';

const CATALAN_PGN = fixture('katalonu.pgn');
const CATALAN_A4_PGN = fixture('katalonu-a4.pgn');
const NAJDORF_PGN = fixture('naidorfas.pgn');
const NAJDORF_E6_PGN = fixture('naidorfas-e6.pgn');
const NAJDORF_NG4_PGN = fixture('naidorfas-ng4.pgn');

// Each must import whole (bookOf fails on a skip): proven with @mychess/chess.
const catalan = bookOf(CATALAN_PGN, 'white', CATALAN);
const catalanA4 = bookOf(CATALAN_A4_PGN, 'white', CATALAN_A4);
const najdorfNg4 = bookOf(NAJDORF_NG4_PGN, 'black', NAJDORF_NG4);

/** The Open Catalan up to 7...a6, where the two Catalans part. */
const TO_A6 = 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6'.split(' ');
/** The Najdorf up to 6.Be3, where the three Najdorfs part. */
const TO_BE3 = 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3'.split(' ');

/**
 * Imports `file` as a new repertoire `name`, the preview saying all its
 * `games` are valid: none skipped.
 */
async function importWhole(
  page: Page,
  {
    file,
    side,
    name,
    games,
  }: { file: string; side: 'white' | 'black'; name: string; games: number },
): Promise<void> {
  const t = en.repertoires.import;
  await page.goto('/repertoires/import');
  await previewImport(page, en, { file, side });
  await expect(
    page.getByText(plural(t.skippedNone, { count: games }), { exact: true }),
  ).toBeVisible();
  await page.getByLabel(t.name, { exact: true }).fill(name);
  await page.getByRole('button', { name: t.confirm, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
}

/**
 * The 8.a4 line added to "Katalonų pradžia" adds nothing: 8.a4 is a second
 * answer to 7...a6 there (R-115), and the repertoire is not touched.
 */
async function secondCatalanRefused(page: Page): Promise<void> {
  const t = en.repertoires;
  await page.goto('/repertoires');
  await page.getByRole('link', { name: CATALAN, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(CATALAN);
  await openRepertoireOptions(page, en);
  await page
    .getByRole('link', { name: t.manage.importInto, exact: true })
    .click();
  await previewImport(page, en, { file: CATALAN_A4_PGN });
  await expect(
    page.getByText(
      format(t.import.skippedMove, {
        game: '1',
        reason: en.pgn.secondAnswer,
        move: '8. a4',
      }),
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: t.import.confirm, exact: true }),
  ).toBeDisabled();
}

/** The notice's sentence for another repertoire `name` playing `move`. */
const otherAnswer = (page: Page, name: string, move: string) =>
  page.getByText(format(en.training.twoAnswers.other, { name, move }), {
    exact: true,
  });

/**
 * From the repertoire `name`'s page, Review 1: the drill asks `san`; once
 * answered, the notice names each of `others` with its move, and Next ends
 * the session (nothing is blocked).
 */
async function reviewAt(
  drill: Drill,
  {
    name,
    san,
    others,
  }: {
    name: string;
    san: string;
    others: readonly (readonly [string, string])[];
  },
): Promise<void> {
  const { page } = drill;
  await page.goto('/repertoires');
  await page.getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  await trainLink(page, en, 'review', 1).click();
  expect((await answer(drill)).move.san).toBe(san);
  for (const [other, move] of others)
    await expect(otherAnswer(page, other, move)).toBeVisible();
  await nextButton(drill).click();
  await expect(doneHeading(page, en)).toBeVisible();
}

/** The coach's two Najdorfs, each assigned to Dovydas. */
async function coachAssignsNajdorfs(coach: Page): Promise<void> {
  for (const [file, name] of [
    [NAJDORF_PGN, NAJDORF],
    [NAJDORF_E6_PGN, NAJDORF_E6],
  ] as const) {
    await importRepertoire(coach, en, { file, side: 'black', name });
    await assignTo(coach, en, { target: DOVYDAS });
  }
}

/** Dovydas's two Catalans and his 6...Ng4 Najdorf, each imported whole. */
async function dovydasImports(page: Page): Promise<void> {
  for (const [file, side, name, games] of [
    [CATALAN_PGN, 'white', CATALAN, 4],
    [CATALAN_A4_PGN, 'white', CATALAN_A4, 1],
    [NAJDORF_NG4_PGN, 'black', NAJDORF_NG4, 1],
  ] as const)
    await importWhole(page, { file, side, name, games });
}

test('D-M1-7: Dovydas keeps his second answers in their own repertoires; each review asks its own move and names the other answers', async ({
  page: coach,
  request,
  browser,
  isMobile,
}) => {
  test.setTimeout(300_000);
  const devices: BrowserContext[] = [];
  const cast: Cast = { messages: en, browser, request, devices };
  try {
    await coachReady(coach, cast);
    const dovydas = await linkedPlayer(cast, {
      link: await createInvite(coach, en),
      name: DOVYDAS,
    });
    await coachAssignsNajdorfs(coach);
    const { page } = dovydas;
    await dovydasImports(page);
    await secondCatalanRefused(page);

    await seedDue(dovydas.email, [
      keyAfter(catalan, TO_A6, 'Qxc4'),
      keyAfter(catalanA4, TO_A6, 'a4'),
      keyAfter(najdorfNg4, TO_BE3, 'Ng4'),
    ]);
    const drill: Drill = {
      page,
      messages: en,
      books: [catalan, catalanA4, najdorfNg4],
      isMobile,
    };
    await reviewAt(drill, {
      name: CATALAN,
      san: 'Qxc4',
      others: [[CATALAN_A4, 'a4']],
    });
    await reviewAt(drill, {
      name: CATALAN_A4,
      san: 'a4',
      others: [[CATALAN, 'Qxc4']],
    });
    await reviewAt(drill, {
      name: NAJDORF_NG4,
      san: 'Ng4',
      others: [
        [NAJDORF, 'e5'],
        [NAJDORF_E6, 'e6'],
      ],
    });
  } finally {
    for (const device of devices) await device.close();
  }
});
