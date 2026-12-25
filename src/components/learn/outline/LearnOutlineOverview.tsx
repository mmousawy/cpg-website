'use client';

import clsx from 'clsx';
import Link from 'next/link';

import { learnOutline } from '@/content/learn/outline';

import LearnTopicIllustration from '../LearnTopicIllustration';

import OutlineItemList from './OutlineItemList';
import {
  learnOutlineHubSectionGridClass,
  learnOutlineHubSummaryClass,
} from './outlineStyles';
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
      className={learnOutlineHubSectionGridClass}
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
              className="flex min-w-0 flex-1 flex-col"
            >
              <h2
                className={clsx(
                  'font-heading text-xl font-semibold leading-tight text-foreground transition-colors sm:text-2xl',
                  section.path && 'group-hover:text-primary',
                  sectionActive && 'text-primary',
                )}
              >
                {section.title}
              </h2>
              {section.summary ? (
                <p
                  className={clsx(
                    learnOutlineHubSummaryClass,
                    'text-sm leading-snug text-foreground/70 sm:text-base',
                  )}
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
            className="learn-outline-hub-section relative flex min-w-0 flex-col gap-3"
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
