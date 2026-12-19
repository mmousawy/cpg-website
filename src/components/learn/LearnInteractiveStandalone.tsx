'use client';

import clsx from 'clsx';
import Link from 'next/link';

import { routes } from '@/config/routes';
import {
  getLearnInteractiveEntry,
  learnInteractivesHubPath,
  lessonTitleForInteractive,
} from '@/content/learn/interactives/catalog';
import type { LearnInteractiveId } from '@/content/learn/interactives/registry';
import { learnInteractives } from '@/content/learn/interactives/registry';

import {
  learnDesktopBodyPad,
  learnDesktopPageGutter,
  learnMobileBelowHeadingIntro,
  learnMobileBodyPad,
  learnMobileScrollBottomPad,
  learnWideColumnClass,
} from './learnMobileChrome';
import LearnInteractiveStandaloneMobileHeader from './LearnInteractiveStandaloneMobileHeader';
import LearnScrollPane from './LearnScrollPane';

type LearnInteractiveStandaloneProps = {
  interactiveId: LearnInteractiveId;
};

export default function LearnInteractiveStandalone({
  interactiveId,
}: LearnInteractiveStandaloneProps) {
  const entry = getLearnInteractiveEntry(interactiveId);
  const Interactive = learnInteractives[interactiveId];

  if (!entry) {
    return null;
  }

  const lessonSlug = entry.lessonSlug;
  const lessonHref = lessonSlug ? `${routes.learn.url}/${lessonSlug}` : null;
  const lessonTitle = lessonTitleForInteractive(entry);
  const isFieldCamera = interactiveId === 'thin-lens-rays';
  const contentColumnClass = isFieldCamera
    ? 'mx-auto w-full max-w-7xl'
    : learnWideColumnClass;

  return (
    <LearnScrollPane
      className={learnDesktopPageGutter}
    >
      <LearnInteractiveStandaloneMobileHeader
        title={entry.title}
      />
      <div
        className={clsx(
          learnMobileBodyPad,
          learnMobileBelowHeadingIntro,
          learnDesktopBodyPad,
          learnMobileScrollBottomPad,
          contentColumnClass,
        )}
      >
        <header
          className="mb-4 hidden sm:mb-6 sm:block"
        >
          <p
            className="text-sm font-medium text-foreground/60"
          >
            <Link
              href={routes.learn.url}
              prefetch={false}
              className="text-primary hover:underline"
            >
              Learn
            </Link>
            {' '}
            /{' '}
            <Link
              href={learnInteractivesHubPath()}
              prefetch={false}
              className="text-primary hover:underline"
            >
              Interactive labs
            </Link>
          </p>
          <div
            className="mt-1 flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
          >
            <h1
              className="font-heading text-2xl font-semibold text-foreground"
            >
              {entry.title}
            </h1>
            {lessonHref && lessonTitle ? (
              <Link
                href={lessonHref}
                prefetch={false}
                className="shrink-0 text-sm font-medium text-primary hover:underline"
              >
                From lesson: {lessonTitle}
              </Link>
            ) : null}
          </div>
        </header>
        {lessonHref && lessonTitle ? (
          <p
            className="mb-4 text-sm sm:hidden"
          >
            <Link
              href={lessonHref}
              prefetch={false}
              className="font-medium text-primary hover:underline"
            >
              From lesson: {lessonTitle}
            </Link>
          </p>
        ) : null}
        <div
          className="flex w-full flex-col"
        >
          <Interactive />
        </div>
      </div>
    </LearnScrollPane>
  );
}
