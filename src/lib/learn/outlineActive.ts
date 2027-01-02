import type { LearnOutlineSection } from '@/content/learn/outline';

export function learnOutlineSectionContainsActive(
  section: LearnOutlineSection,
  activeSlug: string | null,
  pathname: string,
): boolean {
  if (section.path) {
    if (pathname === section.path || pathname.startsWith(`${section.path}/`)) {
      return true;
    }
  }

  return section.items.some((item) => {
    if (item.slug && item.slug === activeSlug) {
      return true;
    }
    if (item.path) {
      return pathname === item.path || pathname.startsWith(`${item.path}/`);
    }
    return false;
  });
}

export function learnOutlineSectionDomId(title: string): string {
  return `learn-outline-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
}
