import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { readRepertoiresQuery, type SearchParams } from '../../../lib/routes';
import { repertoireCards } from '../../../server/repertoire-cards';
import { requireOnboarded } from '../../../server/session';
import { CONTENT } from '../../surfaces';
import { StatusLine } from '../../status-line';
import { NewRepertoire } from '../new-repertoire';
import { RepertoireList } from '../repertoire-list';

/** After a delete, the repertoire page comes here with `?deleted=1`. */
function DeletedNotice({ shown }: { readonly shown: boolean }): JSX.Element {
  const t = useTranslations('repertoires.manage');
  return <StatusLine text={shown ? t('deleted') : null} tone="success" />;
}

// In the (list) route group so its loading.tsx wraps this page alone: a
// streamed child page answers 200 even when it is not found (#331).
// My repertoires (spec 2026-11-30 "Repertoire cards"): New and Import PGN
// in the header, then the session account's cards (its own repertoires and
// those assigned to it) under the side filter, split into "Needs you
// today" and "Up to date" (R-242).
export default async function RepertoiresPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const [cards, query] = await Promise.all([
    repertoireCards(account),
    searchParams,
  ]);
  const { deleted, side } = readRepertoiresQuery(query);
  // With no repertoire at all, the list is its one empty line, above the
  // open form; otherwise the form opens above the list (spec).
  const empty = cards.length === 0;
  const list = <RepertoireList cards={cards} side={side} now={new Date()} />;
  return (
    <main className={`${CONTENT} gap-4`}>
      <NewRepertoire startOpen={empty}>
        <DeletedNotice shown={deleted} />
        {empty ? list : null}
      </NewRepertoire>
      {empty ? null : list}
    </main>
  );
}
