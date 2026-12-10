import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { readGames } from '@mychess/chess';
import { PLAYER, SCHOLARS_MATE, pgnOf } from './support/games-fixture';
import {
  addGames,
  expectCounts,
  openAddSheet,
  rowAgainst,
} from './support/games-page';
import { en, format, newOnboardedAccount, test } from './support/journey';
import { openTab } from './support/nav';

// Analyse on a game of My games (#469, #473, R-286 to R-291, docs/personas/u1400.md):
// Rokas runs the real Stockfish in his browser over a short game and finds
// the blunder, the better move, the evaluation graph and each side's
// accuracy. Nothing is faked: the vendored engine files are served as the
// production build serves them.
// The finished analysis is saved with the game; reopening shows it at once.

const t = en.games.game;
const ENGINE_DIR = '/engine/stockfish-19.0.1';

/** Escapes `text` for use inside a regular expression. */
const literal = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The summary's accuracy line, with any number. */
const ACCURACY = new RegExp(
  literal(t.summary.accuracy).replace(literal('{accuracy}'), '\\d+'),
);

/** The page's links that fetch the engine's files ahead. */
const enginePrefetch = (page: Page): Locator =>
  page.locator('link[rel="prefetch"][href^="/engine/"]');

/** The summary gives each side's accuracy. */
async function expectBothAccuracies(summary: Locator): Promise<void> {
  for (const side of [en.games.filters.white, en.games.filters.black]) {
    await expect(
      summary.getByRole('group', { name: side, exact: true }),
    ).toContainText(ACCURACY);
  }
}

/** The credit names the engine and its licence, both served. */
async function expectCreditServed(
  page: Page,
  request: APIRequestContext,
): Promise<void> {
  for (const name of ['Stockfish', 'GPLv3']) {
    const link = page.getByRole('link', { name: new RegExp(`^${name}`) });
    await expect(link).toBeVisible();
    const href = await link.getAttribute('href');
    expect(href).toMatch(new RegExp(`^${literal(ENGINE_DIR)}/`));
    const response = await request.get(href ?? '');
    expect(response.status(), name).toBe(200);
  }
}

/** Reopened: the saved analysis is there at once, with nothing to run. */
async function expectShownAtOnce(page: Page, summary: Locator): Promise<void> {
  await page.reload();
  await expect(summary).toBeVisible();
  await expectBothAccuracies(summary);
  await expect(
    page.getByRole('list', { name: t.moves, exact: true }),
  ).toContainText('Nf6??');
  await expect(
    page.getByRole('switch', { name: t.engine, exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText(t.downloadNote, { exact: true })).toHaveCount(0);
  await expect(enginePrefetch(page)).toHaveCount(0);
}

test('the analysis game is legal and read whole', () => {
  const read = readGames(pgnOf(SCHOLARS_MATE));
  if (!read.ok) throw new Error(read.refusal.reason);
  expect(read.value.skipped).toEqual([]);
});

test('the engine is served as WebAssembly', async ({ request }) => {
  const wasm = await request.get(`${ENGINE_DIR}/stockfish-19-lite-single.wasm`);
  expect(wasm.status()).toBe(200);
  expect(wasm.headers()['content-type']).toBe('application/wasm');
});

test('only the engine binaries are cached for good', async ({ request }) => {
  const cacheControl = async (path: string): Promise<string> =>
    (await request.get(path)).headers()['cache-control'] ?? '';
  for (const binary of [
    'stockfish-19-lite-single.wasm',
    'stockfish-19-lite-single.js',
  ])
    expect(await cacheControl(`${ENGINE_DIR}/${binary}`), binary).toContain(
      'immutable',
    );
  for (const other of [`${ENGINE_DIR}/Copying.txt`, '/engine/nope'])
    expect(await cacheControl(other), other).not.toContain('immutable');
});

test(
  'U1: Rokas analyses a short game and sees the blunder, the better move and the accuracy',
  { tag: '@mobile' },
  async ({ page, request }) => {
    test.setTimeout(180_000);
    await newOnboardedAccount(page, request, PLAYER);
    await openTab(page, en, 'games');
    const sheet = await openAddSheet(page);
    await sheet
      .getByRole('link', { name: en.games.addSheet.paste, exact: true })
      .click();
    await addGames(page, { paste: pgnOf(SCHOLARS_MATE) }, 'white');
    await expectCounts(page, { added: 1, duplicates: 0 });
    await openTab(page, en, 'games');
    await rowAgainst(page, SCHOLARS_MATE.black).click();
    await expect(page.getByText(t.downloadNote, { exact: true })).toBeVisible();
    // Not analysed yet: the engine's files are fetched ahead.
    await expect(enginePrefetch(page)).toHaveCount(2);
    // The save is the only server action after Analyse (R-289).
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.request().headers()['next-action'] !== undefined,
    );
    // The bar waits, half filled, until the engine answers for this position.
    await expect(page.getByTestId('advantage-bar')).toHaveAttribute(
      'aria-busy',
      'true',
    );
    await page.getByRole('switch', { name: t.engine, exact: true }).click();
    await expect(page.getByTestId('advantage-bar')).toHaveAttribute(
      'aria-busy',
      'false',
      { timeout: 60_000 },
    );
    // No check for Stop here: 7 positions can finish before it is seen;
    // Stop and Continue are covered by the component tests.

    // The real engine: 7 positions in four parallel parts (R-290), a few
    // seconds on a CI runner; the timeout keeps slice 1's margin.
    const summary = page.getByRole('region', {
      name: t.summary.title,
      exact: true,
    });
    await expect(summary).toBeVisible({ timeout: 150_000 });
    await saved; // answered, so the reload below finds it; a refused save is also a 200, the reload is the proof
    await expectBothAccuracies(summary);

    // 3... Nf6?? walks into mate: the list marks it, its name says so.
    const moves = page.getByRole('list', { name: t.moves, exact: true });
    await expect(moves).toContainText('Nf6??');
    await expect(
      moves.getByRole('button', {
        name: new RegExp(`^Nf6, ${literal(t.label.blunder)}, `),
      }),
    ).toBeVisible();
    await expect(page.getByRole('img', { name: t.graph })).toBeVisible();

    // On the position before it, the better move is named.
    await moves.getByRole('button', { name: /^3\. Bc4(,|$)/ }).click();
    const [before] = t.best.split('{best}');
    const bestLine = format(before ?? '', {
      move: '3... Nf6',
      label: t.label.blunder,
    });
    await expect(
      page.getByText(new RegExp(`^${literal(bestLine)}3\\.\\.\\. `)),
    ).toBeVisible();

    await expectCreditServed(page, request);
    await expectShownAtOnce(page, summary);
  },
);
