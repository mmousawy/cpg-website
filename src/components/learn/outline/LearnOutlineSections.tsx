'use client';

import LearnOutlineOverview from './LearnOutlineOverview';
import LearnOutlineSidebar from './LearnOutlineSidebar';
import type { LearnOutlineSectionsProps } from './types';

export type { LearnOutlineSectionsProps } from './types';

export default function LearnOutlineSections({
  activeSlug = null,
  pathname = '',
  variant = 'sidebar',
  onNavigate,
  onTopicChosen,
}: LearnOutlineSectionsProps) {
  if (variant === 'overview') {
    return (
      <LearnOutlineOverview
        activeSlug={activeSlug}
        pathname={pathname}
        onNavigate={onNavigate}
        onTopicChosen={onTopicChosen}
      />
    );
  }

  return (
    <LearnOutlineSidebar
      activeSlug={activeSlug}
      pathname={pathname}
      onNavigate={onNavigate}
      onTopicChosen={onTopicChosen}
    />
  );
}
