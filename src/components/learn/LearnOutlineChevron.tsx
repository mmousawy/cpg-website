'use client';

import clsx from 'clsx';

import ChevronDownSVG from 'public/icons/chevron-down.svg';

type LearnOutlineChevronProps = {
  open: boolean;
  className?: string;
};

export default function LearnOutlineChevron({ open, className }: LearnOutlineChevronProps) {
  return (
    <ChevronDownSVG
      className={clsx(
        'size-3.5 shrink-0 fill-current transition-transform duration-200 ease-out',
        open ? 'rotate-0' : '-rotate-90',
        className,
      )}
      aria-hidden
    />
  );
}
