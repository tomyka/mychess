// Training steps for the S6 E2E journeys (plan Task D3): the repertoires a
// journey trains, read from the same PGN fixtures the browser imports, and
// the drill as a person plays it: read the line so far and the title,
// play the move the repertoire holds there (or a wrong one), until done.
import { readFileSync } from 'node:fs';
import { expect, type Locator, type Page } from '@playwright/test';
import {
  importPgn,
  isPlayerMove,
  legalMoves,
  moveKey,
  playerKeys,
  START_KEY,
  type BoardMove,
  type RepertoireGraph,
  type RepertoireMove,
  type Side,
} from '@mychess/chess';
import { playOnBoard } from './board';
import type { Messages } from './journey';
import { openTrainingNumbers } from './settings';

/** A repertoire a journey trains: its name in the app, its side and its graph. */
interface Book {
  readonly name: string;
  /** The side it is played from: the board's orientation while it is drilled. */
  readonly side: Side;
  readonly graph: RepertoireGraph;
}

/**
 * `file` as the app imports it for `side`, named `name`. The fixture must
 * import whole: a skipped game or move (illegal, or a second answer) fails
 * here, so every journey proves its PGN legal with @mychess/chess.
 */
export function bookOf(file: string, side: Side, name: string): Book {
  const imported = importPgn(readFileSync(file, 'utf8'), side);
  if (!imported.ok) throw new Error(`${file}: ${imported.refusal.reason}`);
  const { graph, skipped } = imported.value;
  if (skipped.length > 0)
    throw new Error(`${file} skips ${JSON.stringify(skipped)}`);
  return { name, side, graph };
}

/** The player's own move keys of `book`, in the PGN's order. */
export const ownKeys = (book: Book): string[] => playerKeys(book.graph);

/** The key of the player's move `san` after the moves `sans` from the start. */
export function keyAfter(
  book: Book,
  sans: readonly string[],
  san: string,
): string {
  return moveKey(positionAfter(book.graph, sans), san);
}

/** The position after `sans` from the start, along the graph's moves. */
function positionAfter(
  graph: RepertoireGraph,
  sans: readonly string[],
): string {
  let key = START_KEY;
  for (const san of sans) {
    const move = graph.moves.find((m) => m.from === key && m.san === san);
    if (move === undefined) throw new Error(`no ${san} at ${key}`);
    key = move.to;
  }
  return key;
}

/** What the drill asks: in which repertoire, at which position, and the answer. */
export interface Asked {
  readonly book: string;
  /** The book's side: the board's orientation. */
  readonly side: Side;
  readonly line: string;
  readonly key: string;
  readonly move: RepertoireMove;
  /** What the panel said while asking. */
  readonly prompt: string;
}

/** One drill on a page, with the repertoires it may show. */
export interface Drill {
  readonly page: Page;
  readonly messages: Messages;
  readonly books: readonly Book[];
  readonly isMobile: boolean;
}

/**
 * Which move is played on the board, the only way a move is played on the
 * training screen (#428): the one asked, or a wrong one.
 */
type Play = 'right' | 'wrong';

const escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The panel's words while a move is asked, review and learn alike. */
function askingTexts(messages: Messages): string[] {
  const { review, learn } = messages.training;
  return [
    review.prompt,
    review.again,
    review.lapse,
    review.hinted,
    learn.arrows,
    learn.blind,
    learn.recall,
    learn.covered,
    learn.wrong,
  ];
}

/**
 * "Next", while a coach note or the two-answers notice holds a right
 * answer (R-174, #330 decision 4).
 */
export const nextButton = (d: Drill): Locator =>
  d.page.getByRole('button', { name: d.messages.training.drill.next });

/** The break screen's "Keep going", shown after every few reviews. */
const keepGoing = (d: Drill): Locator =>
  d.page.getByRole('button', { name: d.messages.training.break.keepGoing });

/**
 * Goes on past a right answer a note or notice holds, or past the break
 * screen; nothing if neither is there.
 */
async function goOn(d: Drill): Promise<void> {
  const next = nextButton(d);
  if (await next.isVisible()) await next.click();
  const resume = keepGoing(d);
  if (await resume.isVisible()) await resume.click();
}

/** The panel's line while a new review item's line replays (R-308). */
const replaying = (d: Drill): Locator =>
  d.page.getByText(d.messages.training.review.leadIn, { exact: true });

/**
 * Skips the line's replay with a key, as a player may (R-308): a long
 * backlog line takes seconds a card. A key pressed before the page listens
 * is lost; the caller retries.
 */
async function skipping(d: Drill): Promise<void> {
  if (await replaying(d).isVisible()) await d.page.keyboard.press('Escape');
}

/** The panel's line while a move is asked. */
const asking = (d: Drill): Locator =>
  d.page.getByText(
    new RegExp(`^(${askingTexts(d.messages).map(escape).join('|')})$`),
  );

/** The done summary's heading. */
export const doneHeading = (page: Page, messages: Messages): Locator =>
  page.getByRole('heading', { name: messages.training.done.title });

/**
 * The line so far, as its moves' SAN (the panel writes it with numbers):
 * the whole line, the first paragraph after the heading (the phone's cut
 * line follows it).
 */
async function lineSans(d: Drill): Promise<string[]> {
  const line = d.page
    .getByRole('heading', { name: d.messages.training.drill.line })
    .locator('xpath=following-sibling::p[1]');
  if ((await line.count()) === 0) return [];
  const text = (await line.textContent()) ?? '';
  return text.split(/\s+/).filter((t) => t !== '' && !/^\d+\.+$/.test(t));
}

/**
 * The repertoire of the item asked (R-224): the title of a scoped session,
 * else the context line under the session's name (the whole line kept for
 * screen readers, the one `p` after the title), without its side and
 * variation.
 */
export async function itemRepertoire(
  page: Page,
  messages: Messages,
): Promise<string> {
  const title = page.getByRole('heading', { level: 1 });
  const text = (await title.textContent()) ?? '';
  const sessions: readonly string[] = [
    messages.training.title.review,
    messages.training.title.learn,
    messages.training.title.practice,
    messages.training.title.test,
    messages.training.title.prep,
  ];
  if (!sessions.includes(text)) return text;
  const context = title.locator('xpath=following-sibling::p');
  const line = (await context.textContent()) ?? '';
  const { white, black } = messages.training.side;
  return line.replace(new RegExp(` \\((${white}|${black})\\)( · .*)?$`), '');
}

/**
 * The panel's prompt once it holds still: while the opponent's reply is
 * still sliding in, the line so far already shows it but the panel may
 * still say what the round asks of a new move, not the move about to be
 * asked (a covered one says so only once its turn comes).
 */
async function settledPrompt(d: Drill): Promise<string> {
  const seen: { last: string | null } = { last: null };
  await expect
    .poll(
      async () => {
        const now = (await asking(d).textContent()) ?? '';
        const same = now === seen.last;
        seen.last = now;
        return same;
      },
      { intervals: [250], timeout: 5_000 },
    )
    .toBe(true);
  return seen.last ?? '';
}

/** What is asked now, from the repertoire, the line so far and the panel. */
async function readAsked(d: Drill): Promise<Asked> {
  const title = await itemRepertoire(d.page, d.messages);
  const book = d.books.find((b) => b.name === title);
  if (book === undefined) throw new Error(`no repertoire "${title}"`);
  const sans = await lineSans(d);
  const key = positionAfter(book.graph, sans);
  const move = book.graph.moves.find(
    (m) => m.from === key && isPlayerMove(book.graph, m),
  );
  if (move === undefined)
    throw new Error(`nothing asked after ${String(sans)}`);
  const prompt = await settledPrompt(d);
  return {
    book: book.name,
    side: book.side,
    line: sans.join(' '),
    key,
    move,
    prompt,
  };
}

/** A legal move at `key` other than `san`, with no promotion to choose. */
function wrongMove(key: string, san: string): BoardMove {
  const other = legalMoves(key).find(
    (m) => m.san !== san && m.promotion === null,
  );
  if (other === undefined) throw new Error(`only ${san} is legal at ${key}`);
  return other;
}

/** The squares the move `how` says goes from and to, at what is asked. */
function squaresOf(asked: Asked, how: Play): readonly [string, string] {
  if (how === 'wrong') {
    const { orig, dest } = wrongMove(asked.key, asked.move.san);
    return [orig, dest];
  }
  if (asked.move.uci.length > 4)
    throw new Error(`${asked.move.san} promotes: no journey asks one`);
  return [asked.move.uci.slice(0, 2), asked.move.uci.slice(2, 4)];
}

/**
 * Has the drill taken the move `how` says? A right one moves the line on,
 * ends the session or is held by a note until Next; a wrong one makes the
 * panel say so (a learn pass's wrong, a review's lapse).
 */
async function taken(d: Drill, asked: Asked, how: Play): Promise<boolean> {
  if (how === 'wrong') {
    const { learn, review } = d.messages.training;
    return d.page
      .getByText(
        new RegExp(`^(${escape(learn.wrong)}|${escape(review.lapse)})$`),
      )
      .isVisible();
  }
  const moved = (await lineSans(d)).join(' ') !== asked.line;
  const done = await doneHeading(d.page, d.messages).isVisible();
  const held = await nextButton(d).isVisible();
  return moved || done || held;
}

/**
 * Plays the move `how` says on the board (#428), from the side the book is
 * played from; done once the drill took it.
 */
async function played(d: Drill, asked: Asked, how: Play): Promise<void> {
  const [orig, dest] = squaresOf(asked, how);
  const hand = { page: d.page, isMobile: d.isMobile, orientation: asked.side };
  await playOnBoard(hand, orig, dest);
  await expect(async () => {
    expect(await taken(d, asked, how)).toBe(true);
  }).toPass({ timeout: 1_500 });
}

/**
 * Waits for the drill to ask, going on past a note or notice that holds
 * the last answer, then plays the move `how` says on the board. Retried
 * while the board is still busy (the opponent's reply sliding in takes no
 * move). A wrong move is for a move the panel does not already call wrong.
 */
export async function answer(d: Drill, how: Play = 'right'): Promise<Asked> {
  let asked: Asked | undefined;
  await expect(async () => {
    await goOn(d);
    await skipping(d);
    await expect(asking(d)).toBeVisible({ timeout: 2_000 });
    asked = await readAsked(d);
    await played(d, asked, how);
  }).toPass({ timeout: 20_000 });
  if (asked === undefined) throw new Error('nothing was asked');
  return asked;
}

/** Answers every move right, on the board, until the done summary; returns what was asked. */
export async function drillToDone(d: Drill): Promise<Asked[]> {
  const done = doneHeading(d.page, d.messages);
  const seen: Asked[] = [];
  for (;;) {
    await expect(
      asking(d).or(done).or(nextButton(d)).or(keepGoing(d)).or(replaying(d)),
    ).toBeVisible({ timeout: 10_000 });
    if (await done.isVisible()) return seen;
    // The last right answer held, or a break: going on may end the session.
    if ((await nextButton(d).isVisible()) || (await keepGoing(d).isVisible())) {
      await goOn(d);
      continue;
    }
    seen.push(await answer(d));
  }
}

/**
 * Skips a new review item's line replay (R-308) with a key, as a player
 * may, once the board is up (the page then listens), and waits for the
 * prompt at the asked position. For a step that reads the asked position
 * without answering, such as the layout's measures; `answer` skips by
 * itself.
 */
export async function skipReplay(
  page: Page,
  messages: Messages,
): Promise<void> {
  await expect(page.locator('cg-board')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(
    page.getByText(messages.training.review.prompt, { exact: true }),
  ).toBeVisible();
}

/** Hint (R-61) on the first item, once at its asked position (R-308). */
export async function askHint(page: Page, messages: Messages): Promise<void> {
  await skipReplay(page, messages);
  await page
    .getByRole('button', { name: messages.training.review.hint, exact: true })
    .click();
}

/** The top bar's "done / total". */
export async function counter(
  page: Page,
): Promise<{ done: number; total: number }> {
  const text =
    (await page
      .locator('header p')
      .filter({ hasText: /\d+ \/ \d+/ })
      .textContent()) ?? '';
  const match = /(\d+) \/ (\d+)/.exec(text);
  if (match === null) throw new Error(`no counter in "${text}"`);
  return { done: Number(match[1]), total: Number(match[2]) };
}

/** The top bar reads `done / total`. */
export async function expectCounter(
  page: Page,
  done: number,
  total: number,
): Promise<void> {
  await expect(
    page.locator('header p').filter({ hasText: /\d+ \/ \d+/ }),
  ).toHaveText(new RegExp(`${String(done)} / ${String(total)}$`));
}

/** In settings, the training limits (R-62, R-269) and the learn arrows (R-205), saved. */
export async function setTrainingLimits(
  page: Page,
  messages: Messages,
  limits: {
    reviewBudget?: number;
    variationsPerDay?: number;
    learnArrows?: boolean;
  },
): Promise<void> {
  const t = messages.training.settings;
  const section = await openTrainingNumbers(page, messages);
  if (limits.reviewBudget !== undefined)
    await section
      .getByLabel(t.reviewBudgetLabel, { exact: true })
      .fill(String(limits.reviewBudget));
  if (limits.variationsPerDay !== undefined)
    await section
      .getByLabel(t.variationsPerDayLabel, { exact: true })
      .fill(String(limits.variationsPerDay));
  if (limits.learnArrows !== undefined)
    await section
      .getByRole('checkbox', { name: t.learnArrowsLabel })
      .setChecked(limits.learnArrows);
  await section.getByRole('button', { name: t.submit }).click();
  await expect(
    section.getByText(messages.settings.saved, { exact: true }),
  ).toBeVisible();
}
