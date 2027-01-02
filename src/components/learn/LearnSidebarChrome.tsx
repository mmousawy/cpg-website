'use client';

import clsx from 'clsx';
import Link from 'next/link';

import { routes } from '@/config/routes';

import PanelLeftCloseIcon from 'public/icons/panel-left-close.svg';

type LearnSidebarChromeProps = {
  onLearnOverview: boolean;
  onCollapse: () => void;
};

export default function LearnSidebarChrome({
  onLearnOverview,
  onCollapse,
}: LearnSidebarChromeProps) {
  return (
    <header
      className="shrink-0 border-b border-border-color bg-background-light px-3 py-2.5"
    >
      <div
        className="relative flex min-w-0 items-center pr-9"
      >
        <Link
          href={routes.learn.url}
          prefetch={false}
          className={clsx(
            'rounded-lg px-2 py-1 font-heading text-base font-semibold transition-colors',
            onLearnOverview ? 'text-primary' : 'text-foreground hover:text-primary',
          )}
          aria-current={onLearnOverview ? 'page' : undefined}
        >
          {routes.learn.hubLabel}
        </Link>
        <button
          type="button"
          onClick={onCollapse}
          className={clsx(
            'absolute top-1/2 right-0 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg',
            'text-foreground/60 transition-colors hover:bg-background-medium hover:text-foreground',
          )}
          aria-label="Collapse learn sidebar"
        >
          <PanelLeftCloseIcon
            className="size-5 shrink-0 fill-current"
            aria-hidden
          />
        </button>
      </div>
    </header>
  );
}
