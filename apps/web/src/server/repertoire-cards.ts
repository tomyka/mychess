import 'server-only';
// One card per repertoire on My repertoires and Today (R-241 to R-244,
// #412): every repertoire the session account has, from one db read
// (accountRepertoires, #413), each with its split position and, where the
// account trains it, its training today, in the domain's card order
// (repertoireCardOrder: Today's order, then teaching material by name,
// R-247). Every read starts from the session account the page holds.
import {
  repertoireOpening,
  splitPosition,
  type Side,
  type TodayRow,
} from '@mychess/chess';
import type { AccountRepertoire, AssignedAccountRepertoire } from '@mychess/db';
import { repertoireCardOrder, type Account } from '@mychess/domain';
import type { LateDeadline } from '../lib/repertoire-training';
import { deadlineOf, lateDeadline } from './deadline-late';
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
  readonly deadline: AssignedAccountRepertoire['deadline'];
  readonly badges: AssignedAccountRepertoire['badges'];
  /** Its deadline estimate when the player would finish late (R-317); else null. */
  readonly late: LateDeadline | null;
}

/** A repertoire's late deadline estimate, or null (R-317). */
type LateOf = (repertoire: AccountRepertoire) => LateDeadline | null;

/**
 * What a card shows of the account's training of a repertoire today: the
 * parts of its Today row the standing line and the button (R-243, R-273)
 * read, and nothing more reaches the browser.
 */
export type CardTraining = Pick<
  TodayRow,
  'standing' | 'masteredShare' | 'due' | 'action'
>;

/** The parts of `row` a card shows. */
const cardTraining = ({
  standing,
  masteredShare,
  due,
  action,
}: TodayRow): CardTraining => ({
  standing,
  masteredShare,
  due,
  action,
});

/** One repertoire card (R-241 to R-244). */
export interface RepertoireCardData {
  readonly id: string;
  readonly name: string;
  readonly side: Side;
  /** Its split position's key (R-241). */
  readonly splitKey: string;
  /** The opening family it is grouped under (R-258); null for none. */
  readonly opening: string | null;
  readonly variations: number;
  readonly moves: number;
  readonly facts: OwnCardFacts | AssignedCardFacts;
  /** Null for teaching material, which the coach does not train (R-230). */
  readonly training: CardTraining | null;
}

/** What `repertoire`'s card says of it, by its kind; no graph, no source id. */
function factsOf(
  repertoire: AccountRepertoire,
  lateOf: LateOf,
): RepertoireCardData['facts'] {
  if (repertoire.kind === 'own') {
    const { updatedAt, forkCoachName, assignedTo } = repertoire;
    return { kind: 'own', updatedAt, forkCoachName, assignedTo };
  }
  const { coachName, deadline, badges } = repertoire;
  return {
    kind: 'assigned',
    coachName,
    deadline,
    badges,
    late: lateOf(repertoire),
  };
}

/** The card of `repertoire` with its Today row, or null for teaching material. */
const cardOf = (
  repertoire: AccountRepertoire,
  training: CardTraining | null,
  lateOf: LateOf,
): RepertoireCardData => ({
  id: repertoire.id,
  name: repertoire.name,
  side: repertoire.side,
  splitKey: splitPosition(repertoire.graph),
  opening: repertoireOpening(repertoire.graph),
  variations: repertoire.variations,
  moves: repertoire.moves,
  facts: factsOf(repertoire, lateOf),
  training,
});

/**
 * The cards of `repertoires` in card order; `rows` are Today's rows of the
 * same read, `lateOf` each assignment's late deadline estimate.
 */
export const cardsOf = (
  repertoires: readonly AccountRepertoire[],
  rows: readonly TodayRow[],
  lateOf: LateOf = () => null,
): RepertoireCardData[] =>
  repertoireCardOrder(repertoires, rows).map(({ repertoire, training }) =>
    cardOf(
      repertoire,
      training === null ? null : cardTraining(training),
      lateOf,
    ),
  );

/**
 * The session account's cards; `account` is the session account the page
 * already holds, never one from the request. The reads are the
 * request-cached ones Today and the shell's badge share.
 */
export async function repertoireCards(
  account: Account,
): Promise<RepertoireCardData[]> {
  const [{ repertoires, day, now }, rows] = await Promise.all([
    trainingDay(account),
    trainedRows(account),
  ]);
  return cardsOf(repertoires, rows, (repertoire) =>
    lateDeadline(day, repertoire.id, deadlineOf(repertoire), now),
  );
}
