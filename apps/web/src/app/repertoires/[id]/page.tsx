import type { JSX } from 'react';
import { readRepertoireQuery, type SearchParams } from '../../../lib/routes';
import { repertoirePageData } from '../../../server/repertoires';
import { RepertoireScreen } from './repertoire-screen';

// One repertoire (docs/design/repertoire-screen.md, section 2). Anything the
// account may not view, a malformed id included, is 404 (decision 12). The
// screen is keyed by version, so a reload after a stale save starts afresh.
// It opens on the variation list (R-275); `?variation=` opens that variation
// instead (after an import, its first new one), and a variation it does not
// have leaves it on the list. The owner trains it:
// the summary line has Review and Learn with its counts (R-142). Sharing,
// assigning and the other actions are on its Repertoire screen (R-226).
// Under the variation list, the gaps from the owner's own games (R-323).
export default async function RepertoirePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const { id } = await params;
  const { variationId } = readRepertoireQuery(await searchParams);
  const {
    repertoire,
    graph,
    notes,
    names,
    coachNotes,
    forkNotes,
    training,
    gaps,
  } = await repertoirePageData(id);
  return (
    <RepertoireScreen
      key={repertoire.version}
      repertoire={repertoire}
      graph={graph}
      notes={notes}
      names={names}
      variationId={variationId}
      coachNotes={coachNotes}
      forkNotes={forkNotes}
      training={training}
      gaps={gaps}
    />
  );
}
