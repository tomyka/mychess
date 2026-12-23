// What the training page sends the browser (S6 decision 1): plain data the
// server's loader (server/training.ts) fills from the session account's
// snapshot, and the browser builds its queue and learn plan from (chess's
// training day, through lib/training-day.ts). The day's own fields are
// chess's plain day (PlainDay); the rest is the page's. Types only, so
// both sides share them without importing each other.
import type {
  TrackedMove,
  LearnFocus,
  PlainDay,
  QueueItem,
  RepertoireGraph,
  Side,
  TrainingMode,
} from '@mychess/chess';
import type { OwnCoachNote } from '@mychess/domain';

/** What every repertoire the player trains has, as the browser needs it. */
interface EntryBase {
  readonly id: string;
  readonly name: string;
  readonly side: Side;
  /** True while its assignment is paused: no new Moves from it. */
  readonly paused: boolean;
  readonly graph: RepertoireGraph;
  /** Each variation's title by id, for the header's context line (R-224). */
  readonly variationTitles: Readonly<Record<string, string>>;
}

/**
 * One repertoire the player trains: their own, or assigned by a coach
 * (which page it lives on), with the assigning coach's display name.
 */
type TrainingDataEntry =
  | (EntryBase & { readonly kind: 'own' })
  | (EntryBase & { readonly kind: 'assigned'; readonly coachName: string });

/** Another repertoire the player trains, for the "two answers" notice. */
interface TrainingDataOther {
  readonly id: string;
  readonly name: string;
  readonly side: Side;
  readonly graph: RepertoireGraph;
}

/**
 * What the training page sends the browser: plain data only. The training
 * day's own fields are chess's `PlainDay`: the held Reviews (dormant
 * ones left out), the tracked keys, the "I know this" keys (skipped before
 * R-274; the player's
 * own, so they may reach the browser, #383), the Allowance and the session
 * size. Its repertoires are the entries.
 */
export interface TrainingData extends PlainDay {
  readonly mode: TrainingMode;
  /** In the learn order (R-145). */
  readonly entries: readonly TrainingDataEntry[];
  /**
   * Every other repertoire the player trains, paused ones included, when
   * the session is scoped to one: where the browser finds the other held
   * repertoires that play a different move (S6 decision 6). Empty for
   * every repertoire.
   */
  readonly others: readonly TrainingDataOther[];
  /** Whether a learn pass draws its arrows (R-205). */
  readonly learnArrows: boolean;
  /** The player's daily review budget, for the done screen's forecast (R-300). */
  readonly reviewBudget: number;
  /** A review session offers a break after this many Reviews (R-303). */
  readonly breakEvery: number;
  /**
   * The coach notes on the own entries: a sharing coach's (R-107) or one a
   * fork kept (R-43, R-49), each named; no coach account id reaches the
   * browser. An assigned entry's notes are its comments (R-102).
   */
  readonly coachNotes: readonly OwnCoachNote[];
  /** The instant the snapshot was read at. */
  readonly now: Date;
  /**
   * Moves this browser learned whose results it still queues (#330 decision
   * 2), set by the training screen once mounted: the snapshot may have been
   * read before they reached the server. Never sent by the server.
   */
  readonly queued?: readonly TrackedMove[];
  /** The one variation or line a learn session teaches (R-206), when the URL names one. */
  readonly focus?: LearnFocus;
  /** A prep check's (R-326): a self-test over these moves only. */
  readonly prep?: PrepCheck;
}

/**
 * A prep check (R-326): the Player's side and the moves it asks, worked
 * out on the server (the browser never loads the opening table), in line
 * order, each once; none when the ticked openings meet no line any more.
 */
export interface PrepCheck {
  readonly side: Side;
  readonly items: readonly QueueItem[];
}
