import { vilniusDay } from '@mychess/domain';
import type { JSX } from 'react';
import { readRepertoireQuery, type SearchParams } from '../../../../lib/routes';
import { assignedRepertoireData } from '../../../../server/assignment-pages';
import { requireOnboarded } from '../../../../server/session';
import { repertoireTraining } from '../../../../server/training';
import { AssignedView } from './assigned-view';

// A repertoire the player has from their coach (plan decision 11). The
// loader decides: not assigned to the session player now, forked, or a
// malformed id is 404 (plan decision 12). The view is keyed by version, so
// a coach's later edit opens afresh. The player trains it: the summary line
// has Review and Learn with its counts unless it is paused (R-142, R-46).
// It opens on the chapter list (R-275); `?chapter=` opens that chapter
// instead (the training screen's "Finish <chapter> first", R-270).
// Today is read here, so the server and the browser count the same days
// left to the deadline.
export default async function AssignedRepertoirePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const { id } = await params;
  const { chapterId } = readRepertoireQuery(await searchParams);
  const data = await assignedRepertoireData(id);
  const training = await repertoireTraining(
    await requireOnboarded(),
    data.repertoire.id,
  );
  return (
    <AssignedView
      key={data.repertoire.version}
      data={data}
      today={vilniusDay(new Date())}
      training={training}
      chapterId={chapterId}
    />
  );
}
