import clsx from 'clsx';
import Link from 'next/link';

import { routes } from '@/config/routes';
import { getLearnLessonBySlug } from '@/content/learn';
import type { LearnOutlineSection } from '@/content/learn/outline';
import { slideHash } from '@/lib/learn/navigation';

import {
  getLearnInteractiveEntry,
  learnInteractiveIdFromPath,
} from '@/content/learn/interactives/catalog';

import LearnInteractiveCatalogCard from './LearnInteractiveCatalogCard';

import {
  learnDesktopOverviewPad,
  learnDesktopPageGutter,
  learnMobileBodyPad,
  learnMobileScrollBottomPad,
  learnOverviewColumnClass,
} from './learnMobileChrome';
import LearnSectionOverviewMobileHeader from './LearnSectionOverviewMobileHeader';
import LearnScrollPane from './LearnScrollPane';

type LearnSectionOverviewProps = {
  section: LearnOutlineSection;
};

export default function LearnSectionOverview({ section }: LearnSectionOverviewProps) {
  return (
    <LearnScrollPane
      className={learnDesktopPageGutter}
    >
      <LearnSectionOverviewMobileHeader
        title={section.title}
      />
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
            / {section.title}
          </p>
          <h1
            className="mt-2 font-heading text-3xl font-semibold text-foreground sm:text-4xl"
          >
            {section.title}
          </h1>
          {section.summary ? (
            <p
              className="mt-3 text-base leading-relaxed text-foreground/80 sm:text-lg"
            >
              {section.summary}
            </p>
          ) : null}
        </header>

        <ul
          className="flex flex-col gap-3 sm:gap-4"
        >
          {section.items.map((item, index) => {
            const href =
              item.path
              ?? (item.slug ? `${routes.learn.url}/${item.slug}${slideHash(0)}` : undefined);
            const isLinked = Boolean(href && !item.comingSoon);
            const summary =
              item.summary ?? (item.slug ? getLearnLessonBySlug(item.slug)?.summary : undefined);
            const interactiveId = item.path
              ? learnInteractiveIdFromPath(item.path)
              : null;
            const catalogEntry = interactiveId
              ? getLearnInteractiveEntry(interactiveId)
              : undefined;

            if (catalogEntry && isLinked) {
              return (
                <li
                  key={item.title}
                >
                  <LearnInteractiveCatalogCard
                    entry={catalogEntry}
                    priorityImage={index === 0}
                  />
                </li>
              );
            }

            if (isLinked && href) {
              return (
                <li
                  key={item.title}
                >
                  <Link
                    href={href}
                    prefetch={false}
                    className="block rounded-xl border border-border-color bg-background-light px-4 py-3 transition-colors hover:border-primary/40 sm:px-4 sm:py-4"
                  >
                    <span
                      className="text-base font-medium text-foreground sm:text-lg"
                    >
                      {item.title}
                    </span>
                    {summary ? (
                      <p
                        className="mt-1 text-sm leading-relaxed text-foreground/75"
                      >
                        {summary}
                      </p>
                    ) : null}
                  </Link>
                </li>
              );
            }

            return (
              <li
                key={item.title}
              >
                <div
                  className="rounded-xl border border-dashed border-border-color px-4 py-3 text-foreground/45 sm:py-4"
                >
                  <div
                    className="flex items-center justify-between gap-2"
                  >
                    <span
                      className="text-base font-medium sm:text-lg"
                    >
                      {item.title}
                    </span>
                    <span
                      className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-foreground/40"
                    >
                      Soon
                    </span>
                  </div>
                  {summary ? (
                    <p
                      className="mt-1 text-sm leading-relaxed text-foreground/45"
                    >
                      {summary}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </LearnScrollPane>
  );
}
