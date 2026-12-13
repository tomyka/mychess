// The session bar under the training top bar (R-311 part 2): one segment
// per move the session holds (R-223: the total is fixed when the session
// starts, and a repeat adds none), the finished moves filled, the one asked
// now outlined, the rest empty. Above SEGMENTS_MAX moves the segments would
// be slivers, so the bar is one continuous track filled to the finished
// share. Decoration: the counter beside the title says the same in words.
import type { JSX } from 'react';
import { FRAME_TRACK } from './frame-classes';

/** Up to this many moves the segments keep a 2px gap; above, 1px. */
const WIDE_GAP_MAX = 40;

/** Up to this many moves the bar is segmented; above, one track. */
const SEGMENTS_MAX = 60;

type SegmentState = 'done' | 'current' | 'todo';

const SEGMENT_CLASS: Record<SegmentState, string> = {
  done: 'bg-learned',
  current: 'bg-surface ring-2 ring-learned ring-inset',
  todo: 'bg-border',
};

/** The segment at `index`: finished, asked now (the first unfinished), or to come. */
const stateOf = (index: number, done: number): SegmentState => {
  if (index < done) return 'done';
  return index === done ? 'current' : 'todo';
};

/** One continuous track, filled to the finished share. */
function Track({
  done,
  total,
}: {
  readonly done: number;
  readonly total: number;
}): JSX.Element {
  const share = total === 0 ? 0 : Math.min(1, done / total);
  return (
    <div
      data-bar="track"
      className="h-full w-full overflow-hidden rounded-pill bg-border"
    >
      <div
        className="h-full rounded-pill bg-learned"
        style={{ width: `${String(share * 100)}%` }}
      />
    </div>
  );
}

export interface SessionBarProps {
  /** The moves finished (R-223). */
  readonly done: number;
  /** The moves the session holds, fixed at its start (R-223). */
  readonly total: number;
}

/** The session's moves as segments, or as one track for a long session. */
export function SessionBar({ done, total }: SessionBarProps): JSX.Element {
  if (total === 0 || total > SEGMENTS_MAX)
    return (
      <div aria-hidden="true" className={FRAME_TRACK}>
        <Track done={done} total={total} />
      </div>
    );
  const gap = total > WIDE_GAP_MAX ? 'gap-px' : 'gap-0.5';
  return (
    <div aria-hidden="true" className={FRAME_TRACK}>
      <div data-bar="segments" className={`flex h-full w-full ${gap}`}>
        {Array.from({ length: total }, (_, index) => {
          const state = stateOf(index, done);
          return (
            <div
              key={index}
              data-state={state}
              className={`h-full min-w-0 flex-1 rounded-pill ${SEGMENT_CLASS[state]}`}
            />
          );
        })}
      </div>
    </div>
  );
}
