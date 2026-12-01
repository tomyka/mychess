import type { JSX } from 'react';
import { CardSkeletons } from '../card-skeletons';
import { CONTENT } from '../surfaces';
import { GamesHeader } from './games-header';

/** My games while it loads: its header, then three row-sized cards. */
export default function GamesLoading(): JSX.Element {
  return (
    <main aria-busy="true" className={`${CONTENT} gap-6`}>
      <GamesHeader withAdd={false} />
      <CardSkeletons sizes={['h-24', 'h-24', 'h-24']} />
    </main>
  );
}
