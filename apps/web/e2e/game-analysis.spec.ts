import { expect } from '@playwright/test';
import { readGames } from '@mychess/chess';
import { PLAYER, SCHOLARS_MATE, pgnOf } from './support/games-fixture';
import { addGames, expectCounts, rowAgainst } from './support/games-page';
import { en, format, newOnboardedAccount, test } from './support/journey';
import { openTab } from './support/nav';

// Analyse on a game of My games (#469, R-286 to R-288, docs/personas/u1400.md):
// Rokas runs the real Stockfish in his browser over a short game and finds
// the blunder, the better move, the evaluation graph and each side's
// accuracy. Nothing is faked: the vendored engine files are served as the
// production build serves them.

const t = en.games.game;
const ENGINE_DIR = '/engine/stockfish-19.0.1';

/** Escapes `text` for use inside a regular expression. */
const literal = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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
    await page.getByRole('link', { name: en.games.add, exact: true }).click();
    await addGames(page, { paste: pgnOf(SCHOLARS_MATE) }, 'white');
    await expectCounts(page, { added: 1, duplicates: 0 });
    await openTab(page, en, 'games');
    await rowAgainst(page, SCHOLARS_MATE.black).click();
    await expect(page.getByText(t.downloadNote, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: t.analyse, exact: true }).click();
    // No check for Stop here: 7 positions can finish before it is seen;
    // Stop and Continue are covered by the component tests.

    // The real engine: 7 positions, a few seconds each on a CI runner.
    const summary = page.getByRole('region', {
      name: t.summary.title,
      exact: true,
    });
    await expect(summary).toBeVisible({ timeout: 150_000 });
    const accuracy = new RegExp(
      literal(t.summary.accuracy).replace(literal('{accuracy}'), '\\d+'),
    );
    for (const side of [en.games.filters.white, en.games.filters.black]) {
      await expect(
        summary.getByRole('group', { name: side, exact: true }),
      ).toContainText(accuracy);
    }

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

    // The credit names the engine and its licence, both served.
    for (const name of ['Stockfish', 'GPLv3']) {
      const link = page.getByRole('link', { name: new RegExp(`^${name}`) });
      await expect(link).toBeVisible();
      const href = await link.getAttribute('href');
      expect(href).toMatch(new RegExp(`^${literal(ENGINE_DIR)}/`));
      const response = await request.get(href ?? '');
      expect(response.status(), name).toBe(200);
    }
  },
);
