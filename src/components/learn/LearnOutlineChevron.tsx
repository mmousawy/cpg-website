'use client';

import clsx from 'clsx';

import ChevronDownMicroSVG from 'public/icons/chevron-down-micro.svg';

type LearnOutlineChevronProps = {
  open: boolean;
  className?: string;
};

export default function LearnOutlineChevron({ open, className }: LearnOutlineChevronProps) {
  return (
    <ChevronDownMicroSVG
      className={clsx(
        'size-4 shrink-0 transition-transform duration-200 ease-out',
        open ? 'rotate-0' : '-rotate-90',
        className,
      )}
      aria-hidden
    />
  );
}
