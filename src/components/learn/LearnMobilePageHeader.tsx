'use client';

import clsx from 'clsx';
import type { ReactNode } from 'react';

import PageHeadingMobileSearch from '@/components/layout/PageHeadingMobileSearch';
import StickyScrollHeader from '@/components/layout/StickyScrollHeader';

import { useLearnScrollRoot } from './LearnScrollPane';

type LearnMobilePageHeaderProps = {
  title: ReactNode;
  /** Shown in the sticky row before search (e.g. Learn topics). Same slot as `PageHeading.mobileHeaderActions`. */
  actions?: ReactNode;
};

/** Mobile sticky page title. Same chrome as `PageHeading` on other routes. */
export default function LearnMobilePageHeader({ title, actions }: LearnMobilePageHeaderProps) {
  const scrollRoot = useLearnScrollRoot();

  return (
    <StickyScrollHeader
      className="sm:hidden"
      scrollRoot={scrollRoot}
    >
      <div
        className="flex w-full min-w-0 items-center gap-2"
      >
        <h1
          className="min-w-0 flex-1 truncate font-heading text-2xl font-bold text-foreground"
        >
          {title}
        </h1>
        <div
          className={clsx('flex shrink-0 items-center gap-2')}
        >
          {actions}
          <PageHeadingMobileSearch />
        </div>
      </div>
    </StickyScrollHeader>
  );
}
