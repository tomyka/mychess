'use client';

// The drill core (#384): what both drills do the same way around their
// session. It keeps the drill's state with its frame drawn on the board,
// ends each answer's flash in time, takes moves from the board (a refused
// piece put back), records each step's result with the clock's id and
// time (R-60), holds a right answer for its flash or, while its Coach notes or the other answers wait
// to be read, until Next (R-174, #330 decision 4), lets the opponent's move (or a
// lead-in move, R-282, or a review's replayed line, R-308) slide in, reads where the player's day stands, and once the session is
// over offers its next steps, Continue starting it again. A drill supplies
// only its rules: how it starts, what it asks, how a move is answered, what
// comes next and what it offers when done.
import {
  dayStanding,
  forecast,
  reviewedToday,
  reviewLimits,
  trainingProgress,
  type BoardMove,
  type DayStanding,
  type RepertoireMove,
  type TrainingDay,
  type TrainingProgress,
} from '@mychess/chess';
import { dayEnd, dayStart } from '@mychess/domain';
import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import type { TrainingData } from '../../lib/training-data';
import { MOVE_DURATION, type BoardView } from '../board/board-config';
import { putBack, type DrillCore, type Step } from './drill-core';
import { useDrillBoard } from './drill-board';
import type { Color, DrillFrame, Flash } from './drill-frame';
import {
  FEEDBACK_MS,
  useMoveInput,
  useTimer,
  type DrillClock,
  type MoveInput,
} from './drill-input';
import {
  drillNotices,
  hasNotices,
  namedOf,
  type DrillNotices,
} from './drill-notices';
import type { DoneOffer } from './done-offer';
import type { ItemIds } from './session-header';
import type { ResultSync } from './use-result-sync';

/** The move whose notices show now (R-174, R-54). */
interface Noticed {
  readonly move: RepertoireMove | undefined;
  /** Do they hold a right answer until Next? */
  readonly holds: boolean;
}

/** What a drill supplies: module functions, so the drill keeps them. */
export interface DrillRules<S extends DrillCore> {
  /** The drill on the page's training day, at `now`. */
  readonly start: (c: {
    readonly day: TrainingDay;
    readonly data: TrainingData;
    readonly now: Date;
  }) => S;
  /** What the drill shows now. */
  readonly frameOf: (s: S) => DrillFrame;
  /** The player's legal `move`, answered at `now`. */
  readonly play: (s: S, move: BoardMove, now: Date) => Step<S>;
  readonly noticed: (s: S) => Noticed;
  /** A right answer is on the board, before what comes next. */
  readonly answeredRight: (s: S) => boolean;
  /** What comes after a right answer, at `now`. */
  readonly onward: (s: S, day: TrainingDay, now: Date) => S;
  /** A move played for the player (the opponent's, or a lead-in's) slides in; the board waits for it. */
  readonly sliding: (s: S) => boolean;
  /**
   * Tells one slide from the next when moves slide in one after another
   * (a learn lead-in, R-282): a new number restarts the slide's timer.
   */
  readonly slideKey?: (s: S) => number;
  /**
   * How long the slide takes, in ms: a move's animation by default, a
   * review's replay step (R-308) is longer.
   */
  readonly slideMs?: (s: S) => number;
  /** Once it has slid in. */
  readonly slid: (s: S) => S;
  /** The session is over: the Done state shows. */
  readonly isDone: (s: S) => boolean;
  /** What a finished session offers, `due` when its Reviews leave moves due now. */
  readonly offer: (c: {
    readonly day: TrainingDay;
    readonly due: boolean;
  }) => DoneOffer;
}

/** The drill as its component draws it. */
export interface Drill<S> extends MoveInput, DrillNotices {
  readonly state: S;
  readonly view: BoardView;
  /** The item drilled, by its ids, for the header's context line (R-224). */
  readonly item: ItemIds;
  /** The side asked to move, also while a wrong move is held (#381). */
  readonly toMove: Color;
  /**
   * On to what comes next, once a right answer's notices hold the drill;
   * null otherwise, the drill then going on by itself.
   */
  readonly next: (() => void) | null;
  /** Where the repertoires stand now, by the drill's Reviews. */
  readonly progress: () => TrainingProgress;
  /** Where the player's day stands now (#319). */
  readonly standing: () => DayStanding;
  /**
   * The Reviews on each of the next 7 days from tomorrow at `budget` a
   * day, the backlog carried forward (R-303).
   */
  readonly forecast: (budget: number) => number[];
  /** Once the session is over, the next steps it offers; null while it runs. */
  readonly done: DoneOffer | null;
  /**
   * Continue: a new session at the clock's time, from the training day
   * with the drill's Reviews (R-62, R-78).
   */
  readonly restart: () => void;
}

/** The core of a drill, with what the drill adds its own steps through. */
export interface DrillCoreHook<S> {
  readonly drill: Drill<S>;
  /** The page's training day. */
  readonly day: TrainingDay;
  /** Takes `step` at the clock's time: records its result, keeps its state. */
  readonly take: (step: (s: S, now: Date) => Step<S>) => void;
}

/** What a drill runs on: the page's data and its training day, decoded once. */
export interface DrillSource {
  readonly data: TrainingData;
  /** `data`'s training day, as the screen decoded it (dayOf). */
  readonly day: TrainingDay;
}

export interface DrillContext extends DrillSource {
  /** Each result is queued here and synced (R-60). */
  readonly sync: ResultSync;
  readonly clock: DrillClock;
}

type SetState<S> = Dispatch<SetStateAction<S>>;

/** Ends each flash after its time, unless a newer one took its place. */
function useUnflash<S extends DrillCore>(
  flash: Flash | null,
  setState: SetState<S>,
): void {
  const unflash = useMemo(
    () => () => {
      setState((s) => (s.flash === flash ? { ...s, flash: null } : s));
    },
    [setState, flash],
  );
  useTimer(flash !== null, FEEDBACK_MS, unflash);
}

/**
 * The timed steps: a right answer goes on after its flash unless `held`,
 * and a move played for the player slides in. Returns the step on, for Next.
 */
function useDrillTimers<S extends DrillCore>(
  rules: DrillRules<S>,
  state: S,
  setState: SetState<S>,
  c: { readonly day: TrainingDay; readonly clock: DrillClock; held: boolean },
): () => void {
  const { day, clock } = c;
  const onward = useMemo(
    () => () => {
      const now = clock.now();
      setState((s) => rules.onward(s, day, now));
    },
    [rules, setState, day, clock],
  );
  useTimer(rules.answeredRight(state) && !c.held, FEEDBACK_MS, onward);
  const slid = useMemo(
    () => () => {
      setState(rules.slid);
    },
    [rules, setState],
  );
  useTimer(
    rules.sliding(state),
    rules.slideMs?.(state) ?? MOVE_DURATION,
    slid,
    rules.slideKey?.(state),
  );
  return onward;
}

/** How many days ahead the done screen forecasts (R-303). */
const FORECAST_DAYS = 7;

/**
 * The Reviews left in today's budget once `reviews` are graded at `now`
 * (R-300): the budget less the moves reviewed in the player's day.
 */
const reviewsLeft = (
  data: Pick<TrainingData, 'reviewBudget'>,
  reviews: TrainingDay['reviews'],
  now: Date,
): number =>
  reviewLimits(
    data.reviewBudget,
    reviewedToday(reviews.values(), { start: dayStart(now), end: dayEnd(now) }),
  ).reviews;

/** Where the player's day stands by `reviews`, read at the clock's time. */
function dayView(
  day: TrainingDay,
  reviews: TrainingDay['reviews'],
  clock: DrillClock,
  data: Pick<TrainingData, 'reviewBudget'>,
): Pick<Drill<unknown>, 'progress' | 'standing' | 'forecast'> {
  const progressAt = (now: Date) =>
    trainingProgress({ repertoires: day.repertoires, reviews }, now);
  return {
    progress: () => progressAt(clock.now()),
    standing: () => {
      const now = clock.now();
      return dayStanding(
        progressAt(now),
        dayEnd(now),
        reviewsLeft(data, reviews, now),
      );
    },
    forecast: (budget) => {
      const now = clock.now();
      const today = { start: dayStart(now), end: dayEnd(now) };
      return forecast(reviews.values(), budget, today, FORECAST_DAYS + 1).slice(
        1,
      );
    },
  };
}

/** The drill's notices now, and whether they hold its right answer. */
function useNotices<S extends DrillCore>(
  rules: DrillRules<S>,
  data: TrainingData,
  state: S,
  repertoireId: string | undefined,
): { readonly notices: DrillNotices; readonly held: boolean } {
  const named = useMemo(() => namedOf(data), [data]);
  const { move, holds } = rules.noticed(state);
  const notices = drillNotices(data, named, repertoireId, move);
  const held = rules.answeredRight(state) && holds && hasNotices(notices);
  return { notices, held };
}

/** The drill over `rules`, on `c.data`'s training day. */
export function useDrill<S extends DrillCore>(
  rules: DrillRules<S>,
  c: DrillContext,
): DrillCoreHook<S> {
  const { data, day, sync, clock } = c;
  const [state, setState] = useState(() =>
    rules.start({ day, data, now: clock.now() }),
  );
  const frame = useMemo(() => rules.frameOf(state), [rules, state]);
  const { notices, held } = useNotices(rules, data, state, frame.repertoireId);
  const onward = useDrillTimers(rules, state, setState, { day, clock, held });
  const { view, legal } = useDrillBoard(data, frame);
  useUnflash(state.flash, setState);
  const take = (step: (s: S, now: Date) => Step<S>): void => {
    const now = clock.now();
    const { state: after, result } = step(state, now);
    if (result !== null)
      sync.record({ resultId: clock.newId(), ...result, answeredAt: now });
    setState(after);
  };
  const input = useMoveInput({
    legal,
    canPlay: frame.playable,
    play(move) {
      take((s, now) => rules.play(s, move, now));
    },
    putBack() {
      setState(putBack);
    },
  });
  const days = dayView(day, state.reviews, clock, data);
  const drill: Drill<S> = {
    ...input,
    ...notices,
    ...days,
    state,
    view,
    item: frame,
    toMove: frame.toMove,
    next: held ? onward : null,
    done: rules.isDone(state)
      ? rules.offer({
          day,
          // Continue only while today's budget has Reviews left (R-300):
          // the standing is `budgetSpent` otherwise.
          due: days.standing().kind === 'due',
        })
      : null,
    restart() {
      take(restarted(rules, day, data));
    },
  };
  return { drill, day, take };
}

/**
 * A new session from `day` with the drill's Reviews, at a new revision so
 * the board takes its position.
 */
const restarted =
  <S extends DrillCore>(
    rules: DrillRules<S>,
    day: TrainingDay,
    data: TrainingData,
  ) =>
  (s: S, now: Date): Step<S> => ({
    state: {
      ...rules.start({
        day: {
          ...day,
          reviews: s.reviews,
          limits: { reviews: reviewsLeft(data, s.reviews, now) },
        },
        data,
        now,
      }),
      revision: s.revision + 1,
    },
    result: null,
  });
