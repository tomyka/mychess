'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useRef, type JSX } from 'react';
import { PRIMARY_BUTTON, QUIET_ACTION } from '../buttons';
import { CARD } from '../surfaces';

/**
 * The session break (R-303): offered after every `breakEvery` Reviews, so a
 * long session has a place to stop. Keep going resumes where the session
 * was; Stop for today leaves the rest for another time within the budget.
 * Focus moves to its heading when it appears.
 */
export function BreakPanel({
  reviewed,
  left,
}: {
  /** Reviews done in this session so far. */
  readonly reviewed: number;
  /** Reviews still in the session's queue. */
  readonly left: number;
}): JSX.Element {
  const t = useTranslations('training.break');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <section
      aria-labelledby="training-break"
      className={`${CARD} flex flex-col gap-3 p-6 text-center`}
    >
      <h2
        id="training-break"
        ref={heading}
        tabIndex={-1}
        className="text-2xl font-bold"
      >
        {t('title')}
      </h2>
      <p>{t('reviewed', { count: reviewed })}</p>
      <p className="text-fg-muted">{t('left', { count: left })}</p>
    </section>
  );
}

/** The break's two ways on, for the frame's bottom bar. */
export function BreakActions({
  backHref,
  onKeepGoing,
}: {
  readonly backHref: string;
  readonly onKeepGoing: () => void;
}): JSX.Element {
  const t = useTranslations('training.break');
  return (
    <>
      <button
        type="button"
        onClick={onKeepGoing}
        className={`${PRIMARY_BUTTON} grow basis-full lg:basis-auto`}
      >
        {t('keepGoing')}
      </button>
      <Link href={backHref} className={QUIET_ACTION}>
        {t('stop')}
      </Link>
    </>
  );
}
