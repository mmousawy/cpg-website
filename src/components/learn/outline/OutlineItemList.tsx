'use client';

import clsx from 'clsx';
import Link from 'next/link';

import { routes } from '@/config/routes';
import { getLearnLessonBySlug } from '@/content/learn';
import { slideHash } from '@/lib/learn/navigation';

import LearnInteractivePreviewImage from '../LearnInteractivePreviewImage';

import { outlineSoonBadgeClass } from './outlineStyles';
import type { OutlineItemListProps } from './types';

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

        if (isLinked && href) {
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
                  'block rounded-lg border border-border-color bg-background-light transition-colors hover:border-primary/40 hover:bg-background-medium',
                  item.imageSrc ? 'flex gap-3 px-3 py-3 sm:gap-4 sm:px-4 sm:py-4' : 'px-4 py-3',
                  isActive && 'border-primary/50 bg-primary/10',
                )}
                aria-current={isActive ? 'page' : undefined}
              >
                {item.imageSrc ? (
                  <LearnInteractivePreviewImage
                    src={item.imageSrc}
                    alt={item.imageAlt ?? item.title}
                    variant="thumb"
                  />
                ) : null}
                <div
                  className={clsx('min-w-0', item.imageSrc && 'flex-1')}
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
                </div>
              </Link>
            </li>
          );
        }

        return (
          <li
            key={item.title}
          >
            <span
              className="block rounded-lg border border-dashed border-border-color px-4 py-3 text-base text-foreground/45"
            >
              <span
                className="inline-flex flex-wrap items-center gap-1.5"
              >
                <span
                  className="min-w-0"
                >
                  {item.title}
                </span>
                <span
                  className={outlineSoonBadgeClass}
                >
                  Soon
                </span>
              </span>
            </span>
          </li>
        );
      })}
    </>
  );
}
