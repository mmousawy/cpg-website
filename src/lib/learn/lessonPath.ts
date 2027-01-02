import { routes } from '@/config/routes';
import { getLearnLessonBySlug } from '@/content/learn';

import { isLearnTopicSectionSlug, learnInteractivesHubPath } from './outlineSections';

export function learnLessonSlugFromPath(pathname: string): string | null {
  const prefix = `${routes.learn.url}/`;
  if (!pathname.startsWith(prefix)) {
    return null;
  }
  const rest = pathname.slice(prefix.length).split('/')[0];
  if (!rest || rest === learnInteractivesHubPath.slice(prefix.length)) {
    return null;
  }
  if (isLearnTopicSectionSlug(rest)) {
    return null;
  }
  return getLearnLessonBySlug(rest) ? rest : null;
}
