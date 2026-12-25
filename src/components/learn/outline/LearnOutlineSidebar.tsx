'use client';

import clsx from 'clsx';
import { useEffect, useState } from 'react';

import { learnOutline } from '@/content/learn/outline';
import {
  learnOutlineSectionContainsActive,
  learnOutlineSectionDomId,
} from '@/lib/learn/outlineActive';

import { initialExpandedSections } from './initialExpandedSections';
import { OutlineTree, OutlineTreeItem } from './OutlineTree';
import {
  outlineSectionLabelPadClass,
  outlineSectionStackGapClass,
} from './outlineStyles';
import SidebarTopicTreeItem from './SidebarTopicTreeItem';
import type { LearnOutlineSectionsProps } from './types';

type LearnOutlineSidebarProps = Pick<
  LearnOutlineSectionsProps,
  'activeSlug' | 'pathname' | 'onNavigate' | 'onTopicChosen'
>;

export default function LearnOutlineSidebar({
  activeSlug = null,
  pathname = '',
  onNavigate,
  onTopicChosen,
}: LearnOutlineSidebarProps) {
  const [expandedSections, setExpandedSections] = useState(() =>
    initialExpandedSections(activeSlug, pathname),
  );

  useEffect(() => {
    for (const section of learnOutline) {
      if (learnOutlineSectionContainsActive(section, activeSlug, pathname)) {
        setExpandedSections((prev) => (
          prev[section.title] ? prev : { ...prev, [section.title]: true }
        ));
      }
    }
  }, [activeSlug, pathname]);

  return (
    <div
      className={clsx('flex flex-col', outlineSectionStackGapClass)}
    >
      {learnOutline.map((section) => {
        const sectionHubActive = section.path ? pathname === section.path : false;
        const sectionDomId = learnOutlineSectionDomId(section.title);
        const isOpen = expandedSections[section.title] ?? false;
        const hasChildren = section.items.length > 0;

        return (
          <OutlineTreeItem
            key={section.title}
            expandable={hasChildren}
            open={isOpen}
            onToggle={() => {
              setExpandedSections((prev) => ({
                ...prev,
                [section.title]: !isOpen,
              }));
            }}
            toggleLabel={isOpen ? `Collapse ${section.title}` : `Expand ${section.title}`}
            panelId={sectionDomId}
            href={section.path}
            onNavigate={onNavigate}
            active={sectionHubActive}
            activeBg={sectionHubActive}
            current={sectionHubActive ? 'page' : undefined}
            labelClassName={clsx(
              outlineSectionLabelPadClass,
              'text-xs font-semibold uppercase tracking-wide',
            )}
            label={section.title}
            items={hasChildren ? (
              <OutlineTree
                nested
                className="pr-0"
              >
                {section.items.map((item) => (
                  <SidebarTopicTreeItem
                    key={item.title}
                    item={item}
                    activeSlug={activeSlug}
                    pathname={pathname}
                    onNavigate={onNavigate}
                    onTopicChosen={onTopicChosen}
                  />
                ))}
              </OutlineTree>
            ) : undefined}
          />
        );
      })}
    </div>
  );
}
