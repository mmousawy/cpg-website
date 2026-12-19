'use client';

import { useEffect, useState } from 'react';

import { routes } from '@/config/routes';
import { getLearnLessonBySlug } from '@/content/learn';
import { useLearnSlideIndex } from '@/hooks/useLearnSlideIndex';
import { slideHash } from '@/lib/learn/navigation';
import type { LearnOutlineItem } from '@/content/learn/outline';

import { learnTopicDomId } from './learnTopicDomId';
import { OutlineTreeItem } from './OutlineTree';
import { outlineSoonBadgeClass } from './outlineStyles';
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
  const lesson = slug ? getLearnLessonBySlug(slug) : undefined;
  const slideCount = lesson?.slides.length ?? 0;
  const expandable = slug != null && slideCount > 0;
  const href =
    item.path
    ?? (slug ? `${routes.learn.url}/${slug}${slideHash(0)}` : undefined);
  const isLinked = Boolean(href && !item.comingSoon);
  const isActive = item.path
    ? pathname === item.path || pathname.startsWith(`${item.path}/`)
    : slug
      ? slug === activeSlug
      : false;

  const [open, setOpen] = useState(() => slug != null && slug === activeSlug);
  const activeSlideIndex = useLearnSlideIndex(slideCount, slug);
  const slidesOpenOnPage = expandable && open && activeSlideIndex !== null;
  const highlightBg = isActive && !slidesOpenOnPage;

  useEffect(() => {
    if (slug != null && slug === activeSlug) {
      setOpen(true);
    }
  }, [activeSlug, slug]);

  if (!isLinked) {
    return (
      <OutlineTreeItem
        nested={nested}
        isLast={isLast}
        muted
        labelClassName="pl-2.5 pr-2"
        label={(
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
        )}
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
      onNavigate={() => {
        if (slug) {
          onTopicChosen?.(slug);
        }
        onNavigate?.();
      }}
      active={isActive}
      activeBg={highlightBg}
      current={highlightBg ? 'page' : undefined}
      labelClassName="pl-2.5 pr-2"
      label={(
        <span
          className="font-medium"
        >
          {title}
        </span>
      )}
      items={expandable && slug ? (
        <SidebarLessonTree
          slug={slug}
        />
      ) : undefined}
    />
  );
}
