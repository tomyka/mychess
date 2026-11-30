import 'server-only';
// One card per repertoire on My repertoires and Today (R-241 to R-244,
// #412): the account's own repertoires and live assignments, each with its
// split position and, where the account trains it, its training today, in
// Today's order (R-207, R-145); teaching material (R-230) last, by name
// (R-247). Every read starts from the session account the page holds.
import {
  splitPosition,
  START_KEY,
  type RepertoireGraph,
  type Side,
  type Standing,
  type TodayAction,
  type TodayRow,
} from '@mychess/chess';
import { byName, type Account } from '@mychess/domain';
import { assignedListItems, type AssignedListItem } from './assignment-pages';
import { ownRepertoires, type MyRepertoire } from './repertoires';
import { trainedRows, trainingDay } from './training';

/** What an own repertoire's card says of it. */
interface OwnCardFacts {
  readonly kind: 'own';
  readonly updatedAt: Date;
  readonly forkCoachName: string | null;
  /** The players a coach's teaching material reaches (R-225); 0 otherwise. */
  readonly assignedTo: number;
}

/** What an assignment's card says of it (R-51, R-46, R-133). */
export interface AssignedCardFacts {
  readonly kind: 'assigned';
  readonly coachName: string;
  readonly deadline: AssignedListItem['deadline'];
  readonly badges: AssignedListItem['badges'];
}

/** What the account trains of a repertoire today (its Today row). */
export interface CardTraining {
  readonly standing: Standing;
  readonly due: number;
  /** The new moves Learn N new teaches (R-243). */
  readonly toLearn: number;
  readonly action: TodayAction;
}

/** One repertoire card (R-241 to R-244). */
export interface RepertoireCardData {
  readonly id: string;
  readonly name: string;
  readonly side: Side;
  /** Its split position's key (R-241). */
  readonly splitKey: string;
  readonly chapters: number;
  readonly moves: number;
  readonly facts: OwnCardFacts | AssignedCardFacts;
  /** Null for teaching material, which the coach does not train (R-230). */
  readonly training: CardTraining | null;
}

/** What the cards are joined from. */
export interface CardSources {
  readonly own: readonly MyRepertoire[];
  readonly assigned: readonly AssignedListItem[];
  /** Today's rows, in training order. */
  readonly rows: readonly TodayRow[];
  /** Each repertoire's graph by id, teaching material included. */
  readonly graphs: ReadonlyMap<string, RepertoireGraph>;
}

type Base = Omit<RepertoireCardData, 'splitKey' | 'training'>;

const ownBase = (r: MyRepertoire): Base => ({
  id: r.id,
  name: r.name,
  side: r.side,
  chapters: r.chapters,
  moves: r.moves,
  facts: {
    kind: 'own',
    updatedAt: r.updatedAt,
    forkCoachName: r.forkCoachName,
    assignedTo: r.assignedTo,
  },
});

const assignedBase = (a: AssignedListItem): Base => ({
  id: a.repertoireId,
  name: a.name,
  side: a.side,
  chapters: a.chapters,
  moves: a.moves,
  facts: {
    kind: 'assigned',
    coachName: a.coachName,
    deadline: a.deadline,
    badges: a.badges,
  },
});

const trainingOf = (row: TodayRow): CardTraining => ({
  standing: row.standing,
  due: row.due,
  toLearn: row.toLearn,
  action: row.action,
});

const byCardName = byName((card: RepertoireCardData) => ({
  name: card.name,
  id: card.id,
}));

/**
 * The cards in the rows' order, then teaching material by name. A row with
 * neither an own repertoire nor an assignment (one that ended between the
 * reads) has no card; a card whose graph is missing shows the start
 * position.
 */
export function cardsOf({
  own,
  assigned,
  rows,
  graphs,
}: CardSources): RepertoireCardData[] {
  const bases = new Map<string, Base>([
    ...own.map((r) => [r.id, ownBase(r)] as const),
    ...assigned.map((a) => [a.repertoireId, assignedBase(a)] as const),
  ]);
  const card = (
    base: Base,
    training: CardTraining | null,
  ): RepertoireCardData => {
    const graph = graphs.get(base.id);
    return {
      ...base,
      splitKey: graph === undefined ? START_KEY : splitPosition(graph),
      training,
    };
  };
  const trained = rows.flatMap((row) => {
    const base = bases.get(row.repertoireId);
    return base === undefined ? [] : [card(base, trainingOf(row))];
  });
  const teaching = own
    .filter((r) => r.teaching)
    .map((r) => card(ownBase(r), null))
    .toSorted(byCardName);
  return [...trained, ...teaching];
}

/**
 * The graphs of every repertoire the account's all-repertoire snapshot
 * holds: the trained entries and, as `others`, its teaching material.
 */
async function snapshotGraphs(
  account: Account,
): Promise<ReadonlyMap<string, RepertoireGraph>> {
  const read = await trainingDay(account);
  if (read === undefined) return new Map();
  const { entries, others } = read.snapshot;
  return new Map([
    ...entries.map((e) => [e.repertoire.id, e.repertoire.graph] as const),
    ...others.map((o) => [o.id, o.graph] as const),
  ]);
}

/**
 * The session account's cards; `account` is the session account the page
 * already holds, never one from the request. The training reads are the
 * request-cached ones Today and the shell's badge share.
 */
export async function repertoireCards(
  account: Account,
): Promise<RepertoireCardData[]> {
  const [own, assigned, rows, graphs] = await Promise.all([
    ownRepertoires(account),
    assignedListItems(account),
    trainedRows(account),
    snapshotGraphs(account),
  ]);
  return cardsOf({ own, assigned, rows, graphs });
}
