import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { readTrainingQuery, type SearchParams } from '../../lib/routes';
import { requireOnboarded } from '../../server/session';
import { loadTraining } from '../../server/training';
import { TrainingScreen } from './training-screen';

// The training page (S6): `?mode=review|learn`, `&r=` to train one
// repertoire (R-142), and with learn `&variation=` and `&line=` to learn one
// variation or one line of it (R-206). Signed-out visitors go to sign-in, new
// accounts to onboarding. The loader starts from the session account; a
// repertoire it does not train, or a malformed id, is 404. A variation or
// line the repertoire does not have plans nothing: the screen says every
// move there is learned.
export default async function TrainingPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const { mode, scope, focus } = readTrainingQuery(await searchParams);
  const data = await loadTraining(account, mode, scope, focus);
  if (data === undefined) notFound();
  return (
    <TrainingScreen
      data={data}
      accountId={account.id}
      repertoireId={scope.kind === 'repertoire' ? scope.repertoireId : null}
    />
  );
}
