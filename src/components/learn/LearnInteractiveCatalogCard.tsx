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

  return (
    <article
      className="overflow-hidden rounded-xl border border-border-color bg-background-light transition-colors hover:border-primary/40"
    >
      <Link
        href={learnInteractivePath(entry.id)}
        prefetch={false}
        className="group flex gap-3 px-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:gap-4 sm:px-4 sm:py-4"
      >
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
            className="text-base font-medium text-foreground transition-colors group-hover:text-primary sm:text-lg"
          >
            {entry.title}
          </span>
          <p
            className="mt-1 text-sm leading-relaxed text-foreground/75"
          >
            {entry.summary}
          </p>
        </div>
      </Link>
      {lessonHref && lessonTitle ? (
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
