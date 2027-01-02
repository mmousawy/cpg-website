'use client';

import { useEffect, useState } from 'react';

import { routes } from '@/config/routes';
import { getLearnLessonBySlug } from '@/content/learn';
import { isLearnInteractiveLabOutlineItem } from '@/content/learn/interactives/catalog';
import { useLearnSlideIndex } from '@/hooks/useLearnSlideIndex';
import {
  isCurrentLearnLessonPath,
  navigateToLearnSlide,
  slideHash,
} from '@/lib/learn/navigation';
import type { LearnOutlineItem } from '@/content/learn/outline';

import { learnTopicDomId } from './learnTopicDomId';
import { OutlineInteractiveLabLabel } from './OutlineLeadingLabel';
import { outlineNestedItemPadClass } from './outlineStyles';
import { OutlineTreeItem } from './OutlineTree';
import LearnSoonBadge from '../LearnSoonBadge';
import SidebarLessonTree from './SidebarLessonTree';

type SidebarTopicTreeItemProps = {
  item: LearnOutlineItem;
  nested?: boolean;
  isLast?: boolean;
  activeSlug: string | null;
  pathname: string;
  onNavigate?: () => void;
  onTopicChosen?: (slug: string) => void;
};

export default function SidebarTopicTreeItem({
  item,
  nested,
  isLast,
  activeSlug,
  pathname,
  onNavigate,
  onTopicChosen,
}: SidebarTopicTreeItemProps) {
  const slug = item.slug ?? null;
  const isInteractiveLab = isLearnInteractiveLabOutlineItem(item);
  const lesson = slug ? getLearnLessonBySlug(slug) : undefined;
  const slideCount = lesson?.slides.length ?? 0;
  const expandable = slug != null && slideCount > 0;
  const href =
    item.path
    ?? (slug ? `${routes.learn.url}/${slug}${slideHash(0)}` : undefined);
  const isLinked = Boolean(href && !item.comingSoon);
  const isExactMatch = item.path
    ? pathname === item.path
    : slug
      ? slug === activeSlug
      : false;

  const [open, setOpen] = useState(() => slug != null && slug === activeSlug);
  const activeSlideIndex = useLearnSlideIndex(slideCount, slug);
  const slidesOpenOnPage = expandable && open && activeSlideIndex !== null;
  const highlightBg = isExactMatch && !slidesOpenOnPage;

  useEffect(() => {
    if (slug != null && slug === activeSlug) {
      setOpen(true);
    }
  }, [activeSlug, slug]);

  if (!isLinked) {
    const soonLabel = (
      <span
        className="inline-flex flex-wrap items-center gap-1.5"
      >
        <span
          className="min-w-0"
        >
          {item.title}
        </span>
        <LearnSoonBadge />
      </span>
    );

    return (
      <OutlineTreeItem
        nested={nested}
        isLast={isLast}
        muted
        labelClassName={outlineNestedItemPadClass}
        label={isInteractiveLab ? (
          <OutlineInteractiveLabLabel>
            {soonLabel}
          </OutlineInteractiveLabLabel>
        ) : soonLabel}
      />
    );
  }

  const title = lesson?.title ?? item.title;

  return (
    <OutlineTreeItem
      nested={nested}
      isLast={isLast}
      expandable={expandable}
      open={open}
      onToggle={() => setOpen((wasOpen) => !wasOpen)}
      toggleLabel={open ? `Collapse ${item.title}` : `Expand ${item.title}`}
      panelId={slug ? learnTopicDomId(slug) : undefined}
      href={href}
      onNavigate={(event) => {
        if (slug) {
          onTopicChosen?.(slug);
          if (
            expandable
            && isCurrentLearnLessonPath(pathname, slug, routes.learn.url)
          ) {
            event?.preventDefault();
            navigateToLearnSlide({
              slug,
              index: 0,
              learnBaseUrl: routes.learn.url,
              pathname,
              push: () => { },
            });
          }
        }
        onNavigate?.();
      }}
      active={highlightBg}
      activeBg={highlightBg}
      current={highlightBg ? 'page' : undefined}
      labelClassName={outlineNestedItemPadClass}
      label={isInteractiveLab ? (
        <OutlineInteractiveLabLabel>
          <span
            className="font-medium"
          >
            {title}
          </span>
        </OutlineInteractiveLabLabel>
      ) : (
        <span
          className="font-medium"
        >
          {title}
        </span>
      )}
      leafPanel={expandable && slug != null}
      items={expandable && slug ? (
        <SidebarLessonTree
          slug={slug}
        />
      ) : undefined}
    />
  );
}
