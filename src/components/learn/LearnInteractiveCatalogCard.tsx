import Link from 'next/link';

import { routes } from '@/config/routes';
import type { LearnInteractiveCatalogEntry } from '@/content/learn/interactives/catalog';
import { learnInteractivePath, lessonTitleForInteractive } from '@/content/learn/interactives/catalog';

import LearnInteractivePreviewImage from './LearnInteractivePreviewImage';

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
        className="min-w-0 flex-1"
      >
        <span
          className={
            comingSoon
              ? 'flex items-center justify-between gap-2 text-base font-medium text-foreground/45 sm:text-lg'
              : 'text-base font-medium text-foreground transition-colors group-hover:text-primary sm:text-lg'
          }
        >
          <span>{entry.title}</span>
          {comingSoon ? (
            <span
              className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-foreground/40"
            >
              Soon
            </span>
          ) : null}
        </span>
        <p
          className={
            comingSoon
              ? 'mt-1 text-sm leading-relaxed text-foreground/45'
              : 'mt-1 text-sm leading-relaxed text-foreground/75'
          }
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
          className="group flex gap-3 px-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:gap-4 sm:px-4 sm:py-4"
        >
          {body}
        </Link>
      )}
      {!comingSoon && lessonHref && lessonTitle ? (
        <p
          className="border-t border-border-color px-3 py-2 text-sm text-foreground/55 sm:px-4"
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
