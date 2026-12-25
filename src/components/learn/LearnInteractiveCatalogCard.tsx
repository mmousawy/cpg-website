import clsx from 'clsx';
import Link from 'next/link';

import { routes } from '@/config/routes';
import type { LearnInteractiveCatalogEntry } from '@/content/learn/interactives/catalog';
import { learnInteractivePath, lessonTitleForInteractive } from '@/content/learn/interactives/catalog';

import ArrowRightSVG from 'public/icons/arrow-right.svg';

import {
  learnOutlineLinkCardSummaryClass,
  learnOutlineLinkCardTextGridClass,
} from './outline/outlineStyles';
import LearnInteractivePreviewImage from './LearnInteractivePreviewImage';
import LearnSoonBadge from './LearnSoonBadge';

type LearnInteractiveCatalogCardProps = {
  entry: LearnInteractiveCatalogEntry;
  priorityImage?: boolean;
};

export default function LearnInteractiveCatalogCard({
  entry,
  priorityImage = false,
}: LearnInteractiveCatalogCardProps) {
  const lessonTitle = lessonTitleForInteractive(entry);
  const lessonHref = entry.lessonSlug
    ? `${routes.learn.url}/${entry.lessonSlug}`
    : null;
  const comingSoon = Boolean(entry.comingSoon);

  const body = (
    <>
      <LearnInteractivePreviewImage
        src={entry.screenshot.src}
        alt={entry.screenshot.alt}
        variant="thumb"
        priority={priorityImage}
      />
      <div
        className={
          comingSoon
            ? 'min-w-0 flex-1'
            : learnOutlineLinkCardTextGridClass
        }
      >
        <span
          className={
            comingSoon
              ? 'inline-flex min-w-0 flex-wrap items-center gap-1.5 text-base font-medium text-foreground/45 sm:text-lg'
              : 'col-start-1 row-start-1 min-w-0 text-base font-medium text-foreground transition-colors group-hover:text-primary sm:text-lg'
          }
        >
          {comingSoon ? (
            <>
              <span>{entry.title}</span>
              <LearnSoonBadge />
            </>
          ) : (
            entry.title
          )}
        </span>
        {!comingSoon ? (
          <ArrowRightSVG
            aria-hidden
            className="col-start-2 row-start-1 size-5 shrink-0 translate-y-0.5 fill-foreground/35 transition-[fill,transform] group-hover:translate-x-0.5 group-hover:fill-primary sm:translate-y-1"
          />
        ) : null}
        <p
          className={clsx(
            comingSoon
              ? 'mt-1 max-w-[50ch] leading-relaxed'
              : learnOutlineLinkCardSummaryClass,
            'text-sm',
            comingSoon ? 'text-foreground/45' : 'text-foreground/75',
          )}
        >
          {entry.summary}
        </p>
      </div>
    </>
  );

  return (
    <article
      className={
        comingSoon
          ? 'overflow-hidden rounded-xl border border-dashed border-border-color bg-background-light'
          : 'overflow-hidden rounded-xl border border-border-color bg-background-light transition-colors hover:border-primary/40'
      }
    >
      {comingSoon ? (
        <div
          className="flex gap-3 px-3 py-3 sm:gap-4 sm:px-4 sm:py-4"
        >
          {body}
        </div>
      ) : (
        <Link
          href={learnInteractivePath(entry.id)}
          prefetch={false}
          className="group flex items-start gap-3 px-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:gap-4 sm:px-4 sm:py-4"
        >
          {body}
        </Link>
      )}
      {!comingSoon && lessonHref && lessonTitle ? (
        <p
          className="border-t border-border-color bg-background-medium px-3 py-2 text-sm text-foreground/55 sm:px-4"
        >
          From lesson:{' '}
          <Link
            href={lessonHref}
            prefetch={false}
            className="font-medium text-primary hover:underline"
          >
            {lessonTitle}
          </Link>
        </p>
      ) : null}
    </article>
  );
}
