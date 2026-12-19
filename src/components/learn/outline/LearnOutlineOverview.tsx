'use client';

import clsx from 'clsx';
import Link from 'next/link';

import { learnOutline } from '@/content/learn/outline';

import LearnTopicIllustration from '../LearnTopicIllustration';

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
      className="flex flex-col gap-10 sm:gap-12"
    >
      {learnOutline.map((section) => {
        const sectionActive = section.path
          ? pathname === section.path || pathname.startsWith(`${section.path}/`)
          : false;

        const heading = (
          <>
            <LearnTopicIllustration
              path={section.path}
            />
            <div
              className="min-w-0 flex-1"
            >
              <h2
                className={clsx(
                  'font-heading text-xl font-semibold text-foreground transition-colors sm:text-2xl',
                  section.path && 'group-hover:text-primary',
                  sectionActive && 'text-primary',
                )}
              >
                {section.title}
              </h2>
              {section.summary ? (
                <p
                  className="mt-1 text-sm leading-relaxed text-foreground/70 sm:text-base"
                >
                  {section.summary}
                </p>
              ) : null}
            </div>
          </>
        );

        return (
          <section
            key={section.title}
            className="relative flex flex-col gap-3 before:absolute before:top-12 before:bottom-0 before:left-6 before:w-px before:bg-linear-to-b before:from-border-color before:to-background sm:before:top-14 sm:before:left-7"
          >
            {section.path ? (
              <Link
                href={section.path}
                prefetch={false}
                onClick={() => onNavigate?.()}
                className={clsx(
                  'group flex items-start gap-3 rounded-lg outline-offset-4 sm:gap-4',
                  sectionActive && 'text-primary',
                )}
                aria-current={sectionActive ? 'page' : undefined}
              >
                {heading}
              </Link>
            ) : (
              <div
                className="flex items-start gap-3 sm:gap-4"
              >
                {heading}
              </div>
            )}
            <ul
              className="flex flex-col gap-2 pl-[3.75rem] sm:gap-2.5 sm:pl-[4.5rem]"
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
