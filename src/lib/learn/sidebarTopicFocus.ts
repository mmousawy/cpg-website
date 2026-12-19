import { routes } from '@/config/routes';

import { learnLessonSlugFromPath } from './lessonPath';
import { learnInteractivesHubPath } from './outlineSections';

/**
 * True on a leaf topic page (lesson or interactive lab), not on Learn home or section hubs.
 */
export function isLearnSidebarTopicFocus(
  pathname: string,
  lessonSlug: string | null,
): boolean {
  const activeLessonSlug = lessonSlug ?? learnLessonSlugFromPath(pathname);
  if (activeLessonSlug) {
    return true;
  }

  if (lessonSlug && pathname === routes.learn.url) {
    return true;
  }

  const interactivesPrefix = `${learnInteractivesHubPath}/`;
  if (pathname.startsWith(interactivesPrefix)) {
    return true;
  }

  return false;
}
