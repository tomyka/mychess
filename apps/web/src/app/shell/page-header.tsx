'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';
import { BACK_BUTTON } from '../buttons';
import { BACK_ICON, Icon } from '../line-icon';
import { HeaderAccountMenu } from './account-menu';

/** An inner page's parent: where its way back leads, and its name. */
export interface BackTarget {
  readonly href: string;
  readonly parent: string;
}

/**
 * A page's title row (#381). An inner page names its parent and links to
 * it by href (a shared link still has a way up). On a phone the row also
 * carries the account menu on any page but a tab's own (HeaderAccountMenu),
 * as the shell's top row is collapsed there: the 404 too, which has no way
 * back (#400). The title never wraps to make room for the actions: they
 * move under it instead (R-311).
 */
export function PageHeader({
  back,
  title,
  titleId,
  actions,
  children,
}: {
  readonly back?: BackTarget;
  readonly title: string;
  /** Lets a button name what it acts on (aria-describedby). */
  readonly titleId?: string;
  /**
   * The page's own actions, at the end of the title row (Invite a player);
   * under the title when they do not fit beside it.
   */
  readonly actions?: ReactNode;
  /** A line under the title (an intro), if any. */
  readonly children?: ReactNode;
}): JSX.Element {
  const t = useTranslations('nav');
  return (
    <header className="flex flex-col gap-1">
      {/* The title keeps its row: on a phone the actions always go under
          it, so they never squeeze it into two lines (R-311); from sm they
          sit beside it and wrap under only when they do not fit. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-auto basis-full items-center gap-2 sm:basis-auto">
          {back === undefined ? null : (
            <Link
              href={back.href}
              aria-label={t('back', { parent: back.parent })}
              className={BACK_BUTTON}
            >
              <Icon path={BACK_ICON} className="size-6" />
            </Link>
          )}
          <h1
            id={titleId}
            className="min-w-0 flex-auto font-display text-2xl font-bold break-words sm:text-3xl"
          >
            {title}
          </h1>
          <HeaderAccountMenu />
        </div>
        {actions === undefined ? null : (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
      {children}
    </header>
  );
}
