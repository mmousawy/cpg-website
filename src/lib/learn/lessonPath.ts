import { routes } from '@/config/routes';
import { getLearnLessonBySlug } from '@/content/learn';

export function learnLessonSlugFromPath(pathname: string): string | null {
  const prefix = `${routes.learn.url}/`;
  if (!pathname.startsWith(prefix)) {
    return null;
  }
  const rest = pathname.slice(prefix.length).split('/')[0];
  if (!rest || rest === 'interactives') {
    return null;
  }
  return getLearnLessonBySlug(rest) ? rest : null;
}
