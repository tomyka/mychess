// S3 journeys (plan Task 21): U1-M1-5 (own part), G-M1-2, G-M1-6, adding
// to an existing repertoire (R-101, R-115, R-117), the keyboard, and
// another account's repertoire. Adapted to what was built: the first move
// makes the first variation (R-111), an empty note is one "My note" button
// and a one-variation list starts closed (R-116), the edit mode is "Edit"
// (R-118).
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';
import { ecoName } from '@mychess/chess';
import { playOnBoard, pressSquare, type BoardHand } from './support/board';
import {
  en,
  format,
  newDevice,
  newOnboardedAccount,
  test,
  type Messages,
} from './support/journey';
import {
  arrowText,
  variationLine,
  chip,
  chooseVariation,
  chooseVariationAt,
  createRepertoire,
  variationHeading,
  distinctTitle,
  expectSummary,
  openRepertoireOptions,
  openRepertoires,
  plural,
  previewImport,
  typeMove,
} from './support/repertoires';

const fixture = (name: string): string =>
  fileURLToPath(new URL(`fixtures/${name}`, import.meta.url));

/** Gabija's six Taimanov lines and a seventh game with an illegal move. */
const TAIMANOV = fixture('taimanov.pgn');
/** Two new lines for the Taimanov and one it already has (R-117). */
const TAIMANOV_MORE = fixture('taimanov-more.pgn');
/** A second answer and a line the Taimanov already has: nothing to add (R-115). */
const TAIMANOV_NOTHING = fixture('taimanov-nothing.pgn');

/** The Taimanov import's counts, proven with `importPgn` and `summarize`. */
const TAIMANOV_COUNTS = {
  variations: 6,
  lines: 8,
  transpositions: 1,
  moves: 107,
};

/** What taimanov-more.pgn holds on its own (`importPgn`, `summarize`). */
const TAIMANOV_MORE_COUNTS = {
  variations: 3,
  lines: 3,
  transpositions: 0,
  moves: 18,
};

// Two variations each share these opening names, so each title carries its
// ECO code and the move it parts at (R-158), proven with `importPgn` and
// `variationDistinctions`: 6.Be3 and 3.Nc3 (B48), 6.Be2 and 6.g3 (B47).
const TAIMANOV_B48 = distinctTitle(en, {
  name: ecoName('B48'),
  eco: 'B48',
  move: '6. Be3',
});
const TAIMANOV_B47 = distinctTitle(en, {
  name: ecoName('B47'),
  eco: 'B47',
  move: '6. Be2',
});

/** The Taimanov's intro, comments and arrow show on their moves. */
async function expectTaimanovNotes(page: Page): Promise<void> {
  const t = en.repertoires;
  await chooseVariation(page, TAIMANOV_B48);
  await expect(
    page.getByText(
      'Taimanovo variantas: juodieji stato Qc7 ir a6, o žirgą laiko c6.',
    ),
  ).toBeVisible();
  await chip(page, `9... Ne5, ${t.moves.hasComment}`).click();
  await expect(page.getByText('Juodieji spaudžia c4 langelį.')).toBeVisible();
  // The Bastrikov (B47) variation of 6.Be2, not its 6.g3 namesake.
  await chooseVariation(page, TAIMANOV_B47);
  await chip(page, `8... Bb4, ${t.moves.hasComment}`).click();
  await expect(page.getByText('jei 9.Na4, tai Be7')).toBeVisible();
  await chip(page, '9... Be7').click();
  await expect(
    page.getByText(arrowText(en, { from: 'b4', to: 'e7' })),
  ).toBeAttached();
}

/** Imports `file` as a new Black repertoire `name`; returns its page URL. */
async function importAsNew(
  page: Page,
  file: string,
  name: string,
): Promise<string> {
  const t = en.repertoires.import;
  await page.goto('/repertoires/import');
  await previewImport(page, en, { file, side: 'black' });
  await expectSummary(page, en, TAIMANOV_COUNTS);
  await expect(page.getByRole('radio', { name: t.targetNew })).toBeChecked();
  await page.getByLabel(t.name, { exact: true }).fill(name);
  await page.getByRole('button', { name: t.confirm, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  return page.url();
}

// Rokas's two London lines after 1.d4 d5 2.Bf4 and after 1.d4
// (docs/personas/u1400.md), typed move by move.
const LONDON_D5 = [
  ...['Nf6', 'e3', 'e6', 'Nf3', 'c5', 'c3'],
  ...['Nc6', 'Nbd2', 'Bd6', 'Bg3', 'O-O', 'Bd3'],
];
const LONDON_KID = [
  ...['Nf6', 'Bf4', 'g6', 'e3', 'Bg7', 'Nf3', 'O-O'],
  ...['Be2', 'd6', 'h3', 'c5', 'c3', 'Nc6', 'O-O'],
];

/** On 2.Bf4 in the builder: the comment, then a green arrow in draw mode. */
async function commentAndArrow(
  hand: BoardHand,
  messages: Messages,
  comment: string,
): Promise<void> {
  const { page } = hand;
  const t = messages.repertoires;
  await page
    .getByRole('textbox', { name: t.builder.commentLabel, exact: true })
    .fill(comment);
  await page.getByRole('button', { name: t.builder.commentSave }).click();
  await expect(page.getByText(t.builder.commentSaved)).toBeVisible();
  await page.getByRole('button', { name: t.builder.draw }).click();
  await page.getByRole('button', { name: t.colors.G }).click();
  // Chessground reports a press a timer later, so two presses faster than
  // a render both find no first square (#309); a person sees it first.
  await pressSquare(hand, 'c1');
  await expect(
    page.getByText(format(t.builder.drawFrom, { square: 'c1' })),
  ).toBeAttached();
  await pressSquare(hand, 'f4');
  await expect(
    page.getByText(arrowText(messages, { from: 'c1', to: 'f4' })),
  ).toBeAttached();
  await page.getByRole('button', { name: t.builder.drawDone }).click();
}

/** Builds both London lines: the first moves on the board, the rest typed. */
async function buildLondon(
  hand: BoardHand,
  messages: Messages,
  comment: string,
): Promise<void> {
  const { page } = hand;
  const t = messages.repertoires;
  await expect(page.getByText(t.builder.playFirst)).toBeVisible();
  // R-111: the first move played makes the first variation, in one step.
  await playOnBoard(hand, 'd2', 'd4');
  await expect(chip(page, '1. d4')).toBeVisible();
  await expect(variationHeading(page)).toContainText(
    variationLine(messages, 1, 1),
  );
  await playOnBoard(hand, 'd7', 'd5');
  await expect(chip(page, '1... d5')).toBeVisible();
  await playOnBoard(hand, 'c1', 'f4');
  await expect(chip(page, '2. Bf4')).toHaveAttribute('aria-current', 'true');
  await commentAndArrow(hand, messages, comment);
  for (const san of LONDON_D5) await typeMove(page, messages, san);
  // Back to 1.d4, then the King's Indian line.
  await chip(page, '1. d4').click();
  for (const san of LONDON_KID) await typeMove(page, messages, san);
}

/** After a reload: both lines, the comment, the arrow; a note is added. */
async function checkLondon(
  page: Page,
  messages: Messages,
  comment: string,
): Promise<void> {
  const t = messages.repertoires;
  await page.reload();
  // The page opens on the variation list (R-275); the London is one variation.
  await chooseVariationAt(page, 0);
  await expect(chip(page, '8. Bd3')).toBeVisible();
  // R-261: the 1...Nf6 line shows its first six half-moves, its other
  // eight behind "... 8 more".
  await expect(chip(page, '8. O-O')).toHaveCount(0);
  await page
    .getByRole('button', {
      name: plural(t.moves.moreMoves, { count: 8 }),
      exact: true,
    })
    .click();
  await expect(chip(page, '8. O-O')).toBeVisible();
  // The open variation's heading, under All variations (R-275).
  await expect(variationHeading(page)).toContainText(
    variationLine(messages, 1, 1),
  );
  await chip(page, `2. Bf4, ${t.moves.hasComment}`).click();
  await expect(page.getByText(comment)).toBeVisible();
  await expect(
    page.getByText(arrowText(messages, { from: 'c1', to: 'f4' })),
  ).toBeAttached();
  // R-116: an empty note is one "My note" button that opens the field.
  await page.getByRole('button', { name: t.note.label }).click();
  const note = page.getByRole('textbox', { name: t.note.label, exact: true });
  await expect(note).toBeFocused();
  await note.fill('Bf4 anksti.');
  await page.getByRole('button', { name: t.note.save }).click();
  await expect(page.getByText(t.note.saved)).toBeVisible();
}

test(
  'U1-M1-5 (own part): Rokas builds the London on the board, with a comment and an arrow',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    test.setTimeout(180_000);
    await newOnboardedAccount(page, request, 'Rokas Petrauskas');
    await openRepertoires(page, en);
    await createRepertoire(page, en, { name: 'London System', side: 'white' });
    const comment = 'The bishop goes out first.';
    await buildLondon({ page, isMobile }, en, comment);
    await checkLondon(page, en, comment);
    const t = en.repertoires;
    await page
      .getByRole('link', {
        name: format(en.nav.back, { parent: en.nav.repertoires }),
      })
      .click();
    await expect(page).toHaveURL(/\/repertoires$/);
    await expect(
      page.getByText(plural(t.list.meta, { variations: 1, moves: 29 })),
    ).toBeVisible();
  },
);

test('G-M1-2, G-M1-6: Gabija imports the Taimanov, and its PGN download re-imports to the same tree', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const t = en.repertoires;
  await newOnboardedAccount(page, request, 'Gabija Navickaitė');
  await openRepertoires(page, en);
  await page.getByRole('link', { name: t.list.import }).click();
  await previewImport(page, en, { file: TAIMANOV, side: 'black' });
  await expectSummary(page, en, TAIMANOV_COUNTS);
  // R-64: the broken game is listed with its number and reason.
  await expect(
    page.getByRole('heading', {
      name: format(t.import.skippedTitle, { count: '1' }),
    }),
  ).toBeVisible();
  await expect(
    page.getByText(
      format(t.import.skippedMove, {
        game: '7',
        reason: en.pgn.illegalMove,
        move: 'Bxh7',
      }),
    ),
  ).toBeVisible();
  // The games' Event tags differ, so the name is the file's, without .pgn.
  await expect(page.getByLabel(t.import.name, { exact: true })).toHaveValue(
    'taimanov',
  );
  await page.getByLabel(t.import.name, { exact: true }).fill('Taimanovas');
  await page
    .getByRole('button', { name: t.import.confirm, exact: true })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Taimanovas',
  );
  await expect(variationHeading(page)).toContainText(variationLine(en, 1, 6));
  await expectTaimanovNotes(page);

  // G-M1-6: the download, on the Repertoire screen (R-226), re-imports to
  // the same tree, comments included.
  await openRepertoireOptions(page, en);
  const downloading = page.waitForEvent('download');
  await page
    .getByRole('link', { name: t.manage.download, exact: true })
    .click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.pgn$/);
  const path = await download.path();
  expect(await readFile(path, 'utf8')).toContain('jei 9.Na4, tai Be7');
  await importAsNew(page, path, 'Taimanovas (kopija)');
  await expectTaimanovNotes(page);
});

test('R-101, R-115, R-117: a PGN is added to an existing repertoire only where it adds a move', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const t = en.repertoires;
  await newOnboardedAccount(page, request, 'Gabija Navickaitė');
  const url = await importAsNew(page, TAIMANOV, 'Taimanovas');

  // Nothing to add: refused, and the repertoire is not touched (R-115).
  // Add from PGN is on the Repertoire screen (R-226).
  const addFromPgn = page.getByRole('link', {
    name: t.manage.importInto,
    exact: true,
  });
  await openRepertoireOptions(page, en);
  await addFromPgn.click();
  await previewImport(page, en, { file: TAIMANOV_NOTHING });
  await expect(page.getByText(en.pgn.nothingToAdd)).toBeVisible();
  await expect(
    page.getByRole('button', { name: t.import.confirm, exact: true }),
  ).toBeDisabled();

  // Two new lines and one it has: two variations after the six (R-117).
  await page.goto(url);
  await openRepertoireOptions(page, en);
  await addFromPgn.click();
  await previewImport(page, en, { file: TAIMANOV_MORE });
  // Step 2 reads what the file holds, as for a new repertoire.
  await expectSummary(page, en, TAIMANOV_MORE_COUNTS);
  // Its variation list is only what the merge adds (sign-off #381 part 4).
  await expect(
    page
      .getByRole('list', { name: t.import.variationsAdded, exact: true })
      .getByRole('listitem'),
  ).toHaveCount(2);
  await expect(
    page.getByRole('heading', { name: t.import.variationsTitle, exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText(
      plural(t.import.added, {
        variations: 2,
        moves: 12,
        name: 'Taimanovas',
      }),
    ),
  ).toBeVisible();
  await page
    .getByRole('button', { name: t.import.confirm, exact: true })
    .click();
  // The repertoire opens on the first variation the import added.
  await expect(variationHeading(page)).toContainText(variationLine(en, 7, 8));
  await page
    .getByRole('link', {
      name: format(en.nav.back, { parent: en.nav.repertoires }),
    })
    .click();
  await expect(
    page.getByText(plural(t.list.meta, { variations: 8, moves: 119 })),
  ).toBeVisible();
});

test('the board takes a move from the keyboard in builder mode', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'a phone has no arrow keys');
  await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  await openRepertoires(page, en);
  await createRepertoire(page, en, { name: 'Klaviatūra', side: 'white' });
  // The top bar is Edit, then More; Tab from Edit passes More and lands on
  // the board: one tab stop for the board.
  await page.getByRole('switch', { name: en.repertoires.mode.build }).focus();
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: en.repertoires.more, exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('application')).toBeFocused();
  // The cursor starts on a1: to d2, pick up; to d4, drop.
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowUp'])
    await page.keyboard.press(key);
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(chip(page, '1. d4')).toHaveAttribute('aria-current', 'true');
  await page.reload();
  await chooseVariationAt(page, 0);
  await expect(chip(page, '1. d4')).toBeVisible();
});

test('another account’s repertoire and its download are not found', async ({
  page,
  request,
  browser,
}) => {
  await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  await openRepertoires(page, en);
  await createRepertoire(page, en, { name: 'Londono sistema', side: 'white' });
  const id = /\/repertoires\/([0-9a-f-]{36})/.exec(page.url())?.[1];
  if (id === undefined) throw new Error('no repertoire id in the URL');

  const other = await newDevice(browser);
  try {
    const stranger = await other.newPage();
    await newOnboardedAccount(stranger, request, 'Dovydas');
    // Its layout decides before the page streams, so it is a real 404 (#331).
    const opened = await stranger.goto(`/repertoires/${id}`);
    expect(opened?.status()).toBe(404);
    await expect(stranger.getByText(en.repertoire.notFound)).toBeVisible();
    await expect(stranger.getByText('Londono sistema')).toHaveCount(0);
    const exported = await other.request.get(`/api/repertoires/${id}/export`);
    expect(exported.status()).toBe(404);
  } finally {
    await other.close();
  }
});

/** A one-game PGN whose players name nobody. */
const NAMELESS =
  '[Event "?"]\n[White "?"]\n[Black "?"]\n\n1. e4 c6 2. d4 d5 *\n';

test('R-209, decision 8: pasted PGN imports; the side is the one its players name the account on, else White', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const t = en.repertoires;
  // The coach's Caro-Kann names him as Black in every game.
  await newOnboardedAccount(page, request, 'Rimantas Vaitkus');
  const caroKann = await readFile(fixture('karo-kan.pgn'), 'utf8');
  const paste = page.getByLabel(t.import.paste, { exact: true });
  const radio = (side: 'white' | 'black') =>
    page.getByRole('radio', { name: t.create[side] });
  // Typed before the page hydrates, the text is lost: load it again.
  await expect(async () => {
    await page.goto('/repertoires/import');
    await paste.fill(caroKann);
    await expect(radio('black')).toBeChecked({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  // Players naming nobody: back to White.
  await paste.fill(NAMELESS);
  await expect(radio('white')).toBeChecked();
  await paste.fill(caroKann);
  await expect(radio('black')).toBeChecked();
  await page.getByRole('button', { name: t.import.preview }).click();
  await expect(
    page.getByRole('heading', { name: t.import.summaryTitle }),
  ).toBeVisible();
  await expect(
    page.getByText(
      // After the step's number, which is in the same line.
      format(t.import.chosen, { name: t.import.pasted, side: t.create.black }),
    ),
  ).toBeVisible();
  await page.getByLabel(t.import.name, { exact: true }).fill('Karo-Kan');
  await page
    .getByRole('button', { name: t.import.confirm, exact: true })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Karo-Kan');
  await expect(variationHeading(page)).toContainText(variationLine(en, 1, 5));
});
