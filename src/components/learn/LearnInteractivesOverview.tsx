import clsx from 'clsx';
import Link from 'next/link';

import { routes } from '@/config/routes';
import { learnInteractiveCatalog } from '@/content/learn/interactives/catalog';

import LearnInteractiveCatalogCard from './LearnInteractiveCatalogCard';
import {
  learnDesktopOverviewPad,
  learnDesktopPageGutter,
  learnMobileBodyPad,
  learnMobileScrollBottomPad,
  learnOverviewColumnClass,
} from './learnMobileChrome';
import LearnInteractivesOverviewMobileHeader from './LearnInteractivesOverviewMobileHeader';
import LearnScrollPane from './LearnScrollPane';

export default function LearnInteractivesOverview() {
  return (
    <LearnScrollPane
      className={learnDesktopPageGutter}
    >
      <LearnInteractivesOverviewMobileHeader />
      <div
        className={clsx(
          learnMobileBodyPad,
          learnDesktopOverviewPad,
          learnMobileScrollBottomPad,
          learnOverviewColumnClass,
        )}
      >
        <header
          className="mb-8 hidden sm:block"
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
            / Interactive labs
          </p>
          <h1
            className="mt-2 font-heading text-3xl font-semibold text-foreground sm:text-4xl"
          >
            Interactive labs
          </h1>
          <p
            className="mt-3 text-base leading-relaxed text-foreground/80 sm:text-lg"
          >
            Hands-on diagrams and simulators from the lessons, on their own pages. Useful when you
            want to explore without stepping through every slide.
          </p>
        </header>

        <ul
          className="flex flex-col gap-3 sm:gap-4"
        >
          {learnInteractiveCatalog.map((entry, index) => (
            <li
              key={entry.id}
            >
              <LearnInteractiveCatalogCard
                entry={entry}
                priorityImage={index === 0}
              />
            </li>
          ))}
        </ul>
      </div>
    </LearnScrollPane>
  );
}
