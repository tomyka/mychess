// D-M1-4 (docs/personas/2000plus.md): Dovydas forks the coach-assigned
// "Naidorfo variantas" (Q3, Q28): the moves he learned stay learned, the
// fork shows as his own copy to him and to the coach, the 6.h3 and 6.Bc4
// variations he adds are new (to learn), 6...Ng4 after 6.Be3 is refused as
// a second answer (R-54), and the coach's later edit does not reach the
// fork. His training history is written into the database (as C-M1-5
// does), since learning 50 moves through the drill is not this journey.
import { readFileSync } from 'node:fs';
import {
  importPgn,
  percentLearned,
  playerKeys,
  summarize,
  type RepertoireGraph,
} from '@mychess/chess';
import { expect, type BrowserContext, type Page } from '@playwright/test';
import {
  COACH,
  DOVYDAS,
  coachReady,
  linkedPlayer,
  type Cast,
} from './support/assignment-people';
import {
  assignmentRow,
  assignTo,
  fixture,
  importRepertoire,
} from './support/assignments';
import { openMoveField } from './support/board';
import { createInvite } from './support/coaching';
import { en, format, test } from './support/journey';
import { idIn, makeOwnCopy } from './support/progress';
import { seedHistory } from './support/progress-db';
import {
  chip,
  chooseVariationAt,
  learnVariation,
  openRepertoireOptions,
  plural,
  previewImport,
  repertoireCard,
  typeMove,
} from './support/repertoires';
import { todayRow } from './support/today';

const NAJDORF = 'Naidorfo variantas';
/** The coach's three Najdorf lines: 6.Be3 e5, the Poisoned Pawn, 6.Be2. */
const NAJDORF_PGN = fixture('naidorfas.pgn');
/** Dovydas's 6.h3 and 6.Bc4 lines, for his fork only. */
const ADDED_PGN = fixture('naidorfas-papildymai.pgn');

/** `files` read as one Black import, which must skip nothing. */
function graphOf(...files: readonly string[]): RepertoireGraph {
  const text = files.map((file) => readFileSync(file, 'utf8')).join('\n');
  const imported = importPgn(text, 'black');
  if (!imported.ok) throw new Error(imported.refusal.reason);
  if (imported.value.skipped.length > 0)
    throw new Error(`skips ${JSON.stringify(imported.value.skipped)}`);
  return imported.value.graph;
}

/** The coach's own moves, all learned before the fork. */
const LEARNED = playerKeys(graphOf(NAJDORF_PGN));
/** The fork once both lines are added. */
const FORK = graphOf(NAJDORF_PGN, ADDED_PGN);
/** The fork's own moves. */
const FORK_KEYS = playerKeys(FORK);
/** 6.h3's own moves from 6...e5 on: none of them learned. */
const H3_NEW = 11;

/** "n% learned" for `learned` of `total` own moves, as the app rounds it. */
function learnedText(learned: number, total: number): string {
  const percent = percentLearned({
    learned,
    due: 0,
    skipped: 0,
    notStarted: total - learned,
  });
  return format(en.standing.learned, { percent: String(percent) });
}

/** His Today card of the fork: Own copy, of the coach's, not Assigned. */
async function expectOwnCopyOnToday(dovydas: Page): Promise<void> {
  const t = en.repertoires.list;
  await dovydas.goto('/');
  const card = todayRow(dovydas, en, NAJDORF);
  await expect(card.getByText(t.tagFork, { exact: true })).toBeVisible();
  await expect(card.getByText(t.tagAssigned, { exact: true })).toHaveCount(0);
  await expect(
    card.getByText(format(t.forkOf, { coach: COACH }), { exact: true }),
  ).toBeVisible();
}

/**
 * Dovydas makes his own copy: it is Own copy on his Today and on the
 * coach's row of him (R-155), and it opens Mastered, every move learned
 * before the fork (R-178); he ends on its page.
 */
async function forkWithProgress(dovydas: Page, coach: Page): Promise<void> {
  await makeOwnCopy(dovydas, en, NAJDORF);
  await expectOwnCopyOnToday(dovydas);
  await coach.reload();
  await expect(
    assignmentRow(coach, en, DOVYDAS).getByText(en.coach.progress.tag.fork, {
      exact: true,
    }),
  ).toBeVisible();
  await dovydas.goto('/repertoires');
  const card = repertoireCard(dovydas, NAJDORF);
  await expect(
    card.getByText(en.coach.progress.mastered, { exact: true }),
  ).toBeVisible();
  await card.getByRole('link', { name: NAJDORF, exact: true }).click();
  await expect(dovydas.getByRole('heading', { level: 1 })).toHaveText(NAJDORF);
}

/**
 * On the fork's Repertoire screen, Add from PGN with the 6.h3 and 6.Bc4
 * lines: two variations added; it opens on the first, 6.h3, whose moves
 * from 6...e5 on are to learn.
 */
async function addVariations(dovydas: Page): Promise<void> {
  const t = en.repertoires;
  await openRepertoireOptions(dovydas, en);
  await dovydas
    .getByRole('link', { name: t.manage.importInto, exact: true })
    .click();
  await previewImport(dovydas, en, { file: ADDED_PGN });
  await expect(
    dovydas
      .getByRole('list', { name: t.import.variationsAdded, exact: true })
      .getByRole('listitem'),
  ).toHaveCount(2);
  await dovydas
    .getByRole('button', { name: t.import.confirm, exact: true })
    .click();
  await expect(chip(dovydas, '6. h3')).toBeVisible();
  await expect(learnVariation(dovydas, en)).toHaveText(
    format(en.training.variation.learn, { count: String(H3_NEW) }),
  );
}

/**
 * In Edit, on 6.Be3 of the first variation, 6...Ng4 is refused: the fork
 * already answers 6.Be3 with 6...e5 (R-54).
 */
async function secondAnswerRefused(dovydas: Page): Promise<void> {
  await dovydas
    .getByRole('switch', { name: en.repertoires.mode.build })
    .click();
  await chooseVariationAt(dovydas, 0);
  await chip(dovydas, '6. Be3').click();
  const field = await openMoveField(dovydas, en);
  await field.fill('Ng4');
  await field.press('Enter');
  await expect(dovydas.getByText(en.repertoire.secondAnswer)).toBeVisible();
  await dovydas.reload();
  await chooseVariationAt(dovydas, 0);
  await expect(chip(dovydas, '6... Ng4')).toHaveCount(0);
}

/** The coach adds 6.f3 e5 to his Najdorf, from My repertoires. */
async function coachEdits(coach: Page): Promise<void> {
  await coach.goto('/repertoires');
  await repertoireCard(coach, NAJDORF)
    .getByRole('link', { name: NAJDORF, exact: true })
    .click();
  await expect(coach.getByRole('heading', { level: 1 })).toHaveText(NAJDORF);
  await coach.getByRole('switch', { name: en.repertoires.mode.build }).click();
  await chooseVariationAt(coach, 0);
  await chip(coach, '5... a6').click();
  await typeMove(coach, en, 'f3');
  await typeMove(coach, en, 'e5');
}

/** A repertoire's meta line ("4 variations · 155 moves") on My repertoires. */
async function metaOf(page: Page): Promise<string> {
  await page.goto('/repertoires');
  const card = repertoireCard(page, NAJDORF);
  const meta = card.getByText(/ variations? · \d+ moves?$/u);
  return (await meta.textContent()) ?? '';
}

test('D-M1-4: Dovydas forks the coach’s Najdorf with his progress, adds 6.h3 and 6.Bc4 to learn, 6...Ng4 is refused, and the coach’s edit leaves the fork alone', async ({
  page: coach,
  request,
  browser,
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
    const najdorfId = idIn(
      await importRepertoire(coach, en, {
        file: NAJDORF_PGN,
        side: 'black',
        name: NAJDORF,
      }),
    );
    await assignTo(coach, en, { target: DOVYDAS });
    await seedHistory(dovydas.email, najdorfId, { learned: LEARNED });

    await forkWithProgress(dovydas.page, coach);
    await addVariations(dovydas.page);
    await secondAnswerRefused(dovydas.page);
    const forkMeta = await metaOf(dovydas.page);
    expect(forkMeta).toBe(
      plural(en.repertoires.list.meta, {
        variations: FORK.variations.length,
        moves: summarize(FORK).moves,
      }),
    );
    await expect(
      repertoireCard(dovydas.page, NAJDORF).getByText(
        learnedText(LEARNED.length, FORK_KEYS.length),
      ),
    ).toBeVisible();

    const coachMeta = await metaOf(coach);
    await coachEdits(coach);
    expect(await metaOf(coach)).not.toBe(coachMeta);
    expect(await metaOf(dovydas.page)).toBe(forkMeta);
  } finally {
    for (const device of devices) await device.close();
  }
});
