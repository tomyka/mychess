// The persona seed's repertoires and training: Dovydas's fork, the training
// history, and the two repertoires imported from their PGN files with
// comments, NAGs and long notes (#332). Split from persona-seed.test.ts
// (#366).
import { moveKey, playerKeys } from '@mychess/chess';
import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { listPersonalNotes, listRepertoires, loadRepertoire } from '../src';
import { reviewsOf } from '../src/training/reviews';
import { useTestDatabase } from '../src/testing';
import { PERSONA_ACCOUNTS } from '../src/testing/personas/accounts';
import { seedPersonas } from '../src/testing/personas/seed';
import { NOW, SLOW, idOfRepertoire, persona } from './support/persona-seed';

const { db, client } = useTestDatabase('once');

// One seed for the whole file: every test below only reads it (#462).
let seeded: Awaited<ReturnType<typeof seedPersonas>>;
beforeAll(async () => {
  seeded = await seedPersonas(db, NOW);
}, SLOW);

const learnedSchema = z.array(
  z.object({
    move_key: z.string(),
    repertoire_id: z.string().nullable(),
    owner_id: z.string().nullable(),
  }),
);

/** The player's move keys of the repertoire `id`, loaded as its owner. */
async function keysOf(
  ownerId: string | null,
  id: string | null,
): Promise<Set<string>> {
  if (id === null || ownerId === null) return new Set();
  const graph = (await loadRepertoire(db, id, ownerId))?.graph;
  return new Set(graph === undefined ? [] : playerKeys(graph));
}

describe('seedPersonas', () => {
  it(
    "gives Dovydas his fork with the coach's variations and his own five",
    async () => {
      const dovydas = await persona(db, 'persona-2000plus@mychess.test');
      const owned = await listRepertoires(db, dovydas.id);
      expect(owned.map((r) => [r.name, r.variations]).sort()).toEqual([
        ['Katalonų pradžia', 5],
        ['Katalonų pradžia: 8.a4 sistema', 1],
        ['Naidorfo variantas', 8],
        ['Naidorfo variantas: 6.Be3 Ng4', 1],
        ['Nimcovičiaus gynyba ir Damų indų gynyba', 8],
      ]);
    },
    SLOW,
  );

  it(
    'writes the training history through the app, with its lapses, and reports what is due',
    async () => {
      const summary = seeded;
      const reviewsOfPersona = async (email: string) => [
        ...(await reviewsOf(db, (await persona(db, email)).id)).values(),
      ];
      const lapsed = (reviews: Awaited<ReturnType<typeof reviewsOfPersona>>) =>
        reviews.map((r) => r.review.lapses.length).filter((n) => n > 0);
      const rokas = await reviewsOfPersona('persona-u1400@mychess.test');
      expect(rokas.length).toBeGreaterThan(20);
      expect(lapsed(rokas)).toEqual([2, 2]);
      expect(
        rokas.every((r) => r.learnedAt !== null && r.learnedAt < NOW),
      ).toBe(true);
      expect(
        lapsed(await reviewsOfPersona('persona-1400-2000@mychess.test')),
      ).toEqual([4]);
      expect(
        lapsed(await reviewsOfPersona('persona-2000plus@mychess.test')),
      ).toEqual([3]);
      expect(
        (await reviewsOfPersona('persona-coach2@mychess.test')).length,
      ).toBe(0);
      for (const { email } of PERSONA_ACCOUNTS) {
        const due = (await reviewsOfPersona(email)).filter(
          (r) => r.review.fsrs.due <= NOW,
        ).length;
        expect(summary.due[email]).toBe(due);
      }
    },
    SLOW,
  );

  it(
    'names the repertoire that taught each learned Review, one that holds the move (R-238)',
    async () => {
      const { rows } = await client.query(
        `select r.move_key, r.learned_from_repertoire_id as repertoire_id,
           p.owner_account_id as owner_id
         from reviews r
         left join repertoires p on p.id = r.learned_from_repertoire_id
         where r.learned_at is not null`,
      );
      const learned = learnedSchema.parse(rows);
      expect(learned.length).toBeGreaterThan(100);
      const holds = new Map<string, Set<string>>();
      for (const r of learned) {
        const source = String(r.repertoire_id);
        const keys =
          holds.get(source) ?? (await keysOf(r.owner_id, r.repertoire_id));
        holds.set(source, keys);
        expect([
          r.move_key,
          r.repertoire_id !== null,
          keys.has(r.move_key),
        ]).toEqual([r.move_key, true, true]);
      }
    },
    SLOW,
  );
});

describe('seedPersonas imports (#332)', () => {
  it(
    "imports Gabija's Taimanov from her PGN file, with its comments and sidelines (G-M1-3)",
    async () => {
      const gabija = await persona(db, 'persona-1400-2000@mychess.test');
      const id = await idOfRepertoire(
        db,
        gabija.id,
        'Sicilijos gynyba, Taimanovo variantas',
      );
      const graph = (await loadRepertoire(db, id, gabija.id))?.graph;
      const comments = graph?.moves.flatMap((m) =>
        m.comment === null ? [] : [[m.san, m.comment]],
      );
      // persona-taimanov.pgn (packages/chess/src/pgn/fixtures) has 9 move comments and 2 intros.
      expect(comments).toHaveLength(9);
      expect(comments).toContainEqual(['Bb4', 'jei 9.Na4, tai Be7']);
      expect(graph?.variations.filter((c) => c.intro !== null)).toHaveLength(2);
      // The 7.Qf3 sideline the doc's fence leaves out.
      expect(graph?.moves.map((m) => m.san)).toContain('Qf3');
    },
    SLOW,
  );

  it(
    "imports Dovydas's Catalan from his PGN file, with its comments and NAGs (D-M1-2)",
    async () => {
      const dovydas = await persona(db, 'persona-2000plus@mychess.test');
      const id = await idOfRepertoire(db, dovydas.id, 'Katalonų pradžia');
      const graph = (await loadRepertoire(db, id, dovydas.id))?.graph;
      const commented = graph?.moves.filter((m) => m.comment !== null);
      // persona-katalonu.pgn (packages/chess/src/pgn/fixtures) has 7 move comments.
      expect(commented).toHaveLength(7);
      expect(new Set(graph?.moves.flatMap((m) => m.nags))).toEqual(
        new Set([1, 14]),
      );
      expect(
        graph?.moves.find((m) => m.san === 'Qxc4' && m.nags.includes(1)),
      ).toBeDefined();
    },
    SLOW,
  );

  it(
    'gives Dovydas his long notes on 12.g5 and 17.Rb3 in his Najdorf fork (D-M8 layout)',
    async () => {
      const dovydas = await persona(db, 'persona-2000plus@mychess.test');
      const fork = await idOfRepertoire(db, dovydas.id, 'Naidorfo variantas');
      const graph = (await loadRepertoire(db, fork, dovydas.id))?.graph;
      const notes = await listPersonalNotes(db, dovydas.id, fork);
      const sanOf = (key: string) =>
        graph?.moves.find((m) => moveKey(m.from, m.san) === key)?.san;
      const long = Object.entries(notes).map(([key, text]) => [
        sanOf(key),
        text.length >= 300,
      ]);
      expect(long.sort()).toEqual([
        ['Rb3', true],
        ['g5', true],
      ]);
    },
    SLOW,
  );
});
