import type { JSX } from 'react';
import { CardSkeletons } from '../card-skeletons';
import { CONTENT } from '../surfaces';
import { GamesHeader } from './games-header';

/** My games while it loads: its header, then the controls' and rows' shapes. */
export default function GamesLoading(): JSX.Element {
  return (
    <main aria-busy="true" className={`${CONTENT} gap-6`}>
      <GamesHeader current="mine" />
      <CardSkeletons sizes={['h-11', 'h-64']} />
    </main>
  );
}
