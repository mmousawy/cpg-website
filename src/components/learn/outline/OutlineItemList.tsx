'use client';

import clsx from 'clsx';
import Link from 'next/link';

import { routes } from '@/config/routes';
import { getLearnLessonBySlug } from '@/content/learn';
import {
  getLearnInteractiveEntry,
  learnInteractiveIdFromPath,
  lessonTitleForInteractive,
} from '@/content/learn/interactives/catalog';
import { slideHash } from '@/lib/learn/navigation';

import LearnInteractivePreviewImage from '../LearnInteractivePreviewImage';

import LearnSoonBadge from '../LearnSoonBadge';
import ArrowRightSVG from 'public/icons/arrow-right.svg';

import {
  learnOutlineHubSummaryClass,
  learnOutlineLinkCardSummaryClass,
  learnOutlineLinkCardTextGridClass,
} from './outlineStyles';
import type { OutlineItemListProps } from './types';

function OutlineItemLinkArrow({ className }: { className?: string }) {
  return (
    <ArrowRightSVG
      aria-hidden
      className={clsx(
        'size-5 shrink-0 translate-y-px fill-foreground/35 transition-[fill,transform] group-hover:translate-x-0.5 group-hover:fill-primary sm:translate-y-0.5',
        className,
      )}
    />
  );
}

function lessonLinkForOutlineItem(path?: string) {
  const interactiveId = path ? learnInteractiveIdFromPath(path) : null;
  const entry = interactiveId ? getLearnInteractiveEntry(interactiveId) : undefined;
  const lessonTitle = entry ? lessonTitleForInteractive(entry) : null;
  const lessonHref = entry?.lessonSlug
    ? `${routes.learn.url}/${entry.lessonSlug}`
    : null;
  if (!lessonHref || !lessonTitle) {
    return null;
  }
  return { lessonHref, lessonTitle };
}

function OutlineItemLessonFooter({
  lessonHref,
  lessonTitle,
}: {
  lessonHref: string;
  lessonTitle: string;
}) {
  return (
    <p
      className="border-t border-border-color bg-background-medium px-3 py-2 text-sm text-foreground/55 sm:px-3.5"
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
  );
}

export default function OutlineItemList({
  section,
  activeSlug,
  pathname,
  onNavigate,
  onTopicChosen,
}: OutlineItemListProps) {
  return (
    <>
      {section.items.map((item) => {
        const href =
          item.path
          ?? (item.slug ? `${routes.learn.url}/${item.slug}${slideHash(0)}` : undefined);
        const isLinked = Boolean(href && !item.comingSoon);
        const isActive = item.path
          ? pathname === item.path || pathname.startsWith(`${item.path}/`)
          : item.slug
            ? item.slug === activeSlug
            : false;
        const summary =
          item.summary ?? (item.slug ? getLearnLessonBySlug(item.slug)?.summary : undefined);
        const lessonLink = lessonLinkForOutlineItem(item.path);
        const interactiveLabCard = Boolean(item.imageSrc && item.path?.startsWith(`${routes.learn.url}/interactives/`));

        const interactiveCardBody = (
          titleClassName: string,
          summaryClassName: string,
          showArrow: boolean,
          imageOpacity?: string,
        ) => (
          <>
            {item.imageSrc ? (
              <LearnInteractivePreviewImage
                src={item.imageSrc}
                alt={item.imageAlt ?? item.title}
                variant="thumb"
                size="sm"
                className={imageOpacity}
              />
            ) : null}
            <div
              className={showArrow ? learnOutlineLinkCardTextGridClass : 'min-w-0 flex-1'}
            >
              <span
                className={clsx(
                  'min-w-0 text-sm font-medium sm:text-base',
                  showArrow && 'col-start-1 row-start-1',
                  titleClassName,
                )}
              >
                {showArrow ? (
                  item.title
                ) : (
                  <span
                    className="inline-flex flex-wrap items-center gap-1.5"
                  >
                    <span>{item.title}</span>
                    <LearnSoonBadge />
                  </span>
                )}
              </span>
              {showArrow ? (
                <OutlineItemLinkArrow
                  className="col-start-2 row-start-1"
                />
              ) : null}
              {summary ? (
                <p
                  className={clsx(
                    showArrow
                      ? learnOutlineLinkCardSummaryClass
                      : learnOutlineHubSummaryClass,
                    showArrow ? '' : 'mt-0.5',
                    'text-sm',
                    summaryClassName,
                  )}
                >
                  {summary}
                </p>
              ) : null}
            </div>
          </>
        );

        if (isLinked && href) {
          if (interactiveLabCard) {
            return (
              <li
                key={item.title}
              >
                <article
                  className={clsx(
                    'overflow-hidden rounded-lg border border-border-color bg-background-light transition-colors hover:border-primary/40',
                    isActive && 'border-primary/50 bg-primary/10',
                  )}
                >
                  <Link
                    href={href}
                    prefetch={false}
                    onClick={() => {
                      onNavigate?.();
                    }}
                    className="group flex items-start gap-3 px-3 py-2.5 sm:gap-3.5 sm:px-3.5 sm:py-3"
                    aria-current={isActive ? 'page' : undefined}
                  >
                    {interactiveCardBody(
                      'text-foreground transition-colors group-hover:text-primary',
                      'text-foreground/70',
                      true,
                    )}
                  </Link>
                  {lessonLink ? (
                    <OutlineItemLessonFooter
                      {...lessonLink}
                    />
                  ) : null}
                </article>
              </li>
            );
          }

          return (
            <li
              key={item.title}
            >
              <Link
                href={href}
                prefetch={false}
                onClick={() => {
                  if (item.slug) {
                    onTopicChosen?.(item.slug);
                  }
                  onNavigate?.();
                }}
                className={clsx(
                  'group rounded-lg border border-border-color bg-background-light transition-colors hover:border-primary/40 hover:bg-background-medium',
                  'flex items-start gap-3 px-3 py-2.5 sm:gap-3.5 sm:px-3.5 sm:py-3',
                  isActive && 'border-primary/50 bg-primary/10',
                )}
                aria-current={isActive ? 'page' : undefined}
              >
                {item.imageSrc ? (
                  <LearnInteractivePreviewImage
                    src={item.imageSrc}
                    alt={item.imageAlt ?? item.title}
                    variant="thumb"
                    size="sm"
                  />
                ) : null}
                <div
                  className={learnOutlineLinkCardTextGridClass}
                >
                  <span
                    className="col-start-1 row-start-1 min-w-0 text-sm font-medium text-foreground transition-colors group-hover:text-primary sm:text-base"
                  >
                    {item.title}
                  </span>
                  <OutlineItemLinkArrow
                    className="col-start-2 row-start-1"
                  />
                  {summary ? (
                    <p
                      className={clsx(
                        learnOutlineLinkCardSummaryClass,
                        'text-sm text-foreground/70',
                      )}
                    >
                      {summary}
                    </p>
                  ) : null}
                </div>
              </Link>
            </li>
          );
        }

        if (interactiveLabCard) {
          return (
            <li
              key={item.title}
            >
              <article
                className="overflow-hidden rounded-lg border border-dashed border-border-color bg-background-light text-foreground/45"
              >
                <div
                  className="flex items-start gap-3 px-3 py-2.5 sm:gap-3.5 sm:px-3.5 sm:py-3"
                >
                  {interactiveCardBody(
                    'text-foreground/45',
                    'text-foreground/45',
                    false,
                    'opacity-50',
                  )}
                </div>
                {lessonLink ? (
                  <OutlineItemLessonFooter
                    {...lessonLink}
                  />
                ) : null}
              </article>
            </li>
          );
        }

        return (
          <li
            key={item.title}
          >
            <span
              className={clsx(
                'block rounded-lg border border-dashed border-border-color text-foreground/45',
                item.imageSrc
                  ? 'flex items-start gap-3 px-3 py-2.5 sm:gap-3.5 sm:px-3.5 sm:py-3'
                  : 'px-3 py-2.5 sm:px-3.5 sm:py-3',
              )}
            >
              {item.imageSrc ? (
                <LearnInteractivePreviewImage
                  src={item.imageSrc}
                  alt={item.imageAlt ?? item.title}
                  variant="thumb"
                  size="sm"
                  className="opacity-50"
                />
              ) : null}
              <span
                className={clsx('min-w-0', item.imageSrc && 'flex-1')}
              >
                <span
                  className="inline-flex flex-wrap items-center gap-1.5 text-sm sm:text-base"
                >
                  <span
                    className="min-w-0"
                  >
                    {item.title}
                  </span>
                  <LearnSoonBadge />
                </span>
                {summary ? (
                  <p
                    className={clsx(
                      learnOutlineHubSummaryClass,
                      'mt-0.5 text-sm text-foreground/45',
                    )}
                  >
                    {summary}
                  </p>
                ) : null}
              </span>
            </span>
          </li>
        );
      })}
    </>
  );
}
