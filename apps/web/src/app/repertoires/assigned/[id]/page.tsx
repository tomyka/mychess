import { vilniusDay } from '@mychess/domain';
import type { JSX } from 'react';
import { readRepertoireQuery, type SearchParams } from '../../../../lib/routes';
import { assignedRepertoireData } from '../../../../server/assignment-pages';
import { repertoireGaps } from '../../../../server/game-gaps';
import { requireOnboarded } from '../../../../server/session';
import { repertoireTraining } from '../../../../server/training';
import { AssignedView } from './assigned-view';

// A repertoire the player has from their coach (plan decision 11). The
// loader decides: not assigned to the session player now, forked, or a
// malformed id is 404 (plan decision 12). The view is keyed by version, so
// a coach's later edit opens afresh. The player trains it: the summary line
// has Review and Learn with its counts unless it is paused (R-142, R-46).
// It opens on the variation list (R-275); `?variation=` opens that variation
// instead (the training screen's "Finish <variation> first", R-270).
// Today is read here, so the server and the browser count the same days
// left to the deadline. Under the variation list, the gaps from the
// player's own games, read-only (R-323, R-21).
export default async function AssignedRepertoirePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const { id } = await params;
  const { variationId } = readRepertoireQuery(await searchParams);
  const data = await assignedRepertoireData(id);
  const account = await requireOnboarded();
  const training = await repertoireTraining(
    account,
    data.repertoire.id,
    data.deadline,
  );
  return (
    <AssignedView
      key={data.repertoire.version}
      data={data}
      today={vilniusDay(new Date())}
      training={training}
      variationId={variationId}
      gaps={await repertoireGaps({
        accountId: account.id,
        repertoireId: data.repertoire.id,
        version: data.repertoire.version,
        graph: data.graph,
      })}
    />
  );
}
