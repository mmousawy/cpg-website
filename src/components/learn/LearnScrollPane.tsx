'use client';

import clsx from 'clsx';
import { createContext, useContext, useState, type ReactNode } from 'react';

import { learnMobilePageGutter } from './learnMobileChrome';

export const LearnScrollRootContext = createContext<HTMLDivElement | null>(null);

export function useLearnScrollRoot() {
  return useContext(LearnScrollRootContext);
}

type LearnScrollPaneProps = {
  children: ReactNode;
  className?: string;
};

/** Single overflow scroller for learn panes. Feeds `StickyScrollHeader` on mobile. */
export default function LearnScrollPane({ children, className }: LearnScrollPaneProps) {
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);

  return (
    <LearnScrollRootContext.Provider
      value={scrollEl}
    >
      <div
        ref={setScrollEl}
        className={clsx(
          'learn-scroll-pane flex h-full min-h-0 flex-1 flex-col overflow-x-clip overflow-y-auto',
          learnMobilePageGutter,
          className,
        )}
      >
        {children}
      </div>
    </LearnScrollRootContext.Provider>
  );
}
