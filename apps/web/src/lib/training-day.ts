// The training page's plain data as chess's training day, for the
// browser's drills: the codec decodes the day (lib/day-codec.ts) over the
// page's entries; this adds the focus the page names and the moves the
// browser still queues. The rules of what is due, what may be learned and
// where the repertoires stand are chess's (training-day).
import { withLearned, type TrainingDay } from '@mychess/chess';
import { dayStart } from '@mychess/domain';
import { decodeDay, type DayData } from './day-codec';
import type { TrainingData } from './training-data';

/** The training day `data` holds, caught up with the moves still queued. */
export function dayOf(
  data: Pick<
    TrainingData,
    keyof DayData | 'entries' | 'now' | 'queued' | 'focus'
  >,
): TrainingDay {
  const repertoires = data.entries.map(({ id, graph, active }) => ({
    id,
    graph,
    active,
  }));
  const day: TrainingDay = {
    ...decodeDay(data, repertoires),
    ...(data.focus === undefined ? {} : { focus: data.focus }),
  };
  return data.queued === undefined
    ? day
    : withLearned(day, data.queued, dayStart(data.now));
}
