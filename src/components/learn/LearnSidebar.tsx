'use client';

import clsx from 'clsx';
import { usePathname } from 'next/navigation';

import { learnLessonSlugFromPath } from '@/lib/learn/lessonPath';

import LearnOutlineSections from './LearnOutlineSections';

type LearnSidebarProps = {
  className?: string;
  /** Lesson slug for outline highlight before navigation finishes. */
  activeLessonSlug?: string | null;
  onNavigate?: () => void;
  onTopicChosen?: (slug: string) => void;
};

export default function LearnSidebar({
  className,
  activeLessonSlug: activeLessonSlugProp,
  onNavigate,
  onTopicChosen,
}: LearnSidebarProps) {
  const pathname = usePathname();
  const activeSlug = activeLessonSlugProp ?? learnLessonSlugFromPath(pathname);

  return (
    <nav
      className={clsx('flex flex-col', className)}
      aria-label="Learn topics"
    >
      <LearnOutlineSections
        activeSlug={activeSlug}
        pathname={pathname}
        variant="sidebar"
        onNavigate={onNavigate}
        onTopicChosen={onTopicChosen}
      />
    </nav>
  );
}
