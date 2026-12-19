import { routes } from '@/config/routes';
import { getLearnLessonBySlug } from '@/content/learn';
import { learnOutline } from '@/content/learn/outline';

import { learnLessonSlugFromPath } from './lessonPath';

export type LearnSidebarTopicSection = {
  label: string;
  href?: string;
};

export type LearnSidebarTopicHeading = {
  /** Parent section shown above the topic title (linked when href is set). */
  section?: LearnSidebarTopicSection;
  /** Current page or lesson title — the primary sidebar heading. */
  topic?: { label: string };
};

/**
 * Heading stack for the learn sidebar (excluding the root Learn link).
 */
export function getLearnSidebarTopicHeading(
  pathname: string,
  lessonSlug: string | null,
): LearnSidebarTopicHeading {
  const activeLessonSlug = lessonSlug ?? learnLessonSlugFromPath(pathname);

  if (pathname === routes.learn.url && !activeLessonSlug) {
    return {};
  }

  for (const section of learnOutline) {
    if (section.path && pathname === section.path) {
      return { topic: { label: section.title } };
    }

    for (const item of section.items) {
      const itemIsLesson = Boolean(item.slug && item.slug === activeLessonSlug);
      const itemPathMatch =
        item.path != null
        && (pathname === item.path || pathname.startsWith(`${item.path}/`));
      const lessonPathMatch =
        item.slug != null && pathname === `${routes.learn.url}/${item.slug}`;

      if (itemIsLesson || itemPathMatch || lessonPathMatch) {
        const topicLabel =
          item.slug != null
            ? (getLearnLessonBySlug(item.slug)?.title ?? item.title)
            : item.title;
        return {
          section: section.path
            ? { label: section.title, href: section.path }
            : { label: section.title },
          topic: { label: topicLabel },
        };
      }
    }
  }

  if (activeLessonSlug) {
    const lesson = getLearnLessonBySlug(activeLessonSlug);
    if (lesson) {
      return { topic: { label: lesson.title } };
    }
  }

  return {};
}
