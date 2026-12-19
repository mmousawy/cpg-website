'use client';

import clsx from 'clsx';
import Link from 'next/link';

import { learnOutline } from '@/content/learn/outline';

import LearnInteractivePreviewImage from '../LearnInteractivePreviewImage';

import OutlineItemList from './OutlineItemList';
import type { LearnOutlineSectionsProps } from './types';

type LearnOutlineOverviewProps = Pick<
  LearnOutlineSectionsProps,
  'activeSlug' | 'pathname' | 'onNavigate' | 'onTopicChosen'
>;

export default function LearnOutlineOverview({
  activeSlug = null,
  pathname = '',
  onNavigate,
  onTopicChosen,
}: LearnOutlineOverviewProps) {
  const itemListProps = {
    activeSlug,
    pathname,
    onNavigate,
    onTopicChosen,
  };

  return (
    <div
      className="flex flex-col gap-8 sm:gap-10"
    >
      {learnOutline.map((section) => {
        const sectionActive = section.path
          ? pathname === section.path || pathname.startsWith(`${section.path}/`)
          : false;

        return (
          <section
            key={section.title}
            className="flex flex-col gap-1.5"
          >
            {section.path ? (
              <Link
                href={section.path}
                prefetch={false}
                onClick={() => onNavigate?.()}
                className={clsx(
                  'block rounded-lg border border-border-color bg-background-light transition-colors hover:border-primary/40 hover:bg-background-medium',
                  section.imageSrc ? 'flex gap-3 px-3 py-3 sm:gap-4 sm:px-4 sm:py-4' : 'px-4 py-3',
                  sectionActive && 'border-primary/50 bg-primary/10',
                )}
                aria-current={sectionActive ? 'page' : undefined}
              >
                {section.imageSrc ? (
                  <LearnInteractivePreviewImage
                    src={section.imageSrc}
                    alt={section.imageAlt ?? section.title}
                    variant="thumb"
                  />
                ) : null}
                <div
                  className={clsx('min-w-0', section.imageSrc && 'flex-1')}
                >
                  <span
                    className="text-base font-medium text-foreground sm:text-lg"
                  >
                    {section.title}
                  </span>
                  {section.summary ? (
                    <p
                      className="mt-1 text-sm leading-relaxed text-foreground/75"
                    >
                      {section.summary}
                    </p>
                  ) : null}
                </div>
              </Link>
            ) : (
              <p
                className="text-sm font-semibold uppercase tracking-wide text-foreground sm:text-base"
              >
                {section.title}
              </p>
            )}
            <ul
              className="flex flex-col gap-2 sm:gap-3"
            >
              <OutlineItemList
                section={section}
                {...itemListProps}
              />
            </ul>
          </section>
        );
      })}
    </div>
  );
}
