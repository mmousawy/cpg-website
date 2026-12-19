import clsx from 'clsx';
import Link from 'next/link';

import { learnInteractivesHubPath } from '@/content/learn/interactives/catalog';

import {
  learnDesktopOverviewPad,
  learnDesktopPageGutter,
  learnMobileBelowHeadingIntro,
  learnMobileBodyPad,
  learnMobileScrollBottomPad,
  learnOverviewColumnClass,
} from './learnMobileChrome';
import LearnMobileNavHeader from './LearnMobileNavHeader';
import LearnOutlineSections from './LearnOutlineSections';
import LearnScrollPane from './LearnScrollPane';

export default function LearnOverview() {
  return (
    <LearnScrollPane
      className={learnDesktopPageGutter}
    >
      <LearnMobileNavHeader
        title="Learn"
      />
      <div
        className={clsx(
          learnMobileBodyPad,
          learnMobileBelowHeadingIntro,
          learnDesktopOverviewPad,
          learnMobileScrollBottomPad,
          learnOverviewColumnClass,
        )}
      >
        <header
          className="mb-8 hidden sm:block"
        >
          <h1
            className="font-heading text-3xl font-semibold text-foreground sm:text-4xl"
          >
            Learn
          </h1>
          <p
            className="mt-3 text-base leading-relaxed text-foreground/80 sm:text-lg"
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
          className="mb-6 text-base leading-relaxed text-foreground/80 sm:hidden"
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
