// Repertoire steps for the E2E journeys: My repertoires, the repertoire
// page's variation list and move list, and the import flow.
import { stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import { openMoveField } from './board';
import { en, format, LOCALE, type Messages } from './journey';
import { openTab } from './nav';

/**
 * A catalogue message with ICU `plural`s (and plain placeholders), as the
 * app renders it.
 */
export function plural(
  message: string,
  values: Readonly<Record<string, number | string>>,
): string {
  const rules = new Intl.PluralRules(LOCALE);
  const text = message.replace(
    /\{(\w+), plural, ((?:[=\w]+ \{[^{}]*\}\s*)+)\}/g,
    (_whole, name: string, branches: string) => {
      const count = Number(values[name]);
      const options = new Map(
        [...branches.matchAll(/([=\w]+) \{([^{}]*)\}/g)].map(
          (match) => [match[1] ?? '', match[2] ?? ''] as const,
        ),
      );
      const branch =
        options.get(`=${String(count)}`) ??
        options.get(rules.select(count)) ??
        options.get('other') ??
        '';
      return branch.replace('#', String(count));
    },
  );
  return format(
    text,
    Object.fromEntries(
      Object.entries(values).map(([key, value]) => [key, String(value)]),
    ),
  );
}

/**
 * A catalogue message with any count, as a whole-text pattern: both its
 * `one` and `other` branches with the number free (a message without a
 * plural matches only itself).
 */
export function anyCount(message: string): RegExp {
  const branches = [1, 2].map((count) =>
    plural(message, { count })
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(String(count), '\\d+'),
  );
  return new RegExp(`^(?:${branches.join('|')})$`);
}

/** The desktop layout's least width, Tailwind's `lg`. */
const LG = 1024;

/**
 * The repertoire page's notice that today's variations are used, its
 * variations a day being `count` (decision 11, R-269), and its link to the
 * setting: the full sentence on a phone,
 * one short line with "Change" on a desktop (R-256).
 */
export function limitNotice(
  page: Page,
  messages: Messages,
  count: number,
): { readonly text: Locator; readonly settings: Locator } {
  const wide = (page.viewportSize()?.width ?? 0) >= LG;
  const [sentence, link] = wide
    ? [
        messages.repertoires.summary.limitDone,
        messages.repertoires.summary.limitChange,
      ]
    : [
        messages.training.repertoire.limitReached,
        messages.training.repertoire.limitSettings,
      ];
  return {
    text: page.getByText(plural(sentence, { count })),
    settings: page.getByRole('link', { name: link, exact: true }),
  };
}

/** A My repertoires section, "Needs you today" or "Up to date" (R-242). */
export const listSection = (page: Page, title: string): Locator =>
  page.getByRole('region', { name: title, exact: true });

/**
 * The repertoire card of `name` within `scope` (My repertoires, one of its
 * sections, or Today's list): the list item holding the name link, which
 * is the card's only link to the repertoire (R-243).
 */
export function repertoireCard(scope: Locator | Page, name: string): Locator {
  const page = 'page' in scope ? scope.page() : scope;
  return scope
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name, exact: true }) });
}

/**
 * A card's meta line: it starts with the side's word, then its other parts
 * joined by the separator (a no-break space, then "· "); the pattern
 * accepts any whitespace there, as the text matcher may normalise it.
 */
export const metaLine = (
  card: Locator,
  messages: Messages,
  side: 'white' | 'black',
): Locator => {
  const t = messages.repertoires.list;
  const separator = t.separator.trim();
  return card.getByText(new RegExp(`^${t[side]}\\s*${separator}\\s`, 'u'));
};

/** From any shell page to My repertoires, through the tab. */
export async function openRepertoires(
  page: Page,
  messages: Messages,
): Promise<void> {
  await openTab(page, messages, 'repertoires');
  await expect(page).toHaveURL(/\/repertoires$/);
}

/** Creates a repertoire from My repertoires; it opens in builder mode. */
export async function createRepertoire(
  page: Page,
  messages: Messages,
  { name, side }: { name: string; side: 'white' | 'black' },
): Promise<void> {
  const t = messages.repertoires.create;
  await page.getByLabel(t.name, { exact: true }).fill(name);
  await page.getByRole('radio', { name: t[side] }).check();
  await page.getByRole('button', { name: t.submit }).click();
  await expect(page).toHaveURL(/\/repertoires\/[0-9a-f-]{36}/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  // Plan decision 18: a new, empty repertoire opens in builder mode.
  await expect(
    page.getByRole('switch', { name: messages.repertoires.mode.build }),
  ).toHaveAttribute('aria-checked', 'true');
}

/**
 * From a repertoire's page (own or assigned) to its Repertoire screen
 * (R-226), through the top bar's More link; it is titled with the name.
 */
export async function openRepertoireOptions(
  page: Page,
  messages: Messages,
): Promise<void> {
  const name = await page.getByRole('heading', { level: 1 }).textContent();
  await page
    .getByRole('link', { name: messages.repertoires.more, exact: true })
    .click();
  await expect(page).toHaveURL(/\/manage(\?|$)/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name ?? '');
}

/** From a Repertoire screen back to the repertoire `name`, by its back link. */
export async function backToRepertoire(
  page: Page,
  messages: Messages,
  name: string,
): Promise<void> {
  await page
    .getByRole('link', { name: format(messages.nav.back, { parent: name }) })
    .click();
  await expect(page).toHaveURL(/\/repertoires\/(assigned\/)?[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
}

/** The move list chip whose accessible name is exactly `name` ("2. Bf4"). */
export const chip = (page: Page, name: string): Locator =>
  page.getByRole('button', { name, exact: true }).first();

/**
 * Plays `san` through the typed-move field, which only Edit has (R-240),
 * opened from Type on a phone; it becomes the current move.
 */
export async function typeMove(
  page: Page,
  messages: Messages,
  san: string,
): Promise<void> {
  const field = await openMoveField(page, messages);
  await field.fill(san);
  await field.press('Enter');
  await expect(field).toHaveValue('');
  await expect(
    page.locator('button[aria-current="true"]', { hasText: san }),
  ).toBeVisible();
}

/**
 * The open variation's heading ("Ch 2/6 · <title>"), under All variations
 * (R-275); the page opens on the variation list, where there is none.
 */
export const variationHeading = (page: Page): Locator =>
  page.getByRole('heading', { level: 2, name: /^Ch \d+\/\d+ · / });

/** The variation line's lead, "Ch 2/6 ·", without the variation's title. */
export const variationLine = (
  messages: Messages,
  index: number,
  count: number,
): string =>
  format(messages.repertoires.variations.line, {
    index: String(index),
    count: String(count),
    title: '',
  }).trim();

/**
 * The variation list (R-275): the page opens on it, and All variations goes
 * back to it from an open variation. Right after a reload a click can land
 * before the page hydrates and be lost, so going back is retried until
 * the list shows.
 */
export async function openVariations(page: Page): Promise<Locator> {
  const t = en.repertoires.variations;
  const list = page.getByRole('list', { name: t.title, exact: true });
  const all = page.getByRole('button', { name: t.all, exact: true });
  await expect(async () => {
    if (await all.isVisible()) await all.click();
    await expect(list).toBeVisible({ timeout: 1_000 });
  }).toPass();
  return list;
}

/**
 * Opens the variation of `row` (a row's own button) until its heading names
 * `title`: a click before the page hydrates is lost.
 */
async function openRow(page: Page, row: Locator, title: string): Promise<void> {
  await expect(async () => {
    if (await row.isVisible()) await row.click();
    await expect(variationHeading(page)).toContainText(title, {
      timeout: 1_000,
    });
  }).toPass();
}

/** What keeps a move's number and its SAN on one line in a variation title. */
const NO_BREAK_SPACE = String.fromCodePoint(0xa0);

/**
 * A variation's title when another variation shares its name (R-158): `name`
 * with its ECO code and the move where it parts from the others, given as
 * "6. Be3".
 */
export function distinctTitle(
  messages: Messages,
  { name, eco, move }: { name: string; eco: string; move: string },
): string {
  return format(messages.variation.distinct, {
    name,
    eco,
    move: move.replace(' ', NO_BREAK_SPACE),
  });
}

/**
 * Goes to the variation list if a variation is open and opens row `index`
 * titled `title`; its heading names it (R-275).
 */
export async function chooseVariation(
  page: Page,
  title: string,
  index = 0,
): Promise<void> {
  const list = await openVariations(page);
  const row = list.getByRole('button', { name: title, exact: true }).nth(index);
  await openRow(page, row, title);
}

/**
 * Goes to the variation list if a variation is open and opens its `index`th
 * row (from 0); its heading names that variation (R-275).
 */
export async function chooseVariationAt(
  page: Page,
  index: number,
): Promise<void> {
  const list = await openVariations(page);
  const row = list.getByRole('listitem').nth(index).getByRole('button').first();
  const title = (await row.getAttribute('aria-label')) ?? '';
  await openRow(page, row, title);
}

/**
 * The open variation's "Learn variation (n)" (R-275), any count: in the bar
 * on a desktop, under the move list on a phone; the hidden copy has no
 * role, so this finds the one shown.
 */
export const learnVariation = (page: Page, messages: Messages): Locator =>
  page.getByRole('link', { name: anyCount(messages.training.variation.learn) });

/**
 * Uploads `file` (as `side`, unless the side is fixed) and asks for the
 * preview. A file set before the page hydrates is lost (the flow keeps it
 * in React state), so it is set again until the page names it; the side is
 * chosen after that, on the hydrated page.
 */
export async function previewImport(
  page: Page,
  messages: Messages,
  { file, side }: { file: string; side?: 'white' | 'black' },
): Promise<void> {
  const t = messages.repertoires;
  await expect(page).toHaveURL(/\/repertoires\/import/);
  const chosen = format(t.import.fileChosen, {
    name: basename(file),
    size: String(Math.ceil((await stat(file)).size / 1024)),
  });
  await expect(async () => {
    await page.locator('input[type="file"]').setInputFiles(file);
    await expect(page.getByText(chosen, { exact: true })).toBeVisible({
      timeout: 1_000,
    });
  }).toPass();
  if (side !== undefined)
    await page.getByRole('radio', { name: t.create[side] }).check();
  await page.getByRole('button', { name: t.import.preview }).click();
}

/** What the import summary counts. */
export interface SummaryCounts {
  readonly variations: number;
  readonly lines: number;
  readonly transpositions: number;
  readonly moves: number;
}

/** The stats line's order; transpositions only when there are some. */
const COUNTS = ['variations', 'lines', 'moves', 'transpositions'] as const;

/** The summary's one stats line reads `counts`. */
export async function expectSummary(
  page: Page,
  messages: Messages,
  counts: SummaryCounts,
): Promise<void> {
  const t = messages.repertoires.import;
  await expect(
    page.getByRole('heading', { name: t.summaryTitle }),
  ).toBeVisible();
  const line = COUNTS.filter(
    (key) => key !== 'transpositions' || counts[key] > 0,
  )
    .map((key) => plural(t.summary[key], { count: counts[key] }))
    .join(' · ');
  await expect(page.getByText(line, { exact: true })).toBeVisible();
}

/** The screen-reader text of a move's one arrow. */
export function arrowText(
  messages: Messages,
  { from, to }: { from: string; to: string },
): string {
  const t = messages.repertoires;
  return format(t.panel.arrows, {
    list: format(t.panel.arrow, { from, to, color: t.colors.G }),
  });
}
