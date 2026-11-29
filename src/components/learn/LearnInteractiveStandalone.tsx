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
  learnMobileBelowHeadingIntro,
  learnMobileBodyPad,
  learnMobileScrollBottomPad,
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

  const lessonHref = `${routes.learn.url}/${entry.lessonSlug}`;
  const lessonTitle = lessonTitleForInteractive(entry);

  return (
    <LearnScrollPane>
      <LearnInteractiveStandaloneMobileHeader
        title={entry.title}
      />
      <div
        className={clsx(
          learnMobileBodyPad,
          learnMobileBelowHeadingIntro,
          learnDesktopBodyPad,
          'sm:px-6',
          learnMobileScrollBottomPad,
        )}
      >
        <header
          className="mx-auto mb-4 hidden w-full max-w-6xl sm:mb-6 sm:block sm:px-6"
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
              Interactives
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
            <Link
              href={lessonHref}
              prefetch={false}
              className="shrink-0 text-sm font-medium text-primary hover:underline"
            >
              Open in {lessonTitle}
            </Link>
          </div>
        </header>
        <p
          className="mx-auto mb-4 max-w-6xl text-sm sm:hidden"
        >
          <Link
            href={lessonHref}
            prefetch={false}
            className="font-medium text-primary hover:underline"
          >
            Open in {lessonTitle}
          </Link>
        </p>
        <div
          className="mx-auto flex w-full max-w-6xl flex-col sm:px-6"
        >
          <Interactive />
        </div>
      </div>
    </LearnScrollPane>
  );
}
