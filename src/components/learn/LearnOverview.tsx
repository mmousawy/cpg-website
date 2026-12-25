import clsx from 'clsx';
import Link from 'next/link';

import { routes } from '@/config/routes';
import { learnInteractivesHubPath } from '@/content/learn/interactives/catalog';

import {
  learnDesktopOverviewPad,
  learnDesktopPageGutter,
  learnMobileBelowHeadingIntro,
  learnMobileBodyPad,
  learnMobileScrollBottomPad,
  learnHubOverviewColumnClass,
} from './learnMobileChrome';
import LearnMobileNavHeader from './LearnMobileNavHeader';
import { learnOutlineHubSummaryClass } from './outline/outlineStyles';
import LearnOutlineSections from './LearnOutlineSections';
import LearnScrollPane from './LearnScrollPane';

export default function LearnOverview() {
  return (
    <LearnScrollPane
      className={learnDesktopPageGutter}
    >
      <LearnMobileNavHeader
        title={routes.learn.hubLabel}
      />
      <div
        className={clsx(
          learnMobileBodyPad,
          learnMobileBelowHeadingIntro,
          learnDesktopOverviewPad,
          learnMobileScrollBottomPad,
          learnHubOverviewColumnClass,
        )}
      >
        <header
          className="mb-8 hidden sm:block"
        >
          <h1
            className="font-heading text-3xl font-semibold text-foreground sm:text-4xl"
          >
            {routes.learn.hubLabel}
          </h1>
          <p
            className={clsx(
              learnOutlineHubSummaryClass,
              'mt-3 text-base text-foreground/80 sm:text-lg',
            )}
          >
            Photography topics you can step through on a screen during a meetup, or browse on your own.
            Pick a topic from the list (live lessons open in the presenter beside this overview)
            or jump to{' '}
            <Link
              href={learnInteractivesHubPath()}
              prefetch={false}
              className="font-medium text-primary hover:underline"
            >
              interactive labs
            </Link>{' '}
            for hands-on tools on their own pages.
          </p>
        </header>
        <p
          className={clsx(
            learnOutlineHubSummaryClass,
            'mb-6 text-base text-foreground/80 sm:hidden',
          )}
        >
          Photography topics for meetups or self-study. Open a topic to present, or try{' '}
          <Link
            href={learnInteractivesHubPath()}
            prefetch={false}
            className="font-medium text-primary hover:underline"
          >
            interactive labs
          </Link>
          .
        </p>
        <LearnOutlineSections
          variant="overview"
        />
      </div>
    </LearnScrollPane>
  );
}
