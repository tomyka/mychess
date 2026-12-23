import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import type { SearchParams } from '../../lib/routes';
import { readTrainingQuery } from '../../lib/routes/training-query';
import { requireOnboarded } from '../../server/session';
import { loadTraining } from '../../server/training';
import { TrainingScreen } from './training-screen';

// The training page (S6): `?mode=review|learn`, `&r=` to train one
// repertoire (R-142), and with learn `&variation=` to learn one variation
// (R-272); `?mode=prep` is a prep check (R-326). Signed-out visitors go to
// sign-in, new accounts to onboarding.
// The loader starts from the session account; a repertoire it does not
// train, or a malformed id, is 404. A variation the repertoire does not have
// plans nothing: the screen says every move there is learned.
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
