import { learnOutline } from '@/content/learn/outline';
import { learnOutlineSectionContainsActive } from '@/lib/learn/outlineActive';

export function initialExpandedSections(
  activeSlug: string | null,
  pathname: string,
): Record<string, boolean> {
  return Object.fromEntries(
    learnOutline.map((section) => [
      section.title,
      learnOutlineSectionContainsActive(section, activeSlug, pathname),
    ]),
  );
}
