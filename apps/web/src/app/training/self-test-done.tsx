'use client';

// A self-test's done screen (R-321, #514): the score as "N of M right",
// the moves missed, each by the line that leads to it and its variation,
// and the ways on: the missed moves again, or Done. Nothing here reads or
// changes the Player's training: the test changed nothing.
import {
  lineText,
  numbering,
  type MissedMove,
  type SelfTestScore,
  type Side,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useRef, type JSX } from 'react';
import { PRIMARY_BUTTON, QUIET_ACTION } from '../buttons';
import { CARD } from '../surfaces';

/** A variation's title by its repertoire and id; null when it has none. */
export type VariationTitleOf = (
  repertoireId: string,
  variationId: string,
) => string | null;

export interface SelfTestDoneProps {
  readonly score: SelfTestScore;
  readonly variationTitle: VariationTitleOf;
  /** A prep check's side (R-326): named over the score, Done explained under it. */
  readonly prepSide?: Side | undefined;
}

/** One missed move: its line, numbered from its root, and its variation. */
function Missed({
  missed,
  variationTitle,
}: {
  readonly missed: MissedMove;
  readonly variationTitle: VariationTitleOf;
}): JSX.Element {
  const { line, item } = missed;
  const title = variationTitle(item.repertoireId, line.variationId);
  return (
    <li className="flex flex-col">
      <span className="tabular-nums">
        {lineText(line.moves, numbering(line.rootKey))}
      </span>
      {title === null ? null : (
        <span className="text-sm text-fg-muted">{title}</span>
      )}
    </li>
  );
}

/** What the score says under it: the missed moves, none, or nothing answered. */
function MissedList({ score, variationTitle }: SelfTestDoneProps): JSX.Element {
  const t = useTranslations('training.test');
  if (score.answered === 0) return <p className="text-center">{t('none')}</p>;
  if (score.missed.length === 0)
    return <p className="text-center">{t('allRight')}</p>;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold">{t('missed')}</h3>
      <ol className="flex flex-col gap-2">
        {score.missed.map((m) => (
          <Missed
            key={`${m.item.repertoireId} ${m.item.key}`}
            missed={m}
            variationTitle={variationTitle}
          />
        ))}
      </ol>
    </div>
  );
}

/**
 * The self-test's done panel: its score and the moves missed. Focus moves
 * to its heading when it appears, as the Done summary's does.
 */
export function SelfTestDone(props: SelfTestDoneProps): JSX.Element {
  const t = useTranslations('training.test');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const { score, prepSide } = props;
  const { right, answered } = score;
  return (
    <section
      aria-labelledby="self-test-done"
      className={`${CARD} flex flex-col gap-4 p-6`}
    >
      {prepSide === undefined ? null : (
        <p className="text-center text-sm text-fg-muted">
          {t(`prep.${prepSide}`)}
        </p>
      )}
      <h2
        id="self-test-done"
        ref={heading}
        tabIndex={-1}
        className="text-center text-2xl font-bold"
      >
        {t('title')}
      </h2>
      <p className="text-center text-xl font-semibold tabular-nums">
        {t('score', { right, answered })}
      </p>
      <MissedList {...props} />
      {prepSide === undefined ? null : (
        <p className="text-sm text-fg-muted">{t('prep.back')}</p>
      )}
    </section>
  );
}

/**
 * The self-test's ways on, for the bottom bar: the missed moves tested
 * again while there are any, the main button, then Done back to where the
 * Player came from. There is no Practice: a missed move may be untracked.
 */
export function SelfTestActions({
  missed,
  back,
  onRetest,
}: {
  readonly missed: number;
  readonly back: string;
  readonly onRetest: () => void;
}): JSX.Element {
  const t = useTranslations('training.test');
  return (
    <>
      {missed > 0 ? (
        <button
          type="button"
          onClick={onRetest}
          className={`${PRIMARY_BUTTON} grow basis-full lg:basis-auto`}
        >
          {t('again')}
        </button>
      ) : null}
      <Link
        href={back}
        className={missed > 0 ? QUIET_ACTION : `${PRIMARY_BUTTON} grow`}
      >
        {t('done')}
      </Link>
    </>
  );
}
