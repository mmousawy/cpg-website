import { routes } from '@/config/routes';
import {
  learnOutline,
  type LearnOutlineSection,
} from '@/content/learn/outline';

export const learnInteractivesHubPath = `${routes.learn.url}/interactives`;

export function getLearnOutlineSectionBySlug(
  slug: string,
): LearnOutlineSection | undefined {
  return learnOutline.find(
    (section) => section.path === `${routes.learn.url}/${slug}`,
  );
}

/** Topic section slugs served by `/learn/[slug]` (not the interactives hub). */
export function getLearnTopicSectionSlugs(): string[] {
  return learnOutline
    .filter(
      (section) => section.path && section.path !== learnInteractivesHubPath,
    )
    .map((section) => section.path!.slice(`${routes.learn.url}/`.length));
}

export function isLearnTopicSectionSlug(slug: string): boolean {
  return getLearnTopicSectionSlugs().includes(slug);
}

/** Outline section that owns the current topic or section landing path. */
export function findLearnOutlineSectionForPath(pathname: string): LearnOutlineSection | undefined {
  for (const section of learnOutline) {
    if (section.path && pathname === section.path) {
      return section;
    }

    for (const item of section.items) {
      if (item.path && (pathname === item.path || pathname.startsWith(`${item.path}/`))) {
        return section;
      }
      if (item.slug && pathname === `${routes.learn.url}/${item.slug}`) {
        return section;
      }
    }
  }

  return undefined;
}

export function isLearnInteractiveLeafPath(pathname: string): boolean {
  const prefix = `${learnInteractivesHubPath}/`;
  return pathname.startsWith(prefix) && pathname.length > prefix.length;
}
